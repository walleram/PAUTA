#!/usr/bin/env bash
# Prepara src-tauri/resources/vlc/ con un libVLC autocontenido para macOS.
# Uso local:
#   bash scripts/bundle_vlc_macos.sh
#   VLC_ROOT="/ruta/a/VLC.app/Contents/MacOS" bash scripts/bundle_vlc_macos.sh
set -euo pipefail
export COPYFILE_DISABLE=1

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VLC_ROOT="${VLC_ROOT:-/Applications/VLC.app/Contents/MacOS}"
DEST="${ROOT_DIR}/src-tauri/resources/vlc"

if [[ ! -d "${VLC_ROOT}/lib" || ! -d "${VLC_ROOT}/plugins" ]]; then
  echo "ERROR: no se encontró VLC en ${VLC_ROOT}" >&2
  echo "Instala VLC o define VLC_ROOT=/Applications/VLC.app/Contents/MacOS" >&2
  exit 1
fi

echo "→ Preparando libVLC desde ${VLC_ROOT}"
rm -rf "${DEST}"
mkdir -p "${DEST}/lib"

VLC_LIB="$(find "${VLC_ROOT}/lib" -maxdepth 1 -name 'libvlc.*.dylib' | head -n 1)"
VLC_CORE="$(find "${VLC_ROOT}/lib" -maxdepth 1 -name 'libvlccore.*.dylib' | head -n 1)"
if [[ -z "${VLC_LIB}" || -z "${VLC_CORE}" ]]; then
  VLC_LIB="${VLC_ROOT}/lib/libvlc.dylib"
  VLC_CORE="${VLC_ROOT}/lib/libvlccore.dylib"
fi

cp -L "${VLC_LIB}" "${DEST}/lib/libvlc.dylib"
cp -L "${VLC_CORE}" "${DEST}/lib/libvlccore.dylib"
cp -R "${VLC_ROOT}/plugins" "${DEST}/plugins"
find "${DEST}" -name "._*" -delete

# libvlc debe resolver libvlccore junto a ella, no desde @rpath.
install_name_tool -id "@loader_path/libvlc.dylib" "${DEST}/lib/libvlc.dylib"
install_name_tool -id "@loader_path/libvlccore.dylib" "${DEST}/lib/libvlccore.dylib"
install_name_tool -change "@rpath/libvlccore.dylib" "@loader_path/libvlccore.dylib" "${DEST}/lib/libvlc.dylib"

# Los plugins viven en vlc/plugins y deben resolver vlc/lib/libvlccore.dylib.
count=0
while IFS= read -r -d '' plugin; do
  install_name_tool -change "@rpath/libvlccore.dylib" "@loader_path/../lib/libvlccore.dylib" "${plugin}" 2>/dev/null || true
  install_name_tool -change "@rpath/libvlc.dylib" "@loader_path/../lib/libvlc.dylib" "${plugin}" 2>/dev/null || true
  codesign --force --sign - "${plugin}" >/dev/null 2>&1 || true
  count=$((count + 1))
done < <(find "${DEST}/plugins" -type f -name '*.dylib' -print0)

codesign --force --sign - "${DEST}/lib/libvlc.dylib" >/dev/null 2>&1 || true
codesign --force --sign - "${DEST}/lib/libvlccore.dylib" >/dev/null 2>&1 || true

echo "✓ libVLC preparado en ${DEST}"
echo "  plugins: ${count}"
echo "  libvlc:  $(du -h "${DEST}/lib/libvlc.dylib" | cut -f1)"
echo "  core:    $(du -h "${DEST}/lib/libvlccore.dylib" | cut -f1)"
echo "  bundle:  $(du -sh "${DEST}" | cut -f1)"
