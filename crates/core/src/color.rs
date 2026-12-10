//! Modelo único de color de El Gráfico.
//!
//! PAU·TA representa todos los colores del gráfico como cadenas hexadecimales
//! normalizadas `#RRGGBB`. No hay enums ni índices de color en el dominio: los
//! índices numéricos de MR2 solo se traducen en la frontera del importador /
//! exportador clásico mediante [`mr2_color_index_to_hex`] y
//! [`hex_to_mr2_color_index`].

use std::collections::BTreeMap;

/// Color curado del catálogo de estudio.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ChartColor {
    /// Identificador estable para la interfaz.
    pub id: &'static str,
    /// Nombre legible.
    pub name: &'static str,
    /// Hex normalizado `#rrggbb`.
    pub hex: &'static str,
    /// `true` para los ocho colores clásicos de MR2.
    pub classic: bool,
}

/// Catálogo único de 16 colores de estudio.
pub const CHART_COLORS: [ChartColor; 16] = [
    ChartColor { id: "verde", name: "Verde", hex: "#00b050", classic: true },
    ChartColor { id: "amarillo", name: "Amarillo", hex: "#ffff00", classic: true },
    ChartColor { id: "azul", name: "Azul", hex: "#0000ff", classic: true },
    ChartColor { id: "rojo", name: "Rojo", hex: "#ff0000", classic: true },
    ChartColor { id: "naranja", name: "Naranja", hex: "#ff8000", classic: true },
    ChartColor { id: "morado", name: "Morado", hex: "#7030a0", classic: true },
    ChartColor { id: "cian", name: "Cian", hex: "#00b0f0", classic: true },
    ChartColor { id: "rosa", name: "Rosa", hex: "#ff99cc", classic: true },
    ChartColor { id: "lima", name: "Lima", hex: "#99cc00", classic: false },
    ChartColor { id: "turquesa", name: "Turquesa", hex: "#00cccc", classic: false },
    ChartColor { id: "coral", name: "Coral", hex: "#ff6b6b", classic: false },
    ChartColor { id: "indigo", name: "Índigo", hex: "#4b0082", classic: false },
    ChartColor { id: "ambar", name: "Ámbar", hex: "#ffbf00", classic: false },
    ChartColor { id: "magenta", name: "Magenta", hex: "#e6007e", classic: false },
    ChartColor { id: "oliva", name: "Oliva", hex: "#808000", classic: false },
    ChartColor { id: "pizarra", name: "Pizarra", hex: "#64748b", classic: false },
];

/// Texto oscuro usado por [`contrast_text_color`] sobre fondos claros.
pub const CONTRAST_DARK: &str = "#111827";
/// Texto claro usado por [`contrast_text_color`] sobre fondos oscuros.
pub const CONTRAST_LIGHT: &str = "#FFFFFF";

/// Normaliza un color a `#rrggbb` en minúsculas.
///
/// Acepta `#RRGGBB`, `RRGGBB` y la forma corta `#RGB`. Devuelve `None` si no
/// es un hexadecimal válido.
pub fn normalize_hex_color(value: &str) -> Option<String> {
    let trimmed = value.trim();
    let raw = trimmed.strip_prefix('#').unwrap_or(trimmed);
    match raw.len() {
        3 if raw.chars().all(|character| character.is_ascii_hexdigit()) => {
            let mut expanded = String::with_capacity(7);
            expanded.push('#');
            for character in raw.chars() {
                expanded.push(character);
                expanded.push(character);
            }
            Some(expanded.to_ascii_lowercase())
        }
        6 if raw.chars().all(|character| character.is_ascii_hexdigit()) => {
            Some(format!("#{}", raw.to_ascii_lowercase()))
        }
        _ => None,
    }
}

/// Convierte `#RRGGBB` a sus canales RGB.
pub fn hex_to_rgb(value: &str) -> Option<(u8, u8, u8)> {
    let normalized = normalize_hex_color(value)?;
    let red = u8::from_str_radix(&normalized[1..3], 16).ok()?;
    let green = u8::from_str_radix(&normalized[3..5], 16).ok()?;
    let blue = u8::from_str_radix(&normalized[5..7], 16).ok()?;
    Some((red, green, blue))
}

/// Convierte `#RRGGBB` al entero `0xRRGGBB` que espera el exportador XLSX.
pub fn hex_to_rgb_u32(value: &str) -> Option<u32> {
    let (red, green, blue) = hex_to_rgb(value)?;
    Some((u32::from(red) << 16) | (u32::from(green) << 8) | u32::from(blue))
}

/// Luminancia relativa WCAG de un color.
pub fn relative_luminance(value: &str) -> Option<f64> {
    let (red, green, blue) = hex_to_rgb(value)?;
    let channel = |value: u8| {
        let normalized = f64::from(value) / 255.0;
        if normalized <= 0.040_45 {
            normalized / 12.92
        } else {
            ((normalized + 0.055) / 1.055).powf(2.4)
        }
    };
    0.2126_f64
        .mul_add(channel(red), 0.7152_f64.mul_add(channel(green), 0.0722 * channel(blue)))
        .into()
}

