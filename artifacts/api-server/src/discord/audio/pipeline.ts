/**
 * Pipeline de audio de máxima calidad para Discord.
 *
 * Estrategia inteligente:
 *   1. Intenta obtener la pista WebM/Opus nativa de YouTube (formato 251, ~134 kbps).
 *      → Si el formato está disponible: se envía directamente como StreamType.WebmOpus.
 *        Cero recodificación = cero pérdida de calidad.
 *   2. Si YouTube no ofrece Opus (el vídeo solo tiene M4A/MP4/etc.):
 *      → Reintenta con el mejor audio disponible y lo convierte con FFmpeg a
 *        Opus VBR 320 kbps, estéreo, 48 kHz, compression_level 10.
 *
 * Ambas rutas usan los clientes android_vr + android para máxima compatibilidad
 * y evitar los bloqueos de "Sign in to confirm you're not a bot".
 */

import {
  AudioPlayerStatus,
  createAudioResource,
  StreamType,
  type AudioPlayer,
} from "@discordjs/voice";
import { spawn } from "node:child_process";
import type { ChildProcess, ChildProcessWithoutNullStreams } from "node:child_process";
import { logger } from "../../lib/logger.js";

const YTDLP_CLIENTS = "android_vr,android";
const YTDLP_BASE_FLAGS = [
  "--no-playlist",
  "--no-warnings",
  "--quiet",
  "--extractor-args",
  `youtube:player_client=${YTDLP_CLIENTS}`,
  "--extractor-retries",
  "3",
  "--retries",
  "3",
  "-o",
  "-",
];

/** Resultado de lanzar el pipeline de audio. */
export type PipelineResult = {
  ytDlp: ChildProcess;
  ffmpeg: ChildProcessWithoutNullStreams | undefined;
  /** Promesa que resuelve true si la reproducción arrancó antes del timeout. */
  started: Promise<boolean>;
};

/**
 * Normaliza la fuente de búsqueda:
 * - URL directa → se usa tal cual.
 * - Texto → búsqueda en YouTube.
 */
const toSource = (query: string): string =>
  /^https?:\/\//i.test(query.trim()) ? query.trim() : `ytsearch1:${query.trim()}`;

/** Absorbe EPIPE silenciosamente; registra el resto de errores. */
const absorbEpipe =
  (label: string) => (error: Error) => {
    if ((error as NodeJS.ErrnoException).code !== "EPIPE") {
      logger.warn({ err: error }, `${label} stream error`);
    }
  };

/**
 * Crea un yt-dlp con el formato indicado y conecta los manejadores de error/cierre.
 */
const spawnYtDlp = (
  source: string,
  format: string,
  onError: (error: Error) => void,
  onClose: (code: number | null) => void,
): ChildProcess => {
  const proc = spawn(
    "yt-dlp",
    [...YTDLP_BASE_FLAGS, "-f", format, source],
    { stdio: ["ignore", "pipe", "pipe"] },
  );
  proc.stdout.on("error", absorbEpipe("yt-dlp stdout"));
  proc.on("error", onError);
  proc.on("close", onClose);
  return proc;
};

/**
 * Crea un proceso FFmpeg que lee de stdin y escribe Ogg/Opus en stdout.
 * Calidad máxima: VBR, 320 kbps, compresión máxima, 48 kHz estéreo.
 */
const spawnFfmpeg = (
  onError: (error: Error) => void,
  onClose: (code: number | null) => void,
): ChildProcessWithoutNullStreams => {
  const proc = spawn(
    "ffmpeg",
    [
      "-hide_banner",
      "-loglevel", "error",
      "-i", "pipe:0",
      "-vn",
      "-c:a", "libopus",
      "-b:a", "320k",
      "-vbr", "on",
      "-compression_level", "10",
      "-application", "audio",
      "-ar", "48000",
      "-ac", "2",
      "-f", "ogg",
      "pipe:1",
    ],
    { stdio: ["pipe", "pipe", "pipe"] },
  ) as ChildProcessWithoutNullStreams;
  proc.stdin.on("error", absorbEpipe("ffmpeg stdin"));
  proc.stdout.on("error", absorbEpipe("ffmpeg stdout"));
  proc.on("error", onError);
  proc.on("close", onClose);
  return proc;
};

/**
 * Espera a que el reproductor entre en estado Playing (o falla con Idle/timeout).
 */
const waitForPlayback = (
  player: AudioPlayer,
  timeoutMs = 20_000,
): Promise<boolean> =>
  new Promise<boolean>((resolve) => {
    let done = false;
    const finish = (value: boolean) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      player.off(AudioPlayerStatus.Playing, onPlay);
      player.off(AudioPlayerStatus.Idle, onIdle);
      resolve(value);
    };
    const onPlay = () => finish(true);
    const onIdle = () => finish(false);
    const timer = setTimeout(() => finish(false), timeoutMs);
    player.once(AudioPlayerStatus.Playing, onPlay);
    player.once(AudioPlayerStatus.Idle, onIdle);
  });

/**
 * Lanza el pipeline de audio con la estrategia inteligente:
 *  - Ruta 1: WebM/Opus nativo de YouTube → StreamType.WebmOpus (sin pérdida).
 *  - Ruta 2: Mejor audio disponible → FFmpeg Ogg/Opus 320 kbps VBR.
 *
 * @returns PipelineResult con los procesos activos y la promesa de inicio.
 */
