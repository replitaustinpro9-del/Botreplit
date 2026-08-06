---
name: Discord audio smart pipeline
description: Pipeline de audio de dos rutas para máxima calidad sin recodificación innecesaria
---

## Regla
Intentar siempre primero la pista WebM/Opus nativa de YouTube (`-f bestaudio[acodec=opus]`).
Si yt-dlp sale con código ≠ 0 (formato no disponible), arrancar automáticamente la ruta de respaldo
con `bestaudio/best` → FFmpeg libopus 320 kbps VBR, 48 kHz, estéreo, compression_level 10.

## Por qué
- La ruta nativa (formato 251, ~134 kbps) no recodifica = cero pérdida de calidad antes de que Discord comprima el stream.
- Forzar `-f bestaudio[acodec=opus]` en todos los vídeos lanza error "Requested format is not available" para vídeos que sólo tienen M4A/MP4.
- La ruta FFmpeg cubre ese caso con calidad máxima (320 kbps VBR supera el techo de los canales de Discord).

## Cómo aplicar
Archivo: `artifacts/api-server/src/discord/audio/pipeline.ts`
- `startAudioPipeline()` lanza ruta 1 (WebmOpus), escucha el evento `close` de yt-dlp.
- Si code ≠ 0 → `startFallback()` lanza ruta 2 (OggOpus vía FFmpeg).
- `stopPipeline()` mata ambos procesos de forma segura (unpipe + SIGKILL).

## Clientes de yt-dlp
Usar `android_vr,android` para evitar "Sign in to confirm you're not a bot".
