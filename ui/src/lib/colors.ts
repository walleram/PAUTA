/**
 * Paleta de convocatorias de PAU·TA Studio.
 *
 * Las ocho primeras posiciones son los colores clásicos de MR2 y se mantienen
 * estables para no romper proyectos existentes. A partir de ahí se añaden 24
 * tonos de alto contraste hasta completar 32 colores.
 */

export interface PaletteColor {
  id: string;
  name: string;
  hex: string;
  borderHex: string;
  textHex: "#111111" | "#FFFFFF";
  classic: boolean;
}

export const NO_COLOR = {
  id: "none",
  name: "Sin color / Borrar convocatoria",
  hex: "",
  borderHex: "#3b4655",
  textHex: "#FFFFFF" as const,
  classic: false,
};

type RawColor = readonly [id: string, name: string, hex: string, classic?: boolean];

const RAW_COLORS: RawColor[] = [
  // 8 colores clásicos MR2
  ["verde", "Verde", "#00b050", true],
  ["amarillo", "Amarillo", "#ffff00", true],
  ["azul", "Azul", "#0000ff", true],
  ["rojo", "Rojo", "#ff0000", true],
  ["naranja", "Naranja", "#ff8000", true],
  ["morado", "Morado", "#7030a0", true],
  ["cian", "Cian", "#00b0f0", true],
  ["rosa", "Rosa", "#ff99cc", true],
  // 8 tonos adicionales de alto contraste
  ["lima", "Lima", "#99cc00"],
  ["turquesa", "Turquesa", "#00cccc"],
  ["coral", "Coral", "#ff6b6b"],
  ["indigo", "Índigo", "#4b0082"],
  ["ambar", "Ámbar", "#ffbf00"],
  ["magenta", "Magenta", "#e6007e"],
  ["oliva", "Oliva", "#808000"],
  ["pizarra", "Gris Pizarra", "#64748b"],
  // 16 matices adicionales hasta completar 32
  ["verde-claro", "Verde claro", "#9be15d"],
  ["verde-oscuro", "Verde oscuro", "#006b3c"],
  ["azul-claro", "Azul claro", "#60a5fa"],
  ["azul-marino", "Azul marino", "#1e3a8a"],
  ["rojo-ladrillo", "Rojo ladrillo", "#b91c1c"],
  ["granate", "Granate", "#7f1d1d"],
  ["naranja-tostado", "Naranja tostado", "#c2410c"],
  ["melocoton", "Melocotón", "#fdba74"],
  ["violeta", "Violeta", "#8b5cf6"],
  ["lavanda", "Lavanda", "#c4b5fd"],
  ["cian-claro", "Cian claro", "#67e8f9"],
  ["petroleo", "Azul petróleo", "#0f766e"],
  ["rosa-fuerte", "Rosa fuerte", "#db2777"],
  ["beige", "Beige", "#d6c7a1"],
  ["marron", "Marrón", "#7c4a2d"],
  ["acero", "Gris acero", "#94a3b8"],
];

function parseHex(hex: string): [number, number, number] | null {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return null;
  return [
    Number.parseInt(hex.slice(1, 3), 16),
    Number.parseInt(hex.slice(3, 5), 16),
    Number.parseInt(hex.slice(5, 7), 16),
  ];
}

function toHex(value: number): string {
  return Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, "0");
}

function relativeLuminance(hex: string): number {
  const rgb = parseHex(hex);
  if (!rgb) return 0;
  const [r, g, b] = rgb.map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
}

/** Texto blanco o negro según el contraste WCAG del fondo. */
export function contrastText(hex: string): "#111111" | "#FFFFFF" {
  return relativeLuminance(hex) > 0.45 ? "#111111" : "#FFFFFF";
}

/** Borde ligeramente más oscuro que el relleno. */
export function borderFor(hex: string): string {
  const rgb = parseHex(hex);
  if (!rgb) return "#3b4655";
  const factor = relativeLuminance(hex) > 0.55 ? 0.72 : 0.62;
  const [r, g, b] = rgb.map((channel) => channel * factor);
  return `#${toHex(r ?? 0)}${toHex(g ?? 0)}${toHex(b ?? 0)}`;
}

/** Recorte de `#RRGGBB`; devuelve cadena vacía si no es válido. */
export function normalizeHexColor(value: string | undefined): string {
  if (!value) return "";
  const raw = value.trim();
  if (/^#[0-9a-f]{6}$/i.test(raw)) return raw.toLowerCase();
  if (/^[0-9a-f]{6}$/i.test(raw)) return `#${raw.toLowerCase()}`;
  const variable = /^var\(--pt-character-(\d+)\)$/.exec(raw);
  if (variable) {
    const index = Number(variable[1]);
    const fallback = CONVOCATION_COLORS[(index - 1) % CONVOCATION_COLORS.length];
    return fallback?.hex ?? "";
  }
  return "";
}

export const CONVOCATION_COLORS: PaletteColor[] = RAW_COLORS.map(
  ([id, name, hex, classic]) => ({
    id,
    name,
    hex,
    borderHex: borderFor(hex),
    textHex: contrastText(hex),
    classic: Boolean(classic),
  }),
);

const BY_HEX = new Map(CONVOCATION_COLORS.map((color) => [color.hex.toLowerCase(), color]));

/** Metadatos de un color, incluido uno personalizado no presente en la paleta. */
export function colorMeta(hex: string | undefined): PaletteColor | null {
  const normalized = normalizeHexColor(hex);
  if (!normalized) return null;
  const known = BY_HEX.get(normalized);
  if (known) return known;
  return {
    id: "custom",
    name: "Color personalizado",
    hex: normalized,
    borderHex: borderFor(normalized),
    textHex: contrastText(normalized),
    classic: false,
  };
}

export const DEFAULT_CHARACTER_COLORS = CONVOCATION_COLORS.slice(0, 8).map((color) => color.hex);

export const NO_COLOR_LABEL = NO_COLOR.name;
