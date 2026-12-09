# Empaquetado de PAU◉TA

Artefactos de distribución (SPEC.md §13.4-§13.5):

- `macos/`: fondo de DMG, `entitlements.plist` y recursos de firma/notarización.
- `windows/`: banners e iconos del instalador MSI/NSIS.

Los iconos canónicos se copian desde `PAUTA Studio Assets/` a
`src-tauri/icons/` y `ui/public/`. Las builds se generan con:

```bash
cargo tauri build --target universal-apple-darwin --bundles app,dmg
cargo tauri build --target x86_64-pc-windows-msvc --bundles msi,nsis
```
