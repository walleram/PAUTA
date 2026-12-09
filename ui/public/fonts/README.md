# Fuentes locales

La UI usa, por orden de preferencia:

- **Inter** para la interfaz.
- **Courier Prime** para el guion y el atril.
- **JetBrains Mono** para TC, El Gráfico y datos tabulares.

Para que funcionen sin conexión, coloca aquí los `.woff2` con estos nombres:

```text
Inter-Regular.woff2
Inter-Medium.woff2
Inter-SemiBold.woff2
CourierPrime-Regular.woff2
CourierPrime-Bold.woff2
JetBrainsMono-Regular.woff2
JetBrainsMono-Medium.woff2
```

Mientras no estén presentes, el navegador/WebView usa los fallbacks del sistema
(`ui-monospace`, `Menlo`, `Courier New`), por lo que la estructura y el layout
siguen funcionando. No se carga ninguna fuente desde una CDN.
