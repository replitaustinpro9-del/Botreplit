import type { ChatInputCommandInteraction } from "discord.js";
import { GuildMember } from "discord.js";
import { connectMemberToVoice } from "../audio/player.js";
import { scheduleNextTrack } from "../audio/queue.js";

const getGuildMember = (interaction: ChatInputCommandInteraction): GuildMember | null => {
  if (!interaction.member) return null;
  return interaction.member instanceof GuildMember ? interaction.member : null;
};

export const handlePlay = async (
  interaction: ChatInputCommandInteraction,
): Promise<void> => {
  const member = getGuildMember(interaction);
  const query = interaction.options.getString("cancion", true).trim();

  if (!member?.voice.channel) {
    await interaction.reply({
      content: "Primero entra a un canal de voz para que pueda unirme.",
      ephemeral: true,
    });
    return;
  }

  await interaction.deferReply();
  const state = await connectMemberToVoice(member);
  if (!state) {
    await interaction.editReply("No encontré tu canal de voz.");
    return;
  }

  // Re-activa el autoplay en caso de que /stop lo hubiera desactivado.
  state.autoplay = true;
  state.queue.push({ query, requestedBy: interaction.user.username });
  if (!state.current) scheduleNextTrack(state);

  await interaction.editReply(
    state.current
      ? `Añadido a la cola: **${query}** (suena después de la actual).`
      : `Preparando **${query}**...`,
  );
};