export const startAudioPipeline = (
  query: string,
  player: AudioPlayer,
  playbackId: { value: number },
): PipelineResult => {
  const source = toSource(query);
  const currentId = playbackId.value;

  let ytDlpProc!: ChildProcess;
  let ffmpegProc: ChildProcessWithoutNullStreams | undefined;
  let ytDlpStderr = "";
  let retrying = false;
  let settled = false;

  const startedPromise = waitForPlayback(player);

  /** Arranca la ruta de respaldo con FFmpeg cuando Opus nativo no está disponible. */
  const startFallback = () => {
    if (retrying || settled) return;
    retrying = true;

    logger.info({ query }, "Audio: Opus nativo no disponible, usando FFmpeg 320 kbps VBR");

    const fb = spawnFfmpeg(
      (err) => {
        if (playbackId.value === currentId) {
          logger.error({ err }, "FFmpeg error");
          player.stop(true);
        }
      },
      (code) => {
        if (code !== 0 && playbackId.value === currentId) {
          logger.warn({ code, query }, "FFmpeg salió con error");
          player.stop(true);
        }
      },
    );
    ffmpegProc = fb;

    fb.stderr.on("data", (chunk: Buffer) => {
      logger.debug({ msg: chunk.toString().trim() }, "FFmpeg stderr");
    });

    const fallbackYt = spawnYtDlp(
      source,
      "bestaudio/best",
      (err) => {
        if (playbackId.value === currentId) {
          logger.error({ err }, "yt-dlp (fallback) error");
          player.stop(true);
        }
      },
      (code) => {
        if (code !== 0 && playbackId.value === currentId) {
          logger.warn({ code, query }, "yt-dlp (fallback) salió con error");
          player.stop(true);
        }
      },
    );
    fallbackYt.stdout!.pipe(fb.stdin);

    // Reemplaza la referencia para que stopPipeline pueda matar ambos.
    ytDlpProc = fallbackYt;

    player.play(
      createAudioResource(fb.stdout, { inputType: StreamType.OggOpus }),
    );
  };

  // ── Ruta 1: Intenta Opus nativo ──────────────────────────────────────────
  ytDlpProc = spawnYtDlp(
    source,
    "bestaudio[acodec=opus]",
    (err) => {
      if (playbackId.value === currentId && !retrying) {
        logger.warn({ err }, "yt-dlp (opus nativo) error, reintentando con FFmpeg");
        startFallback();
      }
    },
    (code) => {
      if (code !== 0 && playbackId.value === currentId && !retrying) {
        logger.info(
          { code, query, details: ytDlpStderr.trim().slice(0, 300) },
          "Opus nativo no disponible, iniciando ruta FFmpeg",
        );
        startFallback();
      }
    },
  );

  ytDlpProc.stderr?.on("data", (chunk: Buffer) => {
    ytDlpStderr += chunk.toString();
    ytDlpStderr = ytDlpStderr.slice(-2000);
  });

  player.play(
    createAudioResource(ytDlpProc.stdout!, { inputType: StreamType.WebmOpus }),
  );

  return {
    get ytDlp() { return ytDlpProc; },
    get ffmpeg() { return ffmpegProc; },
    started: startedPromise,
  };
};

/**
 * Busca en YouTube una canción relacionada con la query dada.
 * Devuelve el título de la 2ª coincidencia (para evitar repetir la misma pista)
 * o la 1ª si solo hay un resultado. Devuelve null si la búsqueda falla.
 *
 * Se usa como semilla para el autoplay cuando la cola se vacía.
 */
export const searchRelated = (lastQuery: string): Promise<string | null> =>
  new Promise((resolve) => {
    const proc = spawn(
      "yt-dlp",
      [
        "--flat-playlist",
        "--no-warnings",
        "--quiet",
        "--extractor-args",
        `youtube:player_client=${YTDLP_CLIENTS}`,
        "--print", "title",
        `ytsearch5:${lastQuery}`,
      ],
      { stdio: ["ignore", "pipe", "pipe"] },
    );

    let output = "";
    proc.stdout.on("data", (chunk: Buffer) => { output += chunk.toString(); });
    proc.on("error", () => resolve(null));
    proc.on("close", (code) => {
      if (code !== 0 || !output.trim()) {
        resolve(null);
        return;
      }
      const titles = output.trim().split("\n").filter(Boolean);
      // Elige la 2ª opción para no repetir la misma canción.
      resolve(titles[1] ?? titles[0] ?? null);
    });

    // Timeout de seguridad: 12 segundos.
    setTimeout(() => { proc.kill(); resolve(null); }, 12_000);
  });

/**
 * Detiene el pipeline activo de forma segura (sin EPIPE ni crashes).
 */
export const stopPipeline = (
  ytDlp: ChildProcess | undefined,
  ffmpeg: ChildProcessWithoutNullStreams | undefined,
) => {
  if (ytDlp && ffmpeg) {
    ytDlp.stdout?.unpipe(ffmpeg.stdin);
  }
  ffmpeg?.stdin?.destroy();
  ytDlp?.stdout?.destroy();
  ytDlp?.kill("SIGKILL");
  ffmpeg?.stdout?.destroy();
  ffmpeg?.kill("SIGKILL");
};
