# Sidecars de PAU·TA

Tauri resuelve aquí los binarios externos declarados en `bundle.externalBin`.
Para FFmpeg, el nombre debe incluir el target triple:

```text
ffmpeg-aarch64-apple-darwin
ffmpeg-x86_64-apple-darwin
ffmpeg-x86_64-pc-windows-msvc.exe
```

La integración real (extracción de audio, peaks y reproducción) llega en la
fase F4. No se versionan binarios grandes en el repositorio; el CI los descarga
y verifica por checksum antes de empaquetar.
