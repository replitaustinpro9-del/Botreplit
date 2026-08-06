# Discord bot

## Estructura

- `bot.ts` — conexión con Discord, registro de comandos y coordinación del bot.
- `commands.ts` — definición de los slash commands que Discord publica por servidor.
- `media.ts` — rutas de los archivos multimedia.
- `media/zip-dance.gif` — GIF que publica `/zip`.

## Comando principal

`/zip cancion:<URL o búsqueda>` hace todo el flujo:

1. Comprueba que el usuario esté en un canal de voz.
2. Conecta el bot a ese canal.
3. Publica el GIF de Bob Esponja bailando.
4. Busca la canción con `yt-dlp`.
5. Convierte cualquier formato de audio disponible a Ogg/Opus con FFmpeg.
6. Espera a que Discord confirme que la reproducción comenzó.

## Audio

La extracción prueba los clientes Android de YouTube y acepta `bestaudio/best`,
en lugar de exigir que cada resultado tenga una pista Opus. FFmpeg normaliza la
salida a 48 kHz estéreo y 160 kbps Opus antes de enviarla a Discord.