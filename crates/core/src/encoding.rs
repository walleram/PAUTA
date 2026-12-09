//! Codificación de los archivos legacy de MR2.
//!
//! MR2 guarda `settings`, los bancos `1`/`2`, `macros` y `Actores.txt` en
//! ANSI/Windows-1252 (compatible con ISO-8859-1 para el rango habitual del
//! español). El parser moderno acepta UTF-8 (con o sin BOM) al importar, pero
//! al escribir en modo legacy reproduce CP1252 byte a byte.
//!
//! La lectura se hace siempre de forma tolerante: primero se intenta UTF-8
//! estricto y, si el archivo no es UTF-8 válido, se decodifica **completo**
//! como Windows-1252 con `encoding_rs`. Nunca se corta el archivo ni se abandona
//! la lectura por un carácter acentuado o un símbolo desconocido.

use encoding_rs::WINDOWS_1252;
use thiserror::Error;

/// Codificación detectada o solicitada para un archivo de texto.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TextEncoding {
    /// UTF-8 sin BOM.
    Utf8,
    /// UTF-8 con BOM (`EF BB BF`).
    Utf8Bom,
    /// Windows-1252 / ANSI.
    Cp1252,
    /// ISO-8859-1 / Latin-1 puro.
    Iso88591,
}

/// Resultado de decodificar un archivo legacy.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DecodedText {
    /// Texto ya decodificado.
    pub text: String,
    /// Codificación detectada.
    pub encoding: TextEncoding,
    /// `true` si el archivo tenía BOM UTF-8.
    pub had_bom: bool,
}

/// Error de codificación.
#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum EncodingError {
    /// El byte o carácter no se puede representar en CP1252.
    #[error("el carácter U+{codepoint:04X} no se puede representar en CP1252")]
    Unrepresentable {
        /// Punto de código Unicode.
        codepoint: u32,
    },
    /// El archivo decía ser UTF-8 pero no lo era.
    #[error("UTF-8 inválido: {0}")]
    InvalidUtf8(String),
}

/// Tabla CP1252 para el rango 0x80..=0x9F. Los huecos sin definir se conservan
/// como caracteres de control para que un round-trip no pierda bytes.
const CP1252_HIGH: [char; 32] = [
    '\u{20AC}', '\u{0081}', '\u{201A}', '\u{0192}', '\u{201E}', '\u{2026}', '\u{2020}',
    '\u{2021}', '\u{02C6}', '\u{2030}', '\u{0160}', '\u{2039}', '\u{0152}', '\u{008D}',
    '\u{017D}', '\u{008F}', '\u{0090}', '\u{2018}', '\u{2019}', '\u{201C}', '\u{201D}',
    '\u{2022}', '\u{2013}', '\u{2014}', '\u{02DC}', '\u{2122}', '\u{0161}', '\u{203A}',
    '\u{0153}', '\u{009D}', '\u{017E}', '\u{0178}',
];

/// Decodifica bytes CP1252 a `String`.
///
/// Se delega en `encoding_rs` (tabla oficial WHATWG de Windows-1252). La
/// decodificación es total: cualquier byte, incluso los cinco indefinidos,
/// produce un carácter, de modo que un archivo completo nunca se trunca.
pub fn decode_cp1252(bytes: &[u8]) -> String {
    WINDOWS_1252
        .decode_without_bom_handling(bytes)
        .0
        .into_owned()
}

/// Codifica un `String` a bytes CP1252.
pub fn encode_cp1252(text: &str) -> Result<Vec<u8>, EncodingError> {
    let mut out = Vec::with_capacity(text.len());
    for ch in text.chars() {
        if ch as u32 <= 0x7F || (0xA0..=0xFF).contains(&(ch as u32)) {
            out.push(ch as u8);
            continue;
        }
        if let Some(pos) = CP1252_HIGH.iter().position(|candidate| *candidate == ch) {
            out.push(0x80 + pos as u8);
            continue;
        }
        return Err(EncodingError::Unrepresentable {
            codepoint: ch as u32,
        });
    }
    Ok(out)
}

/// Decodifica bytes ISO-8859-1 (Latin-1) a `String`.
///
/// ISO-8859-1 mapea cada byte a U+0000..U+00FF; a diferencia de CP1252 no
/// interpreta el rango 0x80..0x9F como comillas, euro o trademark.
pub fn decode_iso_8859_1(bytes: &[u8]) -> String {
    bytes.iter().map(|&byte| char::from(byte)).collect()
}

/// Codifica un `String` a ISO-8859-1 puro.
pub fn encode_iso_8859_1(text: &str) -> Result<Vec<u8>, EncodingError> {
    let mut out = Vec::with_capacity(text.len());
    for ch in text.chars() {
        let codepoint = ch as u32;
        if codepoint <= 0xFF {
            out.push(codepoint as u8);
        } else {
            return Err(EncodingError::Unrepresentable { codepoint });
        }
    }
    Ok(out)
}

