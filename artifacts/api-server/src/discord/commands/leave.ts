import type { ChatInputCommandInteraction } from "discord.js";
import { audioStates } from "../audio/store.js";
import { killAudioProcesses } from "../audio/player.js";

export const handleLeave = async (
  interaction: ChatInputCommandInteraction,
): Promise<void> => {
  const state = audioStates.get(interaction.guild!.id);
  if (!state) {
    await interaction.reply({ content: "No estoy en ningún canal de voz.", ephemeral: true });
    return;
  }

  killAudioProcesses(state);
  state.player.stop(true);
  state.connection.destroy();
  audioStates.delete(interaction.guild!.id);

  await interaction.reply("Salí del canal de voz.");
};
