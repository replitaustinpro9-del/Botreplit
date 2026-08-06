import type { ChatInputCommandInteraction } from "discord.js";
import { GuildMember } from "discord.js";
import { connectMemberToVoice } from "../audio/player.js";

const getGuildMember = (interaction: ChatInputCommandInteraction): GuildMember | null => {
  if (!interaction.member) return null;
  return interaction.member instanceof GuildMember ? interaction.member : null;
};

export const handleJoin = async (
  interaction: ChatInputCommandInteraction,
): Promise<void> => {
  const member = getGuildMember(interaction);
  const voiceChannel = member?.voice.channel;

  if (!voiceChannel || !member) {
    await interaction.reply({
      content: "Primero entra a un canal de voz y vuelve a usar `/join`.",
      ephemeral: true,
    });
    return;
  }

  const state = await connectMemberToVoice(member);
  if (!state) {
    await interaction.reply({
      content: "No pude conectarme al canal de voz.",
      ephemeral: true,
    });
    return;
  }

  await interaction.reply(`Conectado a **${voiceChannel.name}**. Usa \`/zip\` para reproducir música.`);
};
