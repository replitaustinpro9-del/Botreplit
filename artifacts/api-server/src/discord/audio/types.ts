import type { AudioPlayer, VoiceConnection } from "@discordjs/voice";
import type { ChildProcess, ChildProcessWithoutNullStreams } from "node:child_process";

/** Una pista en la cola de reproducción. */
export type Track = {
  query: string;
  requestedBy: string;
};

/** Estado de audio por servidor de Discord. */
export type GuildAudioState = {
  connection: VoiceConnection;
  player: AudioPlayer;
  queue: Track[];
  current: Track | undefined;
  /** Proceso yt-dlp activo (si existe). */
  ytDlp: ChildProcess | undefined;
  /** Proceso FFmpeg activo (si existe). Solo presente cuando hay recodificación. */
  ffmpeg: ChildProcessWithoutNullStreams | undefined;
  /** Evita lanzar dos pistas simultáneamente. */
  starting: boolean;
  /** Evita encolar dos avances consecutivos. */
  advanceScheduled: boolean;
  /** Identifica la reproducción activa para descartar eventos de reproducciones pasadas. */
  playbackId: number;
  /**
   * Autoplay: cuando la cola se vacía, busca automáticamente una canción relacionada
   * y la reproduce. Se activa con /play y /zipbpt, se desactiva con /stop.
   */
  autoplay: boolean;
  /** Última query reproducida; usada como semilla para el autoplay. */
  lastPlayed: string | undefined;
};
