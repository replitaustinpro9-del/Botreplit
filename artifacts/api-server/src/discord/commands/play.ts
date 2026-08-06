import { AttachmentBuilder, GuildMember, type ChatInputCommandInteraction } from "discord.js";
import { connectMemberToVoice } from "../audio/player.js";
import { scheduleNextTrack } from "../audio/queue.js";
import { zipGifPath, hasMediaFile } from "../media/index.js";

const getGuildMember = (i: ChatInputCommandInteraction): GuildMember | null => {
  if (!i.member) return null;
  return i.member instanceof GuildMember ? i.member : null;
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

  const playMsg = state.current
    ? `Añadido a la cola: **${query}** (suena después de la actual).`
    : `🎵 Preparando **${query}**...`;

  // Publica el GIF junto con la respuesta de reproducción.
  const files = hasMediaFile(zipGifPath)
    ? [new AttachmentBuilder(zipGifPath, { name: "zip-dance.gif", description: "Bob Esponja bailando" })]
    : [];

  await interaction.editReply({ content: playMsg, files });
};
