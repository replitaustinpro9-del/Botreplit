---
name: YouTube playback client
description: yt-dlp client selection and diagnostics for Discord music playback
---

For this bot's YouTube playback, yt-dlp needs the Android player client because the default client rejected otherwise playable videos as unavailable on that app.

**Why:** The default extraction path exited with code 1 and hid the real YouTube rejection, while the Android client returned a usable audio/video format.

**How to apply:** Keep the extractor argument `youtube:player_client=android` for playback and retain bounded stderr capture so future YouTube failures are visible in logs rather than silently stopping the queue.