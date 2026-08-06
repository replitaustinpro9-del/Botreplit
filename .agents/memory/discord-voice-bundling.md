---
name: Discord voice bundling
description: Runtime bundling constraint for Discord voice dependencies in this workspace
---

Discord voice libraries load native bindings and optional FFmpeg modules at runtime, so they must remain external to esbuild rather than being bundled.

**Why:** Bundling them caused startup failures for the native `.node` binding and the optional `ffmpeg-static` resolver.

**How to apply:** When adding Discord voice features to the API server, keep `discord.js`, `@discordjs/voice`, `prism-media`, `ffmpeg-static`, and the Davey packages external in the server build configuration.