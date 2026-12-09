#!/usr/bin/env bash
# Verificación local de PAU◉TA (Rust + UI).
set -euo pipefail

cd "$(dirname "$0")/.."

# En exFAT, macOS puede crear AppleDouble que Tauri intenta leer como JSON.
find src-tauri/capabilities src-tauri/src crates -name '._*' -delete 2>/dev/null || true

cargo check --workspace
cargo test --workspace

if [ -d ui/node_modules ]; then
  npm --prefix ui run typecheck
else
  echo "UI: node_modules no encontrado; ejecuta 'npm --prefix ui install'."
fi
