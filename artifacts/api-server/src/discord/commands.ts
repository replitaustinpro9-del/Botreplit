import { SlashCommandBuilder } from "discord.js";

export const discordCommands = [
  new SlashCommandBuilder()
    .setName("join")
    .setDescription("Une el bot a tu canal de voz actual"),
  new SlashCommandBuilder()
    .setName("play")
    .setDescription("Reproduce música de YouTube en tu canal de voz")
    .addStringOption((option) =>
      option
        .setName("cancion")
        .setDescription("URL de YouTube o texto para buscar")
        .setRequired(true),
    ),
  new SlashCommandBuilder()
    .setName("pause")
    .setDescription("Pausa la música actual"),
  new SlashCommandBuilder()
    .setName("resume")
    .setDescription("Continúa la música pausada"),
  new SlashCommandBuilder()
    .setName("skip")
    .setDescription("Salta la canción actual"),
  new SlashCommandBuilder()
    .setName("stop")
    .setDescription("Detiene la música y vacía la cola"),
  new SlashCommandBuilder()
    .setName("zip")
    .setDescription("Entra a voz, publica el GIF y reproduce música")
    .addStringOption((option) =>
      option
        .setName("cancion")
        .setDescription("URL de YouTube o texto para buscar (opcional)")
        .setRequired(false),
    ),
  new SlashCommandBuilder()
    .setName("leave")
    .setDescription("Saca el bot del canal de voz"),
].map((command) => command.toJSON());