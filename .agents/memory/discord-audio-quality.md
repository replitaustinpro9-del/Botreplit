---
name: Discord audio quality
description: Audio encoding choice for the Discord music bot
---

The music path uses the system `libopus` encoder through FFmpeg, producing Ogg/Opus at 48 kHz stereo and 128 kbps before Discord receives it.

**Why:** This avoids an extra PCM-to-Opus conversion step and reaches Discord's practical voice-quality ceiling without depending on an optional native Node Opus package.

**How to apply:** Keep YouTube extraction on the best audio format available, preserve the FFmpeg `libopus`/Ogg settings, and do not add a second encoder unless the current runtime stops loading the system codec.