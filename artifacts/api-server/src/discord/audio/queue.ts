/**
 * Gestión de la cola de reproducción con autoplay.
 *
 * Autoplay: cuando la cola se vacía y state.autoplay === true, busca
 * automáticamente una canción relacionada con la última reproducida y la
 * encola. Se desactiva con /stop y se reactiva con /play o /zipbpt.
 */

import { AudioPlayerStatus } from "@discordjs/voice";
import { logger } from "../../lib/logger.js";
import { startAudioPipeline, stopPipeline, searchRelated } from "./pipeline.js";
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
 * Si la cola está vacía y autoplay está activo, busca una canción relacionada.
 * @returns true si la reproducción arrancó correctamente.
 */
export const playNextTrack = async (state: GuildAudioState): Promise<boolean> => {
  if (state.starting || state.player.state.status !== AudioPlayerStatus.Idle) {
    return false;
  }

  // Bloquea llamadas concurrentes antes de cualquier await.
  state.starting = true;

  try {
    // ── Autoplay ─────────────────────────────────────────────────────────────
    if (state.queue.length === 0 && state.autoplay && state.lastPlayed) {
      logger.info({ seed: state.lastPlayed }, "Autoplay: buscando canción relacionada");
      const related = await searchRelated(state.lastPlayed);
      if (related) {
        logger.info({ related }, "Autoplay: encolando canción relacionada");
        state.queue.push({ query: related, requestedBy: "🎵 Autoplay" });
      }
    }
    // ─────────────────────────────────────────────────────────────────────────

    const track = state.queue.shift();
    if (!track) {
      state.current = undefined;
      return false;
    }

    state.current = track;
    state.playbackId += 1;
    const playbackIdRef = { value: state.playbackId };

    const pipeline = startAudioPipeline(track.query, state.player, playbackIdRef);
    state.ytDlp = pipeline.ytDlp;
    state.ffmpeg = pipeline.ffmpeg;

    const started = await pipeline.started;

    // Actualiza referencias: el pipeline puede haber cambiado de proceso (fallback).
    state.ytDlp = pipeline.ytDlp;
    state.ffmpeg = pipeline.ffmpeg;

    if (!started && state.playbackId === playbackIdRef.value) {
      logger.warn({ query: track.query }, "El audio no arrancó en el tiempo límite");
      stopPipeline(state.ytDlp, state.ffmpeg);
      state.ytDlp = undefined;
      state.ffmpeg = undefined;
      state.player.stop(true);
      state.current = undefined;
      // No actualizamos lastPlayed porque la pista no llegó a reproducirse.
      scheduleNextTrack(state);
      return false;
    }

    if (started) {
      // Guarda la query como semilla para el próximo autoplay.
      state.lastPlayed = track.query;
    }

    return started;
  } catch (error) {
    logger.error({ err: error }, "Error al iniciar la pista");
    state.current = undefined;
    scheduleNextTrack(state);
    return false;
  } finally {
    state.starting = false;
  }
};
