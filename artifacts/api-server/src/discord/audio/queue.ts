/**
 * Gestión de la cola de reproducción.
 *
 * - scheduleNextTrack: encola un avance en el microtask loop
 *   (evita llamadas reentrantes simultáneas).
 * - playNextTrack: extrae la siguiente pista y lanza el pipeline de audio.
 */

import { AudioPlayerStatus } from "@discordjs/voice";
import { logger } from "../../lib/logger.js";
import { startAudioPipeline, stopPipeline } from "./pipeline.js";
import type { GuildAudioState } from "./types.js";

export const scheduleNextTrack = (state: GuildAudioState): void => {
  if (state.advanceScheduled) return;
  state.advanceScheduled = true;
  queueMicrotask(() => {
    state.advanceScheduled = false;
    void playNextTrack(state);
  });
};

/**
 * Extrae la siguiente pista de la cola y comienza la reproducción.
 * @returns true si la reproducción arrancó correctamente.
 */
export const playNextTrack = async (state: GuildAudioState): Promise<boolean> => {
  if (state.starting || state.player.state.status !== AudioPlayerStatus.Idle) {
    return false;
  }

  const track = state.queue.shift();
  if (!track) {
    state.current = undefined;
    return false;
  }

  state.starting = true;
  state.current = track;
  state.playbackId += 1;
  const playbackIdRef = { value: state.playbackId };

  try {
    const pipeline = startAudioPipeline(track.query, state.player, playbackIdRef);
    // Guardamos referencias para poder detener procesos externamente.
    state.ytDlp = pipeline.ytDlp;
    state.ffmpeg = pipeline.ffmpeg;

    const started = await pipeline.started;

    // Actualiza referencias post-fallback (pipeline puede haber reemplazado el proceso).
    state.ytDlp = pipeline.ytDlp;
    state.ffmpeg = pipeline.ffmpeg;

    if (!started && state.playbackId === playbackIdRef.value) {
      logger.warn({ query: track.query }, "El audio no arrancó en el tiempo límite");
      stopPipeline(state.ytDlp, state.ffmpeg);
      state.ytDlp = undefined;
      state.ffmpeg = undefined;
      state.player.stop(true);
      state.current = undefined;
      scheduleNextTrack(state);
      return false;
    }

    return started;
  } catch (error) {
    logger.error({ err: error, query: track.query }, "Error al iniciar la pista");
    state.current = undefined;
    scheduleNextTrack(state);
    return false;
  } finally {
    state.starting = false;
  }
};