/// Decodifica un archivo legacy detectando BOM y UTF-8.
///
/// Estrategia:
/// 1. Si empieza por `EF BB BF`, se interpreta como UTF-8 con BOM. Si el resto
///    no fuese UTF-8 válido, se decodifica completo como CP1252.
/// 2. Si es UTF-8 válido, se usa UTF-8.
/// 3. En caso contrario, se usa CP1252 mediante `encoding_rs` (que nunca falla
///    al decodificar y cubre también los archivos guardados como ISO-8859-1
///    para el rango español).
///
/// El texto devuelto contiene **todas** las líneas del archivo: la función no
/// aplica límites de longitud ni se detiene ante caracteres no reconocidos.
pub fn decode_legacy(bytes: &[u8]) -> Result<DecodedText, EncodingError> {
    if let Some(rest) = bytes.strip_prefix(&[0xEF, 0xBB, 0xBF]) {
        let (text, had_errors) = encoding_rs::UTF_8.decode_without_bom_handling(rest);
        if !had_errors {
            return Ok(DecodedText {
                text: text.into_owned(),
                encoding: TextEncoding::Utf8Bom,
                had_bom: true,
            });
        }
        return Ok(DecodedText {
            text: decode_cp1252(rest),
            encoding: TextEncoding::Cp1252,
            had_bom: true,
        });
    }
    match std::str::from_utf8(bytes) {
        Ok(text) => Ok(DecodedText {
            text: text.to_owned(),
            encoding: TextEncoding::Utf8,
            had_bom: false,
        }),
        Err(_) => Ok(DecodedText {
            text: decode_cp1252(bytes),
            encoding: TextEncoding::Cp1252,
            had_bom: false,
        }),
    }
}

/// Codifica según la codificación solicitada.
pub fn encode_with(text: &str, encoding: TextEncoding) -> Result<Vec<u8>, EncodingError> {
    match encoding {
        TextEncoding::Cp1252 => encode_cp1252(text),
        TextEncoding::Iso88591 => encode_iso_8859_1(text),
        TextEncoding::Utf8 => Ok(text.as_bytes().to_vec()),
        TextEncoding::Utf8Bom => {
            let mut out = vec![0xEF, 0xBB, 0xBF];
            out.extend_from_slice(text.as_bytes());
            Ok(out)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cp1252_preserves_spanish_accents() {
        let original = "Jorge García\r\nLucía Andro\r\n";
        let bytes = encode_cp1252(original).expect("texto representable");
        assert_eq!(bytes.len(), original.chars().count());
        assert_eq!(decode_cp1252(&bytes), original);
    }

    #[test]
    fn cp1252_special_euro_and_quotes() {
        let text = "€ “comillas” – — ™";
        let bytes = encode_cp1252(text).expect("texto representable");
        assert_eq!(decode_cp1252(&bytes), text);
    }

    #[test]
    fn cp1252_rejects_unrepresentable() {
        let err = encode_cp1252("emoji 😀").expect_err("no representable");
        assert!(matches!(err, EncodingError::Unrepresentable { .. }));
    }

    #[test]
    fn decode_legacy_detects_bom_and_utf8() {
        let plain = decode_legacy(b"Juan P\xc3\xa9rez").expect("utf8");
        assert_eq!(plain.encoding, TextEncoding::Utf8);
        assert_eq!(plain.text, "Juan Pérez");

        let bom = decode_legacy(b"\xEF\xBB\xBFJuan").expect("bom");
        assert_eq!(bom.encoding, TextEncoding::Utf8Bom);
        assert_eq!(bom.text, "Juan");

        let ansi = decode_legacy(b"Jorge Garc\xeda").expect("cp1252");
        assert_eq!(ansi.encoding, TextEncoding::Cp1252);
        assert_eq!(ansi.text, "Jorge García");
    }

    #[test]
    fn decode_legacy_falls_back_to_cp1252_for_all_special_characters() {
        let original = "Dirección: «acción» — 1 € · ¿ñandú?\r\n";
        let bytes = encode_cp1252(original).expect("cp1252");
        let decoded = decode_legacy(&bytes).expect("fallback");
        assert_eq!(decoded.encoding, TextEncoding::Cp1252);
        assert_eq!(decoded.text, original);
    }

    #[test]
    fn decode_legacy_bom_with_invalid_utf8_keeps_every_line() {
        let mut bytes = vec![0xEF, 0xBB, 0xBF];
        bytes.extend_from_slice(b"L\xednea 1\r\nL\xednea 2\r\n");
        let decoded = decode_legacy(&bytes).expect("bom cp1252");
        assert_eq!(decoded.encoding, TextEncoding::Cp1252);
        assert!(decoded.had_bom);
        assert_eq!(decoded.text, "Línea 1\r\nLínea 2\r\n");
    }

    #[test]
    fn decode_legacy_never_truncates_long_scripts() {
        let block = "TAKE #7\r\n01:02:03\r\n*JORGE*\tHola, ¿qué tal?\r\n*LUCÍA*\tTodo bien.\r\n\r\n";
        let original = block.repeat(1_500);
        let bytes = encode_cp1252(&original).expect("cp1252");
        let decoded = decode_legacy(&bytes).expect("legacy");
        assert_eq!(decoded.encoding, TextEncoding::Cp1252);
        assert_eq!(decoded.text, original);
        assert_eq!(decoded.text.matches("TAKE #7").count(), 1_500);
    }

    #[test]
    fn iso_8859_1_round_trips_spanish_actors() {
        let original = "Jorge García\r\nLucía Andro\r\n";
        let bytes = encode_iso_8859_1(original).expect("latin-1");
        assert_eq!(decode_iso_8859_1(&bytes), original);
        assert_eq!(bytes[10], 0xED);
    }

    #[test]
    fn iso_8859_1_rejects_euro() {
        assert!(matches!(
            encode_iso_8859_1("€"),
            Err(EncodingError::Unrepresentable { .. })
        ));
    }
}
