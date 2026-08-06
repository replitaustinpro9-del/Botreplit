/**
 * /autoplay — Comando principal del bot.
 *
 * Flujo completo en un solo comando:
 *   1. Comprueba que el usuario esté en un canal de voz.
 *   2. Verifica que el GIF esté disponible en disco.
 *   3. Difiere la respuesta (da tiempo al bot para conectarse y buscar).
 *   4. Conecta el bot al canal de voz.
 *   5. Publica el GIF de Bob Esponja bailando.
 *   6. Busca la canción en YouTube y la encola.
 *   7. Espera a que la reproducción arranque de verdad antes de responder.
 *   8. Responde con el estado real de la reproducción.
 *
 * Pipeline de audio (máxima calidad):
 *   - Ruta 1: WebM/Opus nativo de YouTube → sin recodificación.
 *   - Ruta 2: Mejor audio disponible → FFmpeg libopus 320 kbps VBR 48 kHz.
 */

import { AttachmentBuilder, type ChatInputCommandInteraction } from "discord.js";
import { GuildMember } from "discord.js";
import { audioStates } from "../audio/store.js";
import { connectMemberToVoice } from "../audio/player.js";
import { playNextTrack } from "../audio/queue.js";
import { zipGifPath, hasMediaFile } from "../media/index.js";

const getGuildMember = (interaction: ChatInputCommandInteraction): GuildMember | null => {
  if (!interaction.member) return null;
  return interaction.member instanceof GuildMember ? interaction.member : null;
};

export const handleAutoplay = async (
  interaction: ChatInputCommandInteraction,
): Promise<void> => {
  const member = getGuildMember(interaction);
  const song = interaction.options.getString("cancion", true).trim();

  if (!member?.voice.channel) {
    await interaction.reply({
      content: "Primero entra a un canal de voz y vuelve a usar `/autoplay`.",
      ephemeral: true,
    });
    return;
  }

  if (!hasMediaFile(zipGifPath)) {
    await interaction.reply({
      content: "No encontré el GIF. Reinicia el bot.",
      ephemeral: true,
    });
    return;
  }

  // Difiere para tener hasta 15 min de tiempo de respuesta.
  await interaction.deferReply();

  const state = await connectMemberToVoice(member);
  if (!state) {
    await interaction.editReply("No encontré tu canal de voz.");
    return;
  }

  // Re-activa el autoplay en caso de que /stop lo hubiera desactivado.
  state.autoplay = true;
  // Encola la canción.
  state.queue.push({ query: song, requestedBy: interaction.user.username });

  // Lanza reproducción si no hay ninguna activa y espera a que realmente empiece.
  let playMsg = "La canción quedó en la cola.";
  if (!state.current && !state.starting) {
    const started = await playNextTrack(state);
    playMsg = started
      ? `🎵 Reproduciendo **${song}**`
      : `⚠️ No pude reproducir **${song}**. Intenta con un enlace directo de YouTube.`;
  }

  await interaction.editReply({
    content: `¡ZIP! Estoy en **${member.voice.channel.name}**. ${playMsg}`,
    files: [
      new AttachmentBuilder(zipGifPath, {
        name: "zip-dance.gif",
        description: "Bob Esponja bailando",
      }),
    ],
  });
};

export { audioStates };
