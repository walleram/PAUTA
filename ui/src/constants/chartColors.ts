/**
 * Catálogo único de colores de El Gráfico.
 *
 * Todos los colores del proyecto se guardan como `#rrggbb`. Este módulo es la
 * única fuente de verdad para la paleta, la normalización y el contraste del
 * texto (las `X` y los nombres de personaje siempre deben leerse bien).
 */

export interface PaletteColor {
  id: string;
  name: string;
  hex: string;
  borderHex: string;
  textHex: "#FFFFFF" | "#111827";
  classic: boolean;
}

export const NO_COLOR = {
  id: "none",
  name: "Sin color",
  hex: "",
  borderHex: "#64748b",
  textHex: "#FFFFFF" as const,
  classic: false,
};

type RawColor = readonly [id: string, name: string, hex: string, classic?: boolean];

const RAW_COLORS: RawColor[] = [
  ["verde", "Verde", "#00b050", true],
  ["amarillo", "Amarillo", "#ffff00", true],
  ["azul", "Azul", "#0000ff", true],
  ["rojo", "Rojo", "#ff0000", true],
  ["naranja", "Naranja", "#ff8000", true],
  ["morado", "Morado", "#7030a0", true],
  ["cian", "Cian", "#00b0f0", true],
  ["rosa", "Rosa", "#ff99cc", true],
  ["lima", "Lima", "#99cc00"],
  ["turquesa", "Turquesa", "#00cccc"],
  ["coral", "Coral", "#ff6b6b"],
  ["indigo", "Índigo", "#4b0082"],
  ["ambar", "Ámbar", "#ffbf00"],
  ["magenta", "Magenta", "#e6007e"],
  ["oliva", "Oliva", "#808000"],
  ["pizarra", "Pizarra", "#64748b"],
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

/** Normaliza `#RGB`, `RRGGBB` o `#RRGGBB` a `#rrggbb`. */
export function normalizeHexColor(value: string | null | undefined): string | null {
  if (!value) return null;
  const raw = value.trim().replace(/^#/, "");
  if (/^[0-9a-f]{3}$/i.test(raw)) {
    return `#${raw
      .split("")
      .map((character) => character + character)
      .join("")
      .toLowerCase()}`;
  }
  if (/^[0-9a-f]{6}$/i.test(raw)) return `#${raw.toLowerCase()}`;
  return null;
}

function relativeLuminance(hex: string): number {
  const rgb = parseHex(hex);
  if (!rgb) return 0;
  const [r, g, b] = rgb.map((channel) => {
    const normalized = channel / 255;
    return normalized <= 0.04045
      ? normalized / 12.92
      : ((normalized + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
}

/**
 * Texto blanco o azul-grafito según el contraste WCAG.
 *
 * Se elige el que ofrece mayor relación de contraste entre `#FFFFFF` y
 * `#111827`, garantizando que las `X` y los nombres se lean siempre.
 */
export function getContrastTextColor(hex: string): "#FFFFFF" | "#111827" {
  const normalized = normalizeHexColor(hex);
  if (!normalized) return "#FFFFFF";
  const luminance = relativeLuminance(normalized);
  const dark = relativeLuminance("#111827");
  const lightRatio = 1.05 / (luminance + 0.05);
  const darkRatio = (Math.max(luminance, dark) + 0.05) / (Math.min(luminance, dark) + 0.05);
  return darkRatio >= lightRatio ? "#111827" : "#FFFFFF";
}

/** Borde ligeramente más oscuro que el relleno. */
export function getBorderColor(hex: string): string {
  const normalized = normalizeHexColor(hex);
  if (!normalized) return "#64748b";
  const rgb = parseHex(normalized);
  if (!rgb) return "#64748b";
  const factor = relativeLuminance(normalized) > 0.55 ? 0.72 : 0.62;
  const [r, g, b] = rgb.map((channel) => channel * factor);
  return `#${toHex(r ?? 0)}${toHex(g ?? 0)}${toHex(b ?? 0)}`;
}

export const CHART_COLORS: PaletteColor[] = RAW_COLORS.map(
  ([id, name, hex, classic]) => ({
    id,
    name,
    hex,
    borderHex: getBorderColor(hex),
    textHex: getContrastTextColor(hex),
    classic: Boolean(classic),
  }),
);

const BY_HEX = new Map(CHART_COLORS.map((color) => [color.hex.toLowerCase(), color]));

/** Metadatos de un color del catálogo o de un color libre. */
export function chartColorMeta(hex: string | null | undefined): PaletteColor | null {
  const normalized = normalizeHexColor(hex);
  if (!normalized) return null;
  const known = BY_HEX.get(normalized);
  if (known) return known;
  return {
    id: "custom",
    name: "Color personalizado",
    hex: normalized,
    borderHex: getBorderColor(normalized),
    textHex: getContrastTextColor(normalized),
    classic: false,
  };
}

/** Primeros ocho colores clásicos (referencia de paleta, no asignación automática). */
export const DEFAULT_CHARACTER_COLORS = CHART_COLORS.slice(0, 8).map((color) => color.hex);

/** Nombre legible: etiqueta de leyenda, nombre del catálogo o el propio hex. */
export function getColorLabel(
  hex: string | null | undefined,
  labels: Record<string, string> = {},
): string {
  const normalized = normalizeHexColor(hex);
  if (!normalized) return NO_COLOR.name;
  const custom = (labels[normalized] ?? labels[normalized.toUpperCase()])?.trim();
  if (custom) return custom;
  return chartColorMeta(normalized)?.name ?? normalized;
}

/** Color efectivo de una celda: override individual o color del personaje. */
export function effectiveChartColor(
  characterColor: string | null | undefined,
  cellColor: string | null | undefined,
): string | null {
  return normalizeHexColor(cellColor) ?? normalizeHexColor(characterColor);
}

/**
 * Color de pintado de una celda.
 *
 * El color del personaje solo se aplica cuando hay intervención en ese take.
 * Un color de celda explícito siempre pinta, aunque la celda no tenga `X`.
 */
export function chartCellColor(
  characterColor: string | null | undefined,
  cellColor: string | null | undefined,
  hasIntervention: boolean,
): string | null {
  const explicit = normalizeHexColor(cellColor);
  if (explicit) return explicit;
  return hasIntervention ? normalizeHexColor(characterColor) : null;
}

export const NO_COLOR_LABEL = NO_COLOR.name;
