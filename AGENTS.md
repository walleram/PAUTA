# AGENTS.md — Proyecto Clon de MR2 (Pautado y Ajuste de Guiones de Doblaje)

## 1. Objetivo del Proyecto
Desarrollar una aplicación de escritorio multiplataforma (Windows y macOS) que replique al 100% la funcionalidad clásica de **MR2 Dubbing v3.3** (pautado, ajuste, sincronización por *timecode*, El Gráfico, Convocatorias y DubCard), modernizando su interfaz y mejorando su flujo de trabajo sin romper la compatibilidad con los archivos ni los atajos profesionales del sector.

## 2. Stack Tecnológico Obligatorio
- **Backend / Core:** Rust (edición 2021+).
- **Framework Desktop:** Tauri v2 (compilación nativa para Windows `.msi`/`.exe` y macOS `.dmg`/`.app`).
- **Base de datos de proyecto:** SQLite (`rusqlite` o `sqlx`) para el formato moderno `.mr2x`, modelando las entidades reales de MR2 (`Proyecto`, `Estadillo`, `Agenda`, `Takes`, `Personajes`, `DubCard`) y manteniendo compatibilidad con los ficheros originales (`settings`, `macros`, bancos `1`/`2`, `Actores.txt` en `ISO-8859-1` y el formato de texto de guion descrito en `_referencia_original/manual_mr2_texto.txt`).
- **Frontend:** TypeScript + React + Tailwind CSS, con tipografía monoespaciada (`Courier Prime` / `JetBrains Mono`) para el editor de guion y la vista de El Gráfico.

## 3. Arquitectura del Workspace
El repositorio debe mantener una separación estricta entre lógica de dominio e interfaz:
- `crates/core`: Toda la lógica de negocio en Rust puro (**cero dependencias de Tauri o UI**):
  - `timecode`: Aritmética exacta de códigos de tiempo (`HH:MM:SS:FF`), resincronización y cálculo de *Offset* con soporte multi-framerate (`23.976`, `24`, `25`, `29.97`, `30`).
  - `parser`: Lectura/escritura del formato de texto de MR2, archivos de configuración (`settings`, `macros`, bancos `1`/`2`, `Actores.txt` en `ISO-8859-1` / CRLF) e importadores modernos (`.docx`, `.srt`, `.ttml`, `.txt`).
  - `breakdown`: Motor de división de *takes*, cómputo de líneas por personaje, validación de márgenes, detección automática de insertos/títulos/subtítulos y macros de sincronía (`(ON)`, `(OFF)`, `(G)`, `(GS)`, `(CP)`, `(DE)`, `(AD LIBS)`, `(P)`, `(TLF)`, `(FILTR)`, `(TAP)`, `(TV)`, `(RADIO)`, `/`, etc.).
  - `production`: Gestión de `Proyecto`, `Estadillo` (takes totales y pendientes por personaje/actor), `El Gráfico` (matriz personaje x take), `Agenda` / Convocatorias de sala y `DubCard`.
  - `exporter`: Generación de guiones de atril (PDF), El Gráfico, hojas de convocatoria y DubCard (PDF/CSV/XLSX).
- `src-tauri`: Comandos IPC de Tauri que exponen `crates/core` al frontend.
- `ui`: Interfaz gráfica moderna (modo oscuro/claro, atajos de teclado configurables, sincronización bidireccional con reproductor de vídeo y onda de audio).

## 4. Reglas de Desarrollo para OpenCode
1. **Verificación continua:** Tras cualquier modificación en Rust, ejecuta siempre `cargo check --workspace` y `cargo test --workspace` antes de dar la tarea por terminada.
2. **Seguridad en Rust:** Prohibido usar `.unwrap()` o `.expect()` en código de producción dentro de `crates/core` y `src-tauri`. Usa `thiserror` para errores de dominio y `anyhow` en la capa de aplicación.
3. **Fidelidad funcional:** Antes de implementar un módulo, consulta `_referencia_original/manual_mr2_texto.txt` y `SPEC.md`. Ningún rediseño visual puede eliminar campos, marcas de doblaje o reglas de cómputo presentes en el MR2 original.
4. **Tests unitarios obligatorios:** Todo cálculo de *timecodes*, *offset*, división de *takes* y conteo de líneas por personaje debe estar cubierto por tests unitarios verificables.

## 5. Identidad Visual y Assets de PAU·TA
- El nombre comercial de la aplicación es **PAU·TA** (identificador de paquete: `com.pauta.studio`).
- Los iconos nativos ya están preparados en `PAUTA Studio Assets/`:
  - macOS: `PAUOTA_AppIcon.icns`
  - Windows: `PAUOTA_AppIcon.ico`
  - PNGs escalados (`icon_16x16.png` a `icon_1024x1024.png`), `PAUOTA_logo.svg` y `PAUOTA_splash.png`.
- Copiar estos archivos directamente a `src-tauri/icons/` y `ui/public/` al inicializar Tauri v2, configurando `tauri.conf.json` para que use `PAUOTA_AppIcon.icns` y `PAUOTA_AppIcon.ico` en los instaladores finales.

## 6. Protocolo Obligatorio de Cierre y Generación de Instaladores
- **Pregunta final obligatoria:** Cada vez que completes una modificación de código, corrección o nueva funcionalidad en PAU·TA y verifiques que `cargo check --workspace` y `npm run build` pasan sin errores, **NO des la tarea por cerrada sin preguntar explícitamente al usuario**:
  > *"¿Quieres que genere ahora los instaladores (`.dmg` para macOS y/o `.msi`/`.exe` para Windows)?"*
- **Ejecución según respuesta:**
  - Si responde **solo macOS**: ejecuta `./scripts/build_release.sh`.
  - Si responde **macOS y Windows** (o **ambos**): ejecuta `./scripts/build_release.sh --with-windows` (asegurándose primero de que `.github/workflows/release.yml` existe y el repositorio remoto de GitHub está configurado).
  - Si responde **no**: finaliza la tarea sin compilar paquetes.
