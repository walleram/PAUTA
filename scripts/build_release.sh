#!/usr/bin/env bash
# Genera el instalador de macOS y, opcionalmente, dispara el release de Windows.
#
# Uso:
#   ./scripts/build_release.sh                  # macOS (.dmg)
#   ./scripts/build_release.sh --with-windows   # macOS + tag para GitHub Actions
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "${ROOT_DIR}"

WITH_WINDOWS="${1:-}"
if [[ "${WITH_WINDOWS}" == "--with-windows" ]]; then
  if [[ ! -f .github/workflows/release.yml ]]; then
    echo "ERROR: falta .github/workflows/release.yml." >&2
    exit 1
  fi
  if ! git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    echo "ERROR: --with-windows necesita un repositorio git con remoto 'origin'." >&2
    echo "Inicializa el repo y configura GitHub antes de usar este modo." >&2
    exit 1
  fi
  if ! git remote get-url origin >/dev/null 2>&1; then
    echo "ERROR: el repositorio no tiene remoto 'origin'." >&2
    exit 1
  fi
fi

# En exFAT, macOS puede crear AppleDouble que Tauri intenta leer como JSON.
find src-tauri/capabilities src-tauri/src crates -name '._*' -delete 2>/dev/null || true

echo "=== 1. Verificando proyecto Rust y Frontend ==="
cargo test --workspace
npm --prefix ui run build

echo "=== 2. Preparando librerías libVLC para macOS ==="
VLC_ROOT="${VLC_ROOT:-/Applications/VLC.app/Contents/MacOS}"
if [[ ! -d "${VLC_ROOT}/lib" || ! -d "${VLC_ROOT}/plugins" ]]; then
  echo "ERROR: no se encontró VLC en ${VLC_ROOT}." >&2
  echo "Instala VLC 3.x o define VLC_ROOT=/ruta/a/VLC.app/Contents/MacOS." >&2
  exit 1
fi
VLC_ROOT="${VLC_ROOT}" bash scripts/bundle_vlc_macos.sh

echo "=== 3. Compilando instalador .dmg para macOS ==="
cargo tauri build --bundles dmg

DMG_PATH="$(find target/release/bundle/dmg src-tauri/target/release/bundle/dmg \
  -name '*.dmg' 2>/dev/null | head -n 1 || true)"
if [[ -n "${DMG_PATH}" ]]; then
  echo "✅ Instalador macOS generado en: ${DMG_PATH}"
else
  echo "⚠️  No se encontró el .dmg; revisa la salida de cargo tauri build." >&2
fi

if [[ "${WITH_WINDOWS}" == "--with-windows" ]]; then
  echo "=== 4. Disparando compilación en GitHub Actions para Windows ==="
  VERSION="$(node -p "require('./ui/package.json').version")"
  TAG="v${VERSION}-$(date +%Y%m%d%H%M)"
  BRANCH="$(git rev-parse --abbrev-ref HEAD)"

  echo "→ Tag: ${TAG} (rama ${BRANCH})"
  git add -A
  git commit -m "build: release ${TAG}" || true
  git tag "${TAG}"
  git push origin "${BRANCH}"
  git push origin "refs/tags/${TAG}"

  echo "✅ Tag ${TAG} enviado."
  echo "   GitHub Actions compilará .msi y .exe con tauri-action."
  echo "   Revisa Actions/Releases en unos ~10 minutos."
fi
