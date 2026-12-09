# PAU◉TA

Clon moderno de **MR2-Dubbing v3.3** para pautado y ajuste de guiones de
doblaje. Núcleo en Rust, escritorio Tauri v2 e interfaz React + TypeScript +
Tailwind.

- **Producto:** PAU◉TA
- **Identificador:** `com.pauta.studio`
- **Especificación:** [`SPEC.md`](SPEC.md)
- **Referencias originales:** `_referencia_original/` y `MR2-DUBBING/`

## Estado actual

El workspace está montado de punta a punta: dominio Rust, capa IPC Tauri y
shell de PAU◉TA Studio con las seis vistas, temas, paleta de comandos y
contadores.

| Módulo | Contenido |
|---|---|
| `crates/core/src/timecode.rs` | Framerates exactos 23.976/24/25/29.97/30/50/59.94/60, drop-frame, offset, resincronización 1..N, rollover de 24 h. |
| `crates/core/src/parser.rs` | Guion MR2: `TAKE #n`, TC, personajes, subtítulos, marcas, TC cortos, `--[CA-SE]--`, rollos, conteo por personaje y round-trip. |
| `crates/core/src/settings.rs` | `settings` de 59 slots posicionales, valores desconocidos preservados. |
| `crates/core/src/legacy_files.rs` | Bancos `1`/`2`, `macros`, `Actores.txt`. |
| `crates/core/src/revision.rs` | Claves `14A`/`14B`, políticas `latest`/`all`/`base` y resolución de takes efectivos. |
| `crates/core/src/stats.rs` | Líneas, palabras, personajes y takes por take/personaje. |
| `crates/core/src/{breakdown,production,graph,estadillo,convocatorias,dubcard}.rs` | Pautado adaptativo y por personaje, re-pautado, reparto, matriz, estadillo, agenda y DubCard. |
| `crates/core/src/{exporter,importers}/` | PDF de atril, XLSX multi-hoja, CSV, SRT, RTF, XLM y DubCard BMP; importadores SRT (UTF-8/UTF-16/CP1252) y DOCX OOXML. |
| `crates/core/src/store.rs` | Persistencia `.mr2x` SQLite con esquema versionado, takes, personajes, marcas y estado del estudio. |
| `src-tauri/src/media.rs` | Motor libVLC con frames RV32 a canvas, transporte, seek, velocidad, volumen, mute, pista y M/S por canal (A1/A2). |
| `src-tauri/src/peaks.rs` | Peaks de audio con Symphonia (MP4/MKV/Ogg/WAV/MP3/FLAC), respaldo ffmpeg y caché en disco. |
| `src-tauri/src/commands/` | Comandos IPC por familia: timecode, guion, settings, sistema y producción (`project_analyze`, `agenda_plan`, `dubcard_build`). |
| `src-tauri/src/{state,media}.rs` | Estado compartido y fachada del motor de vídeo. |
| `src-tauri/src/vlc.rs` | Localización de libVLC, `VLC_PLUGIN_PATH`, carga dinámica desde `resource_dir/vlc` y fallback local a VLC instalado. |
| `src-tauri/resources/vlc/` | Runtime autocontenido de libVLC generado por `scripts/bundle_vlc_macos.sh` o CI; ignorado en git. |
| `ui/src/state/StudioContext.tsx` | Estado único del estudio: guion, reparto, marcas, agenda, DubCard y contadores; IPC con fallback local para navegador. |
| `ui/src/features/editor/` | Editor de guion, macros F1–F12, undo/redo, buscar-reemplazar, reproductor VLC nativo a canvas con fallback HTML5, waveform con peaks cacheados, loop 7/9/8 e inspector de take. Dos disposiciones: **Clásica MR2** (vídeo + TC gigante a la izquierda, guion resaltado a la derecha) y **Estudio** (paneles completos). Columnas redimensionables con presets `47/53` y `MR2 70/30`; atajo `⌘⇧M` / `Ctrl+Shift+M`. El menú lateral se puede ocultar con `⌘⇧B` para ganar espacio. La preferencia y los anchos se guardan en `localStorage`. |
| `ui/src/features/{graph,estadillo,convocatorias,dubcard}/` | El Gráfico interactivo, Estadillo por secciones, agenda con conflictos y DubCard con exportación PNG. |
| `ui/public/` y `src-tauri/icons/` | Iconos, wordmark y splash v2 de `PAUTA Studio Assets/v2/`; símbolo `PAU◉TA` vectorial y splash de arranque. |

