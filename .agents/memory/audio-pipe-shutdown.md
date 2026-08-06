---
name: Audio pipe shutdown
description: Safe shutdown behavior for the YouTube-to-FFmpeg Discord audio pipe
---

When stopping or skipping a track, detach yt-dlp's stdout from FFmpeg stdin, destroy the streams, absorb EPIPE errors, then terminate both child processes.

**Why:** FFmpeg can close while yt-dlp is still writing buffered bytes; without explicit stream error handling, the resulting EPIPE crashes the whole Discord bot.

**How to apply:** Preserve the unpipe/destroy/error-listener sequence whenever the streaming pipeline is changed.