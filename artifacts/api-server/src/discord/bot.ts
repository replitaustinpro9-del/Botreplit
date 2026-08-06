import {
  AttachmentBuilder,
  Client,
  Events,
  GatewayIntentBits,
  GuildMember,
  ChatInputCommandInteraction,
  REST,
  Routes,
  SlashCommandBuilder,
} from "discord.js";
import {
  entersState,
  joinVoiceChannel,
  VoiceConnection,
  VoiceConnectionStatus,
} from "@discordjs/voice";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { logger } from "../lib/logger";

const token = process.env.DISCORD_BOT_TOKEN;
const dancingGifPath = fileURLToPath(
  new URL("../src/assets/dancing-bot.gif", import.meta.url),
);

const commands = [
  new SlashCommandBuilder()
    .setName("join")
    .setDescription("Une el bot a tu canal de voz actual"),
  new SlashCommandBuilder()
    .setName("dance")
    .setDescription("Publica el GIF del bot bailando en este canal"),
  new SlashCommandBuilder()
    .setName("leave")
    .setDescription("Saca el bot del canal de voz"),
].map((command) => command.toJSON());

const voiceConnections = new Map<string, VoiceConnection>();

let client: Client | null = null;
let ready = false;
let lastError: string | null = null;

const getGuildMember = (interaction: ChatInputCommandInteraction) => {
  if (!interaction.member) {
    return null;
  }

  return interaction.member instanceof GuildMember
    ? interaction.member
    : null;
};

const registerCommands = async (applicationId: string) => {
  const rest = new REST({ version: "10" }).setToken(token as string);
  await rest.put(Routes.applicationCommands(applicationId), { body: commands });
};

export const startDiscordBot = async () => {
  if (!token) {
    lastError = "DISCORD_BOT_TOKEN no está configurado";
    logger.warn(lastError);
    return;
  }

  if (client) {
    return;
  }

  client = new Client({
    intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates],
  });

  client.once(Events.ClientReady, async (readyClient) => {
    try {
      await registerCommands(readyClient.user.id);
      ready = true;
      lastError = null;
      logger.info(
        { tag: readyClient.user.tag, guilds: readyClient.guilds.cache.size },
        "Discord bot ready",
      );
    } catch (error) {
      lastError = error instanceof Error ? error.message : "No se pudieron registrar los comandos";
      logger.error({ err: error }, "Discord command registration failed");
    }
  });

  client.on(Events.InteractionCreate, async (interaction) => {
    if (!interaction.isChatInputCommand() || !interaction.guild) {
      return;
    }

    try {
      if (interaction.commandName === "join") {
        const member = getGuildMember(interaction);
        const voiceChannel = member?.voice.channel;

        if (!voiceChannel || !member) {
          await interaction.reply({
            content: "Primero entra a un canal de voz y vuelve a usar `/join`.",
            ephemeral: true,
          });
          return;
        }

        voiceConnections.get(interaction.guild.id)?.destroy();
        const connection = joinVoiceChannel({
          channelId: voiceChannel.id,
          guildId: voiceChannel.guild.id,
          adapterCreator: voiceChannel.guild.voiceAdapterCreator,
          selfDeaf: true,
          selfMute: true,
        });
        voiceConnections.set(interaction.guild.id, connection);

        await entersState(connection, VoiceConnectionStatus.Ready, 20_000);
        await interaction.reply({
          content: `Ya estoy en **${voiceChannel.name}**. Usa \`/dance\` para publicar el GIF.`,
        });
        return;
      }

      if (interaction.commandName === "dance") {
        if (!existsSync(dancingGifPath)) {
          await interaction.reply({
            content: "El GIF todavía no está disponible. Reinicia el bot para regenerarlo.",
            ephemeral: true,
          });
          return;
        }

        await interaction.reply({
          content:
            "¡Modo baile activado! El bot puede entrar a voz y publicar este GIF, pero Discord no permite que un bot oficial comparta pantalla como una cuenta de usuario.",
          files: [
            new AttachmentBuilder(dancingGifPath, {
              name: "dancing-bot.gif",
              description: "Un pequeño robot bailando",
            }),
          ],
        });
        return;
      }

      if (interaction.commandName === "leave") {
        const connection = voiceConnections.get(interaction.guild.id);
        if (!connection) {
          await interaction.reply({
            content: "No estoy conectado a un canal de voz.",
            ephemeral: true,
          });
          return;
        }

        connection.destroy();
        voiceConnections.delete(interaction.guild.id);
        await interaction.reply("He salido del canal de voz.");
      }
    } catch (error) {
      lastError = error instanceof Error ? error.message : "Error desconocido del bot";
      logger.error({ err: error, command: interaction.commandName }, "Discord interaction failed");

      if (interaction.replied || interaction.deferred) {
        await interaction.followUp({
          content: "No pude completar esa acción. Revisa que el bot tenga permisos para ver y conectarse al canal.",
          ephemeral: true,
        });
      } else {
        await interaction.reply({
          content: "No pude completar esa acción. Revisa los permisos del bot.",
          ephemeral: true,
        });
      }
    }
  });

  client.on("error", (error) => {
    lastError = error.message;
    logger.error({ err: error }, "Discord client error");
  });

  try {
    await client.login(token);
  } catch (error) {
    lastError = error instanceof Error ? error.message : "No se pudo iniciar sesión en Discord";
    logger.error({ err: error }, "Discord bot login failed");
    client.destroy();
    client = null;
  }
};

export const stopDiscordBot = async () => {
  for (const connection of voiceConnections.values()) {
    connection.destroy();
  }
  voiceConnections.clear();
  client?.destroy();
  client = null;
  ready = false;
};

export const getDiscordBotStatus = () => ({
  configured: Boolean(token),
  connected: ready,
  guildCount: client?.guilds.cache.size ?? 0,
  voiceConnectionCount: voiceConnections.size,
  lastError,
});