# Auditoría funcional de PAU◉TA

Fecha: 2026-12-07

## Fuente original disponible

`MR2-DUBBING/` no contiene código fuente: incluye `MR2Dubbing_v33.exe` (PE32,
VB6, UPX), `dll_mr2_2017.dll`, OCX, la base `cnv`, `settings`, `macros`, bancos
`1`/`2`, `Actores.txt` y los ejemplos de `_referencia_original/Ejemplos`.
La referencia utilizable es el manual, los datos legacy, las capturas y el
comportamiento observable, no una base de código.

## Estado verificado

```text
cargo test --workspace    OK · 152 tests core + 35 tests app (1 test VLC ignorado)
npm --prefix ui run build OK
cargo check --workspace   OK
```

El test VLC `decodes_a_video_into_frames` se ejecuta con `cargo test -p pauta-app
-- --ignored` y descodifica un MP4 de prueba a frames RV32.

## Bloqueantes P0 resueltos

1. **Motor de vídeo nativo** ✅
   - libVLC carga dinámicamente desde el bundle o VLC instalado.
   - Frames RV32 se publican en memoria compartida y la UI los pinta en canvas.
   - Transporte: play/pausa, seek por tiempo/posición, velocidad, volumen, mute,
     duración, TC y seguimiento de take.
   - Fallback HTML5 intacto si VLC no está disponible.
   - Pendiente: pistas de audio M/S por canal.

2. **Exportadores** ✅
   - PDF de atril, XLSX multi-hoja, CSV, SRT, RTF, XLM y DubCard BMP.
   - PDF con paginación, cabecera repetida `(cont.)`, filtros por personaje y
     rango de takes.

3. **Pautado automático** ✅
   - Pautado adaptativo, máximo por personaje, caracteres de respeto, tolerancia,
     pautado por personaje y re-pautado.
   - Previsualización con contadores y aplicación no destructiva.

4. **Revisiones 14A/14B** ✅
   - El parser acepta `TAKE #14A`, conserva sufijos al renumerar y resuelve
     políticas `latest`/`all`/`base`.
   - Crear/eliminar revisión desde el editor (⌘⇧R / ⌘⌥R).

## P1 resueltos en esta iteración

- **Undo/redo propio** en el guion con pila de 100 estados y agrupación de
  tecleo, más **buscar y reemplazar** (siguiente, reemplazar, todo, Aa) en el
  editor.
- **Peaks del motor VLC**: Symphonia decodifica MP4/MKV/Ogg/WAV/MP3/FLAC y
  ffmpeg actúa de respaldo; la caché en disco se indexa por ruta, tamaño y
  fecha.
- **M/S por canal**: A1 (izquierdo) y A2 (derecho) con Mute y Solo reales,
  enrutando el canal de libVLC (estéreo/izquierdo/derecho) y silenciando ambos.
- **PDF y CSV de convocatorias** desde la vista y desde el menú Exportar.
- **Importación `cnv`** (Proyecto, Estadillo y Agenda) mediante `mdb-export`
  de mdbtools.
- **Previsualización lado a lado** del importador DOCX y SRT antes de
  reemplazar o añadir al guion.

## Pendiente

- La exportación “MR2 Clásico” puede incluir también bancos `1`/`2` y `macros`
  si están cargados; hoy exporta `.mr2`, `TEXTO.rtf`, `settings` y `Actores.txt`.
- La importación `cnv` requiere `mdb-export` instalado (Homebrew/mdbtools).
- Las pistas de audio de libVLC se seleccionan una a una; el M/S de canales
  izquierdo/derecho se resuelve con el enrutado estéreo de VLC.

## Lo que ya funciona

- Timecode: framerates, drop-frame, offsets y resincronización.
- Parser conservador con round-trip exacto.
- `settings`, bancos `1`/`2`, `macros` y `Actores.txt`.
- Análisis de proyecto, El Gráfico, Estadillo, Convocatorias y DubCard.
- Apertura de proyectos `.mr2` de los ejemplos, resolución del RTF asociado y
  conversión a texto.
- Guardado/carga `.PTA`, cierre con confirmación si hay cambios.
- Vista Clásica MR2, columnas redimensionables, menú lateral ocultable,
  splash/iconos v2 y nombre PAU◉TA.
- libVLC autocontenido en macOS; workflow de release preparado.

## Plan por fases

1. **Núcleo y proyecto** ✅ `.PTA` y `.mr2x` SQLite, autosave/backups locales.
2. **Editor/pautado** ✅ parser de revisiones, pautado adaptativo, por personaje,
   re-pautado, undo/redo y buscar/reemplazar.
3. **Vídeo/audio** ✅ libVLC a canvas, transporte, M/S por canal y peaks cacheados.
4. **Producción** ✅ gráfico/estadillo/agenda/DubCard contra datos reales.
5. **Exportación/importación** ✅ PDF, XLSX, CSV, SRT, RTF, XLM, DubCard BMP,
   convocatorias PDF/CSV, SRT/DOCX con preview y `cnv`.

## Criterio de “funcional”

Cada fase se cierra con tests de dominio + prueba manual con un proyecto real
de `_referencia_original/Ejemplos` y sin regresiones en los atajos clásicos.