/// Devuelve `#FFFFFF` o `#111827` según qué texto ofrece mayor contraste.
///
/// Es la única función que debe usarse para pintar las `X` y los nombres de
/// personaje sobre un fondo de color, tanto en pantalla como en Excel.
pub fn contrast_text_color(value: &str) -> &'static str {
    let Some(luminance) = relative_luminance(value) else {
        return CONTRAST_LIGHT;
    };
    let dark = relative_luminance(CONTRAST_DARK).unwrap_or(0.01);
    let light = 1.0;
    let light_ratio = (light + 0.05) / (luminance + 0.05);
    let dark_ratio = (luminance.max(dark) + 0.05) / (luminance.min(dark) + 0.05);
    if dark_ratio >= light_ratio {
        CONTRAST_DARK
    } else {
        CONTRAST_LIGHT
    }
}

/// Color del catálogo para una posición estable (asignación por defecto).
pub fn chart_color_at(index: usize) -> &'static str {
    CHART_COLORS
        .get(index % CHART_COLORS.len())
        .map(|color| color.hex)
        .unwrap_or("#64748b")
}

/// Nombre legible de un color del catálogo.
pub fn chart_color_name(value: &str) -> Option<&'static str> {
    let normalized = normalize_hex_color(value)?;
    CHART_COLORS
        .iter()
        .find(|color| color.hex == normalized)
        .map(|color| color.name)
}

/// Etiqueta opcional definida por el usuario para un color.
pub fn color_label<'a>(
    value: &str,
    labels: &'a BTreeMap<String, String>,
) -> Option<&'a str> {
    let normalized = normalize_hex_color(value)?;
    labels
        .get(&normalized)
        .or_else(|| labels.get(&normalized.to_ascii_uppercase()))
        .map(String::as_str)
        .filter(|label| !label.trim().is_empty())
}

/// Traductor de índices clásicos de MR2 (1-16) a `#rrggbb`.
///
/// Solo debe usarse en el importador/exportador clásico de MR2.
pub fn mr2_color_index_to_hex(index: u8) -> Option<&'static str> {
    if index == 0 {
        return None;
    }
    CHART_COLORS
        .get(usize::from(index) - 1)
        .map(|color| color.hex)
}

/// Traductor inverso de `#rrggbb` al índice clásico de MR2 (1-16).
///
/// Solo debe usarse en el importador/exportador clásico de MR2.
pub fn hex_to_mr2_color_index(value: &str) -> Option<u8> {
    let normalized = normalize_hex_color(value)?;
    CHART_COLORS
        .iter()
        .position(|color| color.hex == normalized)
        .and_then(|position| u8::try_from(position + 1).ok())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_hex_colors() {
        assert_eq!(normalize_hex_color("#AABBCC").as_deref(), Some("#aabbcc"));
        assert_eq!(normalize_hex_color("aabbcc").as_deref(), Some("#aabbcc"));
        assert_eq!(normalize_hex_color("#abc").as_deref(), Some("#aabbcc"));
        assert_eq!(normalize_hex_color("  #00B050 ").as_deref(), Some("#00b050"));
        assert_eq!(normalize_hex_color("#12345"), None);
        assert_eq!(normalize_hex_color("no-color"), None);
    }

    #[test]
    fn catalog_has_sixteen_unique_colors() {
        assert_eq!(CHART_COLORS.len(), 16);
        let mut hexes = std::collections::BTreeSet::new();
        for color in CHART_COLORS {
            assert!(hexes.insert(color.hex), "color duplicado: {}", color.hex);
            assert_eq!(normalize_hex_color(color.hex).as_deref(), Some(color.hex));
        }
    }

    #[test]
    fn contrast_text_is_readable() {
        assert_eq!(contrast_text_color("#ffffff"), CONTRAST_DARK);
        assert_eq!(contrast_text_color("#ffff00"), CONTRAST_DARK);
        assert_eq!(contrast_text_color("#000000"), CONTRAST_LIGHT);
        assert_eq!(contrast_text_color("#0000ff"), CONTRAST_LIGHT);
        assert_eq!(contrast_text_color("#00b050"), CONTRAST_DARK);
        assert_eq!(contrast_text_color("no-color"), CONTRAST_LIGHT);
    }

    #[test]
    fn legacy_mr2_indices_round_trip() {
        assert_eq!(mr2_color_index_to_hex(1), Some("#00b050"));
        assert_eq!(mr2_color_index_to_hex(8), Some("#ff99cc"));
        assert_eq!(mr2_color_index_to_hex(16), Some("#64748b"));
        assert_eq!(mr2_color_index_to_hex(0), None);
        assert_eq!(mr2_color_index_to_hex(17), None);
        assert_eq!(hex_to_mr2_color_index("#00B050"), Some(1));
        assert_eq!(hex_to_mr2_color_index("#64748b"), Some(16));
        assert_eq!(hex_to_mr2_color_index("#123456"), None);
    }

    #[test]
    fn default_palette_is_stable() {
        assert_eq!(chart_color_at(0), "#00b050");
        assert_eq!(chart_color_at(15), "#64748b");
        assert_eq!(chart_color_at(16), "#00b050");
        assert_eq!(chart_color_name("#00B050"), Some("Verde"));
    }
}
