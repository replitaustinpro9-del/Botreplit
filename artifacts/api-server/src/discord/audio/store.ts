import type { GuildAudioState } from "./types.js";

/**
 * Mapa global de estado de audio por servidor (guildId → estado).
 * Un solo mapa compartido por todos los módulos del bot.
 */
export const audioStates = new Map<string, GuildAudioState>();
