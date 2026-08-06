import {
  AttachmentBuilder,
  Client,
  Events,
  GatewayIntentBits,
  GuildMember,
  ChatInputCommandInteraction,
  REST,
  Routes,
} from "discord.js";
import {
  AudioPlayer,
  AudioPlayerStatus,
  createAudioPlayer,
  createAudioResource,
  entersState,
  joinVoiceChannel,
  NoSubscriberBehavior,
  StreamType,
  VoiceConnection,
  VoiceConnectionStatus,
} from "@discordjs/voice";
import type {
  ChildProcess,
  ChildProcessWithoutNullStreams,
} from "node:child_process";
import { spawn } from "node:child_process";
import { logger } from "../lib/logger";
import { discordCommands } from "./commands";
import { hasMediaFile, zipGifPath } from "./media";

const token = process.env.DISCORD_BOT_TOKEN;

type Track = {
  query: string;
  requestedBy: string;
};

type GuildAudioState = {
  connection: VoiceConnection;
  player: AudioPlayer;
  queue: Track[];
  current: Track | undefined;
  ytDlp: ChildProcess | undefined;
  ffmpeg: ChildProcessWithoutNullStreams | undefined;
  starting: boolean;
  advanceScheduled: boolean;
  playbackId: number;
};

const audioStates = new Map<string, GuildAudioState>();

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

const registerCommands = async (readyClient: Client<true>) => {
  const rest = new REST({ version: "10" }).setToken(token as string);
  const guilds = [...readyClient.guilds.cache.values()];

  if (guilds.length === 0) {
    throw new Error(
      "El bot inició sesión, pero no tiene ningún servidor disponible para registrar comandos",
    );
  }

  // Remove an earlier global registration so commands are not shown twice.
  await rest.put(Routes.applicationCommands(readyClient.user.id), {
    body: [],
  });

  await Promise.all(
    guilds.map((guild) =>
      rest.put(Routes.applicationGuildCommands(readyClient.user.id, guild.id), {
        body: discordCommands,
      }),
    ),
  );

  logger.info(
    { guilds: guilds.length, commands: discordCommands.length },
    "Discord guild commands registered",
  );
};

const stopAudioProcesses = (state: GuildAudioState) => {
  if (state.ytDlp?.stdout && state.ffmpeg?.stdin) {
    state.ytDlp.stdout.unpipe(state.ffmpeg.stdin);
  }
  state.ffmpeg?.stdin?.destroy();
  state.ytDlp?.stdout?.destroy();
  state.ytDlp?.kill("SIGKILL");
  state.ffmpeg?.stdout?.destroy();
  state.ffmpeg?.kill("SIGKILL");
  state.ytDlp = undefined;
  state.ffmpeg = undefined;
};

const scheduleNextTrack = (state: GuildAudioState) => {
  if (state.advanceScheduled) {
    return;
  }

  state.advanceScheduled = true;
  queueMicrotask(() => {
    state.advanceScheduled = false;
    void playNextTrack(state);
  });
};

