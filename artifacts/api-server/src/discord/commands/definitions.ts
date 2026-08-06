import { SlashCommandBuilder } from "discord.js";

/**
 * Definiciones de todos los slash commands del bot.
 * /autoplay es el comando principal: une al canal, publica el GIF y reproduce música.
 */
export const discordCommands = [
  new SlashCommandBuilder()
    .setName("autoplay")
    .setDescription("Entra a voz, publica el GIF de Bob Esponja y reproduce música con autoplay")
    .addStringOption((opt) =>
      opt
        .setName("cancion")
        .setDescription("Canción o URL de YouTube para reproducir")
        .setRequired(true),
    ),

  new SlashCommandBuilder()
    .setName("play")
    .setDescription("Añade una canción a la cola")
    .addStringOption((opt) =>
      opt
        .setName("cancion")
        .setDescription("URL de YouTube o texto para buscar")
        .setRequired(true),
    ),

  new SlashCommandBuilder()
    .setName("pause")
    .setDescription("Pausa la música actual"),

  new SlashCommandBuilder()
    .setName("resume")
    .setDescription("Reanuda la música pausada"),

  new SlashCommandBuilder()
    .setName("skip")
    .setDescription("Salta la canción actual"),

  new SlashCommandBuilder()
    .setName("stop")
    .setDescription("Detiene la música y vacía la cola"),

  new SlashCommandBuilder()
    .setName("join")
    .setDescription("Une el bot a tu canal de voz"),

  new SlashCommandBuilder()
    .setName("leave")
    .setDescription("Saca el bot del canal de voz"),
].map((cmd) => cmd.toJSON());
