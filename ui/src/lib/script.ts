/**
 * Saneado del texto de guion antes de analizarlo o renderizarlo.
 *
 * - Normaliza CRLF/CR y separadores Unicode a `\n` para que el editor y el
 *   resaltado trabajen con una sola convención de líneas.
 * - Elimina NUL, VT, FF (salto de página de Word), controles C0/C1 y BOM.
 * - Conserva `\n`, `\t` y cualquier carácter visible (`<`, `>`, acentos…).
 *
 * React pinta el texto como nodos de texto, por lo que `<` y `>` se escapan
 * automáticamente y nunca se interpretan como HTML.
 */
export function sanitizeScriptText(value: string): string {
  if (!value) return value;
  return value
    .replace(/\r\n?/g, "\n")
    .replace(/[\u2028\u2029]/g, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\uFEFF]/g, "");
}
