/**
 * API pública del bot de Discord.
 *
 * Estructura de carpetas:
 *
 *   discord/
 *   ├── index.ts                ← este archivo (start / stop / status)
 *   ├── client.ts               ← cliente Discord + manejador de interacciones
 *   ├── audio/
 *   │   ├── types.ts            ← tipos Track y GuildAudioState
 *   │   ├── store.ts            ← mapa global audioStates
 *   │   ├── pipeline.ts         ← yt-dlp + FFmpeg (Opus nativo / FFmpeg 320k VBR)
 *   │   ├── player.ts           ← conexión de voz + reproductor por servidor
 *   │   └── queue.ts            ← cola de reproducción y avance automático
 *   ├── commands/
 *   │   ├── definitions.ts      ← definiciones de slash commands
 *   │   ├── register.ts         ← registro por servidor (guild)
 *   │   ├── zip.ts              ← /zip  (comando principal)
 *   │   ├── play.ts             ← /play
 *   │   ├── controls.ts         ← /pause /resume /skip /stop
 *   │   ├── join.ts             ← /join
 *   │   └── leave.ts            ← /leave
 *   └── media/
 *       ├── index.ts            ← rutas de archivos multimedia
 *       └── zip-dance.gif       ← GIF de Bob Esponja (Tenor)
 */

import {
  Client,
  Events,
  GatewayIntentBits,
  type ChatInputCommandInteraction,
} from "discord.js";
import { logger } from "../lib/logger.js";
import { audioStates } from "./audio/store.js";
import { killAudioProcesses } from "./audio/player.js";
import { registerCommands } from "./commands/register.js";
import { handleAutoplay } from "./commands/autoplay.js";
import { handlePlay } from "./commands/play.js";
import { handlePause, handleResume, handleSkip, handleStop } from "./commands/controls.js";
import { handleJoin } from "./commands/join.js";
import { handleLeave } from "./commands/leave.js";

const token = process.env.DISCORD_BOT_TOKEN;

let client: Client | null = null;
let ready = false;
let lastError: string | null = null;

/** Despacha la interacción al handler correcto. */
const dispatch = async (interaction: ChatInputCommandInteraction): Promise<void> => {
  switch (interaction.commandName) {
    case "autoplay": return handleAutoplay(interaction);
    case "play":   return handlePlay(interaction);
    case "pause":  return handlePause(interaction);
    case "resume": return handleResume(interaction);
    case "skip":   return handleSkip(interaction);
    case "stop":   return handleStop(interaction);
    case "join":   return handleJoin(interaction);
    case "leave":  return handleLeave(interaction);
    default:
      logger.warn({ command: interaction.commandName }, "Comando desconocido recibido");
  }
};

export const startDiscordBot = async (): Promise<void> => {
  if (!token) {
    lastError = "DISCORD_BOT_TOKEN no está configurado";
    logger.warn(lastError);
    return;
  }

  if (client) return;

  client = new Client({
    intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates],
  });

  client.once(Events.ClientReady, async (readyClient) => {
    try {
      await registerCommands(readyClient, token as string);
      ready = true;
      lastError = null;
      logger.info(
        { tag: readyClient.user.tag, guilds: readyClient.guilds.cache.size },
        "Bot de Discord listo",
      );
    } catch (error) {
      lastError = error instanceof Error ? error.message : "Error al registrar comandos";
      logger.error({ err: error }, "Error registrando comandos de Discord");
    }
  });

  client.on(Events.InteractionCreate, async (interaction) => {
    if (!interaction.isChatInputCommand() || !interaction.guild) return;

    try {
      await dispatch(interaction);
    } catch (error) {
      lastError = error instanceof Error ? error.message : "Error desconocido";
      logger.error({ err: error, command: interaction.commandName }, "Error en interacción de Discord");

      const msg = "No pude completar esa acción. Revisa los permisos del bot.";
      if (interaction.replied || interaction.deferred) {
        await interaction.followUp({ content: msg, ephemeral: true });
      } else {
        await interaction.reply({ content: msg, ephemeral: true });
      }
    }
  });

  client.on("error", (error) => {
    lastError = error.message;
    logger.error({ err: error }, "Error del cliente de Discord");
  });

  try {
    await client.login(token);
  } catch (error) {
    lastError = error instanceof Error ? error.message : "No se pudo iniciar sesión";
    logger.error({ err: error }, "Error al iniciar sesión en Discord");
    client.destroy();
    client = null;
  }
};

export const stopDiscordBot = async (): Promise<void> => {
  for (const state of audioStates.values()) {
    killAudioProcesses(state);
    state.player.stop(true);
    state.connection.destroy();
  }
  audioStates.clear();
  client?.destroy();
  client = null;
  ready = false;
};

export const getDiscordBotStatus = () => ({
  configured: Boolean(token),
  connected: ready,
  guildCount: client?.guilds.cache.size ?? 0,
  voiceConnectionCount: audioStates.size,
  playingGuildCount: [...audioStates.values()].filter((s) => Boolean(s.current)).length,
  lastError,
});
