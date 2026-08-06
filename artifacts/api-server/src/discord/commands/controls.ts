/**
 * Controles de reproducción: pause, resume, skip, stop.
 *
 * /stop también desactiva el autoplay para que el bot no siga reproduciendo
 * solo. /play y /zipbpt lo reactivian automáticamente.
 */

import type { ChatInputCommandInteraction } from "discord.js";
import { audioStates } from "../audio/store.js";
import { killAudioProcesses } from "../audio/player.js";
import { scheduleNextTrack } from "../audio/queue.js";

export const handlePause = async (
  interaction: ChatInputCommandInteraction,
): Promise<void> => {
  const state = audioStates.get(interaction.guild!.id);
  if (!state?.current) {
    await interaction.reply({ content: "No hay ninguna canción reproduciéndose.", ephemeral: true });
    return;
  }
  state.player.pause();
  await interaction.reply(`⏸ Pausado: **${state.current.query}**`);
};

export const handleResume = async (
  interaction: ChatInputCommandInteraction,
): Promise<void> => {
  const state = audioStates.get(interaction.guild!.id);
  if (!state?.current) {
    await interaction.reply({ content: "No hay ninguna canción pausada.", ephemeral: true });
    return;
  }
  state.player.unpause();
  await interaction.reply(`▶️ Reanudado: **${state.current.query}**`);
};

export const handleSkip = async (
  interaction: ChatInputCommandInteraction,
): Promise<void> => {
  const state = audioStates.get(interaction.guild!.id);
  if (!state?.current) {
    await interaction.reply({ content: "No hay ninguna canción para saltar.", ephemeral: true });
    return;
  }
  const skipped = state.current.query;
  state.current = undefined;
  killAudioProcesses(state);
  state.player.stop(true);
  scheduleNextTrack(state);
  await interaction.reply(`⏭ Saltada: **${skipped}**`);
};

export const handleStop = async (
  interaction: ChatInputCommandInteraction,
): Promise<void> => {
  const state = audioStates.get(interaction.guild!.id);
  if (!state) {
    await interaction.reply({ content: "No hay música activa.", ephemeral: true });
    return;
  }
  const removed = state.queue.length;
  state.queue.length = 0;
  state.current = undefined;
  // Desactiva el autoplay: el usuario detuvo la música intencionalmente.
  state.autoplay = false;
  killAudioProcesses(state);
  state.player.stop(true);
  await interaction.reply(
    `⏹ Música detenida y autoplay desactivado. Cola vaciada (${removed} ${removed === 1 ? "canción" : "canciones"}).`,
  );
};