const playNextTrack = async (state: GuildAudioState): Promise<boolean> => {
  if (state.starting || state.player.state.status !== AudioPlayerStatus.Idle) {
    return false;
  }

  const track = state.queue.shift();
  if (!track) {
    state.current = undefined;
    return false;
  }

  state.starting = true;
  state.current = track;
  state.playbackId += 1;
  const playbackId = state.playbackId;

  try {
    const source = /^https?:\/\//i.test(track.query.trim())
      ? track.query.trim()
      : `ytsearch1:${track.query.trim()}`;
    const ytDlp = spawn(
      "yt-dlp",
      [
        "--no-playlist",
        "--no-warnings",
        "--quiet",
        "--extractor-args",
        "youtube:player_client=android_vr,android",
        "--extractor-retries",
        "2",
        "--retries",
        "2",
        "-f",
        "bestaudio/best",
        "-o",
        "-",
        source,
      ],
      { stdio: ["ignore", "pipe", "pipe"] },
    );
    const ffmpeg = spawn(
      "ffmpeg",
      [
        "-hide_banner",
        "-loglevel",
        "error",
        "-i",
        "pipe:0",
        "-vn",
        "-c:a",
        "libopus",
        "-b:a",
        "160k",
        "-vbr",
        "on",
        "-compression_level",
        "10",
        "-application",
        "audio",
        "-ar",
        "48000",
        "-ac",
        "2",
        "-f",
        "ogg",
        "pipe:1",
      ],
      { stdio: ["pipe", "pipe", "pipe"] },
    );
    state.ytDlp = ytDlp;
    state.ffmpeg = ffmpeg;
    // A stopped player can close the audio consumer while yt-dlp still has
    // buffered bytes. Consume pipe errors so skip/stop never crashes the bot.
    ytDlp.stdout.on("error", (error) => {
      if ((error as NodeJS.ErrnoException).code !== "EPIPE") {
        logger.warn({ err: error }, "yt-dlp output stream failed");
      }
    });
    ffmpeg.stdin.on("error", (error) => {
      if ((error as NodeJS.ErrnoException).code !== "EPIPE") {
        logger.warn({ err: error }, "FFmpeg input stream failed");
      }
    });
    ffmpeg.stdout.on("error", (error) => {
      if ((error as NodeJS.ErrnoException).code !== "EPIPE") {
        logger.warn({ err: error }, "FFmpeg output stream failed");
      }
    });
    ytDlp.stdout.pipe(ffmpeg.stdin);

    let ytDlpError = "";
    let ffmpegError = "";
    ytDlp.stderr?.on("data", (chunk: Buffer) => {
      ytDlpError += chunk.toString();
      ytDlpError = ytDlpError.slice(-2000);
    });
    ffmpeg.stderr.on("data", (chunk: Buffer) => {
      ffmpegError += chunk.toString();
      ffmpegError = ffmpegError.slice(-2000);
    });
    ytDlp.on("error", (error) => {
      if (state.playbackId === playbackId) {
        logger.error({ err: error }, "yt-dlp failed");
        state.player.stop(true);
      }
    });
    ytDlp.on("close", (code) => {
      if (code !== 0 && state.playbackId === playbackId) {
        logger.warn(
          {
            code,
            query: track.query,
            details: ytDlpError.trim() || "Sin detalles de yt-dlp",
          },
          "yt-dlp exited with an error",
        );
        state.player.stop(true);
      }
    });
    ffmpeg.on("error", (error) => {
      if (state.playbackId === playbackId) {
        logger.error({ err: error }, "FFmpeg failed");
        state.player.stop(true);
      }
    });
    ffmpeg.on("close", (code) => {
      if (code !== 0 && state.playbackId === playbackId) {
        logger.warn(
          {
            code,
            query: track.query,
            details: ffmpegError.trim() || "Sin detalles de FFmpeg",
          },
          "FFmpeg exited with an error",
        );
        state.player.stop(true);
      }
    });
    state.player.play(
      createAudioResource(ffmpeg.stdout, {
        inputType: StreamType.OggOpus,
      }),
    );
    const started = await new Promise<boolean>((resolve) => {
      let settled = false;
      const settle = (value: boolean) => {
        if (settled) {
          return;
        }
        settled = true;
        clearTimeout(timeout);
        state.player.off(AudioPlayerStatus.Playing, onPlaying);
        state.player.off(AudioPlayerStatus.Idle, onIdle);
        resolve(value);
      };
      const onPlaying = () => settle(true);
      const onIdle = () => settle(false);
      const timeout = setTimeout(() => settle(false), 15_000);

      state.player.once(AudioPlayerStatus.Playing, onPlaying);
      state.player.once(AudioPlayerStatus.Idle, onIdle);
    });
    if (!started && state.playbackId === playbackId) {
      logger.warn({ query: track.query }, "Audio did not start within 15 seconds");
      stopAudioProcesses(state);
      state.player.stop(true);
      state.current = undefined;
      scheduleNextTrack(state);
      return false;
    }
    return started;
  } catch (error) {
    logger.error({ err: error, query: track.query }, "Could not start audio track");
    state.current = undefined;
    scheduleNextTrack(state);
    return false;
  } finally {
    state.starting = false;
  }
};

