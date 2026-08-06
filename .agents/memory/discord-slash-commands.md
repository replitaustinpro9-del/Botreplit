---
name: Discord slash commands
description: Registration strategy for the Discord bot's slash commands
---

Slash commands are registered per guild using the guild command endpoint, not globally.

**Why:** Guild commands appear immediately after a bot restart, while global command propagation can take a long time and made the bot appear to have no commands.

**How to apply:** Keep guild registration on client ready, register against every guild currently cached by the bot, and only switch to global registration if the bot must serve servers it cannot enumerate at startup.