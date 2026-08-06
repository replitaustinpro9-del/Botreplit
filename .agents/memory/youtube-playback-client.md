---
name: YouTube playback client
description: yt-dlp client selection and diagnostics for Discord music playback
---

For this bot's YouTube playback, yt-dlp uses Android player clients and accepts any best-audio format before FFmpeg normalization because some videos do not expose Opus directly.

**Why:** The default extraction path exited with code 1 and hid the real YouTube rejection; requiring `acodec=opus` also failed on videos that only exposed another audio format.

**How to apply:** Use Android player clients, `bestaudio/best`, bounded stderr capture, and FFmpeg normalization to Ogg/Opus so format selection does not block playback.