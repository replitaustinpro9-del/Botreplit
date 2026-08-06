import { REST, Routes } from "discord.js";
import type { Client } from "discord.js";
import { logger } from "../../lib/logger.js";
import { discordCommands } from "./definitions.js";

/**
 * Registra los slash commands por servidor (guild) para que aparezcan
 * inmediatamente, sin esperar la propagación global de Discord (hasta 1 hora).
 * También limpia cualquier comando global anterior para evitar duplicados.
 */
export const registerCommands = async (
  readyClient: Client<true>,
  token: string,
): Promise<void> => {
  const rest = new REST({ version: "10" }).setToken(token);
  const guilds = [...readyClient.guilds.cache.values()];

  if (guilds.length === 0) {
    throw new Error(
      "El bot inició sesión pero no pertenece a ningún servidor; no se pueden registrar comandos",
    );
  }

  // Borra comandos globales para evitar duplicados con los comandos de servidor.
  await rest.put(Routes.applicationCommands(readyClient.user.id), { body: [] });

  await Promise.all(
    guilds.map((guild) =>
      rest.put(
        Routes.applicationGuildCommands(readyClient.user.id, guild.id),
        { body: discordCommands },
      ),
    ),
  );

  logger.info(
    { guilds: guilds.length, commands: discordCommands.length },
    "Comandos de Discord registrados",
  );
};
