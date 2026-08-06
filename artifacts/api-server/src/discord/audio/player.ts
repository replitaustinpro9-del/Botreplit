/**
 * Gestión de conexiones de voz y reproductores de audio por servidor.
 */

import {
  AudioPlayerStatus,
  createAudioPlayer,
  entersState,
  joinVoiceChannel,
  NoSubscriberBehavior,
  VoiceConnectionStatus,
} from "@discordjs/voice";
import type { GuildMember } from "discord.js";
import { logger } from "../../lib/logger.js";
import { audioStates } from "./store.js";
import { scheduleNextTrack } from "./queue.js";
import { stopPipeline } from "./pipeline.js";
import type { GuildAudioState } from "./types.js";

/**
 * Detiene todos los procesos de audio activos en un estado de forma segura.
 */
export const killAudioProcesses = (state: GuildAudioState): void => {
  stopPipeline(state.ytDlp, state.ffmpeg);
  state.ytDlp = undefined;
  state.ffmpeg = undefined;
};

/**
 * Conecta el bot al canal de voz del miembro indicado.
 * Reutiliza la conexión existente si ya está en el mismo canal.
 * @returns El estado de audio del servidor, o null si el miembro no está en un canal de voz.
 */
export const connectMemberToVoice = async (
  member: GuildMember,
): Promise<GuildAudioState | null> => {
  const voiceChannel = member.voice.channel;
  if (!voiceChannel) return null;

  const existing = audioStates.get(member.guild.id);
  if (existing?.connection.joinConfig.channelId === voiceChannel.id) {
    return existing;
  }

  if (existing) {
    killAudioProcesses(existing);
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
    behaviors: { noSubscriber: NoSubscriberBehavior.Play },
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
    autoplay: true,
    lastPlayed: undefined,
  };

  connection.subscribe(player);

  player.on(AudioPlayerStatus.Idle, () => {
    killAudioProcesses(state);
    scheduleNextTrack(state);
  });

  player.on("error", (error: Error) => {
    logger.error({ err: error }, "Error del reproductor de Discord");
    killAudioProcesses(state);
    scheduleNextTrack(state);
  });

  audioStates.set(member.guild.id, state);
  await entersState(connection, VoiceConnectionStatus.Ready, 20_000);
  return state;
};