## Comandos

```bash
# Rust
cargo check --workspace
cargo test --workspace
cargo build -p pauta-app

# UI
npm --prefix ui install
npm --prefix ui run dev        # Vite en http://localhost:1420
npm --prefix ui run typecheck
npm --prefix ui run build

# Escritorio (requiere cargo-tauri / Tauri CLI)
cargo tauri dev
cargo tauri build
```

La app de escritorio también se puede abrir con:

```bash
cargo run -p pauta-app
```

## libVLC / VLC

PAU◉TA carga libVLC dinámicamente en runtime y lo empaqueta dentro de la app.
No hace falta enlazar VLC al compilar, pero sí preparar el runtime antes de
generar el bundle:

### macOS

```bash
# VLC 3.x instalado en /Applications/VLC.app
bash scripts/bundle_vlc_macos.sh
cargo tauri build
```

El script copia `libvlc`, `libvlccore` y `plugins` a
`src-tauri/resources/vlc/`, reescribe los `install_name` con
`@loader_path` y firma ad-hoc las dylibs modificadas.

En desarrollo, si `src-tauri/resources/vlc/` no existe, `src-tauri/src/vlc.rs`
usa `/Applications/VLC.app/Contents/MacOS` como fallback.

### Windows

Instala VLC 3.x de 64 bits y copia a `src-tauri/resources/vlc/`:

```text
lib/libvlc.dll
lib/libvlccore.dll
plugins/
```

El bundle de Tauri incluye `resources/vlc/lib/**` como `vlc/lib/` y
`resources/vlc/plugins/**` como `vlc/plugins/`; al arrancar se configura
`VLC_PLUGIN_PATH` y se carga `resource_dir/vlc/lib/libvlc.dll` (o
`lib/libvlc.dylib` en macOS).

### CI

`.github/workflows/release.yml` compila:

- macOS `aarch64-apple-darwin`
- macOS `x86_64-apple-darwin`
- Windows `x86_64-pc-windows-msvc`

Instala VLC en cada runner, prepara `src-tauri/resources/vlc/` y publica los
bundles con `tauri-apps/tauri-action@v0`.

Si libVLC no está disponible, la aplicación arranca igualmente y el motor
nativo queda desactivado hasta instalar VLC o preparar el runtime.

## Estructura

```text
PAUTA/
├── crates/core/          # dominio puro, sin Tauri ni UI
├── src-tauri/            # comandos IPC, estado, ventanas e iconos
├── ui/                   # React + TypeScript + Tailwind + Vite
├── SPEC.md               # especificación funcional y plan
├── AGENTS.md             # reglas del proyecto
└── _referencia_original/ # manual y archivos legacy
```

## Nota para este volumen exFAT

El proyecto vive en `/Volumes/LaCie/PAUTA` (exFAT). macOS crea archivos
AppleDouble `._*`, y el build script de Tauri puede intentar leerlos como TOML
o JSON. Por eso:

- `target` es un enlace simbólico a un directorio APFS:
  `target -> ~/Library/Caches/pauta-target`.
- Si aparece un `._*` dentro de `src-tauri/capabilities/`, bórralo antes de
  compilar:

```bash
find src-tauri/capabilities -name '._*' -delete
```

En un clon normal sobre APFS/HFS+ no hace falta este enlace. Si se mueve el
proyecto, borra `target` y deja que Cargo lo regenere.

## Próximos pasos

1. Incluir bancos `1`/`2` y `macros` en la exportación MR2 clásica.
2. Atajos configurables y formato de runs (negrita/cursiva) en el editor.
3. Migración completa de `cnv` sin depender de `mdb-export`.
4. Pistas de audio VLC con mezcla simultánea y M/S por pista además de canal.
5. Pruebas de aceptación con proyectos reales de `_referencia_original/Ejemplos`.