const connectMemberToVoice = async (
  member: GuildMember,
): Promise<GuildAudioState | null> => {
  const voiceChannel = member.voice.channel;
  if (!voiceChannel) {
    return null;
  }

  const existing = audioStates.get(member.guild.id);
  if (
    existing &&
    existing.connection.joinConfig.channelId === voiceChannel.id
  ) {
    return existing;
  }

  if (existing) {
    stopAudioProcesses(existing);
    existing.player.stop(true);
    existing.connection.destroy();
  }

  const connection = joinVoiceChannel({
    channelId: voiceChannel.id,
    guildId: voiceChannel.guild.id,
    adapterCreator: voiceChannel.guild.voiceAdapterCreator,
    selfDeaf: true,
    selfMute: false,
  });
  const player = createAudioPlayer({
    behaviors: {
      noSubscriber: NoSubscriberBehavior.Play,
    },
  });
  const state: GuildAudioState = {
    connection,
    player,
    queue: [],
    current: undefined,
    ytDlp: undefined,
    ffmpeg: undefined,
    starting: false,
    advanceScheduled: false,
    playbackId: 0,
  };

  connection.subscribe(player);
  player.on(AudioPlayerStatus.Idle, () => {
    stopAudioProcesses(state);
    scheduleNextTrack(state);
  });
  player.on("error", (error: Error) => {
    logger.error({ err: error }, "Discord audio player error");
    stopAudioProcesses(state);
    scheduleNextTrack(state);
  });
  audioStates.set(member.guild.id, state);
  await entersState(connection, VoiceConnectionStatus.Ready, 20_000);
  return state;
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
      await registerCommands(readyClient);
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

        const state = await connectMemberToVoice(member);
        if (!state) {
          await interaction.reply({
            content: "Primero entra a un canal de voz y vuelve a usar `/join`.",
            ephemeral: true,
          });
          return;
        }
        await interaction.reply({
          content: `Ya estoy en **${voiceChannel.name}**. Usa \`/play\` para reproducir música.`,
        });
        return;
      }

      if (interaction.commandName === "play") {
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

        state.queue.push({
          query,
          requestedBy: interaction.user.username,
        });
        if (!state.current) {
          scheduleNextTrack(state);
        }
        await interaction.editReply(
          `Añadido a la cola: **${query}**. ${state.current ? "Sonará cuando termine la actual." : "Preparando el audio..."}`,
        );
        return;
      }

      if (interaction.commandName === "pause") {
        const state = audioStates.get(interaction.guild.id);
        if (!state?.current) {
          await interaction.reply({
            content: "No hay ninguna canción reproduciéndose.",
            ephemeral: true,
          });
          return;
        }
        state.player.pause();
        await interaction.reply(`Pausado: **${state.current.query}**`);
        return;
      }

      if (interaction.commandName === "resume") {
        const state = audioStates.get(interaction.guild.id);
        if (!state?.current) {
          await interaction.reply({
            content: "No hay ninguna canción pausada.",
            ephemeral: true,
          });
          return;
        }
        state.player.unpause();
        await interaction.reply(`Reanudado: **${state.current.query}**`);
        return;
      }

      if (interaction.commandName === "skip") {
        const state = audioStates.get(interaction.guild.id);
        if (!state?.current) {
          await interaction.reply({
            content: "No hay ninguna canción para saltar.",
            ephemeral: true,
          });
          return;
        }
        const skipped = state.current.query;
        state.current = undefined;
        stopAudioProcesses(state);
        state.player.stop(true);
        scheduleNextTrack(state);
        await interaction.reply(`Saltada: **${skipped}**`);
        return;
      }

      if (interaction.commandName === "stop") {
        const state = audioStates.get(interaction.guild.id);
        if (!state) {
          await interaction.reply({
            content: "No hay música activa.",
            ephemeral: true,
          });
          return;
        }
        const removed = state.queue.length;
        state.queue.length = 0;
        state.current = undefined;
        stopAudioProcesses(state);
        state.player.stop(true);
        await interaction.reply(
          `Música detenida y cola vaciada (${removed} ${removed === 1 ? "canción" : "canciones"} eliminadas).`,
        );
        return;
      }

      if (interaction.commandName === "zip") {
        const member = getGuildMember(interaction);
        const requestedSong = interaction.options.getString("cancion", true).trim();
        if (!member?.voice.channel) {
          await interaction.reply({
            content: "Primero entra a un canal de voz para que pueda unirme.",
            ephemeral: true,
          });
          return;
        }

        if (!hasMediaFile(zipGifPath)) {
          await interaction.reply({
            content: "No encontré el GIF de `/zip` en los archivos del bot.",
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

        state.queue.push({
          query: requestedSong,
          requestedBy: interaction.user.username,
        });

        let playbackMessage = "La canción quedó añadida a la cola.";
        if (!state.current && !state.starting) {
          const started = await playNextTrack(state);
          playbackMessage = started
            ? `Reproduciendo **${requestedSong}** en tu canal de voz.`
            : `No pude iniciar **${requestedSong}**. Revisa el siguiente error de YouTube o prueba con un enlace directo.`;
        }

        await interaction.editReply({
          content:
            `¡Zip activado! Estoy en tu canal de voz y aquí tienes el GIF bailando. ${playbackMessage} Discord no permite que un bot oficial comparta pantalla como una cuenta de usuario.`,
          files: [
            new AttachmentBuilder(zipGifPath, {
              name: "zip-dance.gif",
              description: "Bob Esponja bailando",
            }),
          ],
        });
        return;
      }

      if (interaction.commandName === "leave") {
        const state = audioStates.get(interaction.guild.id);
        if (!state) {
          await interaction.reply({
            content: "No estoy conectado a un canal de voz.",
            ephemeral: true,
          });
          return;
        }

        stopAudioProcesses(state);
        state.player.stop(true);
        state.connection.destroy();
        audioStates.delete(interaction.guild.id);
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
  for (const state of audioStates.values()) {
    stopAudioProcesses(state);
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
  playingGuildCount: [...audioStates.values()].filter((state) => Boolean(state.current)).length,
  lastError,
});