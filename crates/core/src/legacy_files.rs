//! Archivos legacy de macros y actores de MR2.
//!
//! Cubre:
//!
//! - Bancos de ajuste `1` y `2`: 22 textos + 22 flags (44 valores), agrupados
//!   como `11 textos → 11 flags → 11 textos → 11 flags`.
//! - `macros`: 4 pares texto/flag para `Ctrl+F1`..`Ctrl+F4`.
//! - `Actores.txt`: una línea por actor, CP1252, CRLF, sin cabecera.
//!
//! El flag `1` significa “insertar el texto y añadir TAB”; `0` significa
//! insertar solo el texto. Los espacios de los textos son significativos.

use thiserror::Error;

use crate::encoding::{decode_iso_8859_1, decode_legacy, encode_cp1252, encode_iso_8859_1, EncodingError};
use crate::tokenizer::{tokenize, RawValue, TokenizeError};

/// Número de valores de un banco `1`/`2`.
pub const BANK_VALUE_COUNT: usize = 44;
/// Número de entradas lógicas de un banco (texto + flag).
pub const BANK_ENTRY_COUNT: usize = 22;
/// Número de valores de `macros`.
pub const MACROS_VALUE_COUNT: usize = 8;
/// Número de macros `Ctrl+F1`..`Ctrl+F4`.
pub const MACROS_ENTRY_COUNT: usize = 4;

/// Error al leer/escribir archivos legacy distintos de `settings`.
#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum LegacyFileError {
    /// El archivo no tiene el número canónico de valores.
    #[error("se esperaban {expected} valores en {file}, encontrados {found}")]
    InvalidCount {
        /// Nombre lógico del archivo.
        file: &'static str,
        /// Valores esperados.
        expected: usize,
        /// Valores encontrados.
        found: usize,
    },
    /// Error de tokenización.
    #[error("token inválido: {0}")]
    Tokenize(#[from] TokenizeError),
    /// Error de codificación.
    #[error("codificación inválida: {0}")]
    Encoding(#[from] EncodingError),
}

/// Entrada lógica de un banco o de `macros`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MacroEntry {
    /// Slot 1-based.
    pub slot: usize,
    /// Texto exacto, con sus espacios.
    pub text: String,
    /// `true` si hay que añadir TAB después.
    pub append_tab: bool,
}

impl MacroEntry {
    /// Texto que debe insertarse, incluyendo el TAB si procede.
    pub fn insertion(&self) -> String {
        if self.append_tab {
            format!("{}\t", self.text)
        } else {
            self.text.clone()
        }
    }
}

/// Banco de ajuste `1` o `2`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MacroBank {
    values: Vec<RawValue>,
    newline: String,
    trailing_newline: bool,
}

impl MacroBank {
    /// Interpreta el contenido de un banco.
    pub fn parse(input: &str) -> Result<Self, LegacyFileError> {
        let tokenized = tokenize(input)?;
        Ok(Self {
            values: tokenized.values,
            newline: tokenized.newline,
            trailing_newline: tokenized.trailing_newline,
        })
    }

    /// Interpreta bytes detectando UTF-8/CP1252.
    pub fn from_bytes(bytes: &[u8]) -> Result<Self, LegacyFileError> {
        let decoded = decode_legacy(bytes).map_err(LegacyFileError::Encoding)?;
        Self::parse(&decoded.text)
    }

    /// Interpreta bytes ISO-8859-1 puro.
    pub fn from_iso_8859_1(bytes: &[u8]) -> Result<Self, LegacyFileError> {
        Self::parse(&decode_iso_8859_1(bytes))
    }

    /// Número de valores leídos.
    pub fn len(&self) -> usize {
        self.values.len()
    }

    /// `true` si no hay valores.
    pub fn is_empty(&self) -> bool {
        self.values.is_empty()
    }

    /// `true` si tiene los 44 valores canónicos.
    pub fn is_canonical(&self) -> bool {
        self.values.len() == BANK_VALUE_COUNT
    }

    /// Valida el número canónico de valores.
    pub fn validate_count(&self) -> Result<(), LegacyFileError> {
        if self.is_canonical() {
            Ok(())
        } else {
            Err(LegacyFileError::InvalidCount {
                file: "banco",
                expected: BANK_VALUE_COUNT,
                found: self.values.len(),
            })
        }
    }

    /// Devuelve las 22 entradas lógicas. Si faltan valores, se rellenan con
    /// texto vacío y flag `0`, sin corromper el archivo original.
    pub fn entries(&self) -> Vec<MacroEntry> {
        (0..BANK_ENTRY_COUNT)
            .map(|index| {
                let text_index = if index < 11 { index } else { index + 11 };
                let flag_index = if index < 11 { index + 11 } else { index + 22 };
                let text = self
                    .values
                    .get(text_index)
                    .map(|value| value.text.clone())
                    .unwrap_or_default();
                let append_tab = self
                    .values
                    .get(flag_index)
                    .and_then(RawValue::as_bool)
                    .unwrap_or(false);
                MacroEntry {
                    slot: index + 1,
                    text,
                    append_tab,
                }
            })
            .collect()
    }

    /// Texto de un slot 1-based.
    pub fn text(&self, slot: usize) -> Option<String> {
        let index = slot.checked_sub(1)?;
        if index >= BANK_ENTRY_COUNT {
            return None;
        }
        let text_index = if index < 11 { index } else { index + 11 };
        self.values
            .get(text_index)
            .map(|value| value.text.clone())
    }

    /// Serializa conservando el orden y el texto crudo.
    pub fn to_text(&self) -> String {
        let mut out = String::new();
        for (index, value) in self.values.iter().enumerate() {
            if index > 0 {
                out.push_str(&self.newline);
            }
            out.push_str(&value.raw);
        }
        if self.trailing_newline && !self.values.is_empty() {
            out.push_str(&self.newline);
        }
        out
    }

    /// Serializa a CP1252.
    pub fn to_bytes(&self) -> Result<Vec<u8>, LegacyFileError> {
        Ok(encode_cp1252(&self.to_text())?)
    }

    /// Serializa a ISO-8859-1 puro.
    pub fn to_iso_8859_1(&self) -> Result<Vec<u8>, LegacyFileError> {
        Ok(encode_iso_8859_1(&self.to_text())?)
    }
}

/// Archivo `macros` (`Ctrl+F1`..`Ctrl+F4`).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MacroList {
    values: Vec<RawValue>,
    newline: String,
    trailing_newline: bool,
}

impl MacroList {
    /// Interpreta el contenido de `macros`.
    pub fn parse(input: &str) -> Result<Self, LegacyFileError> {
        let tokenized = tokenize(input)?;
        Ok(Self {
            values: tokenized.values,
            newline: tokenized.newline,
            trailing_newline: tokenized.trailing_newline,
        })
    }

    /// Interpreta bytes detectando UTF-8/CP1252.
    pub fn from_bytes(bytes: &[u8]) -> Result<Self, LegacyFileError> {
        let decoded = decode_legacy(bytes).map_err(LegacyFileError::Encoding)?;
        Self::parse(&decoded.text)
    }

    /// Interpreta bytes ISO-8859-1 puro.
    pub fn from_iso_8859_1(bytes: &[u8]) -> Result<Self, LegacyFileError> {
        Self::parse(&decode_iso_8859_1(bytes))
    }

    /// Número de valores leídos.
    pub fn len(&self) -> usize {
        self.values.len()
    }

    /// `true` si no hay valores.
    pub fn is_empty(&self) -> bool {
        self.values.is_empty()
    }

    /// `true` si tiene los 8 valores canónicos.
    pub fn is_canonical(&self) -> bool {
        self.values.len() == MACROS_VALUE_COUNT
    }

    /// Valida el número canónico de valores.
    pub fn validate_count(&self) -> Result<(), LegacyFileError> {
        if self.is_canonical() {
            Ok(())
        } else {
            Err(LegacyFileError::InvalidCount {
                file: "macros",
                expected: MACROS_VALUE_COUNT,
                found: self.values.len(),
            })
        }
    }

    /// Devuelve las 4 entradas lógicas.
    pub fn entries(&self) -> Vec<MacroEntry> {
        (0..MACROS_ENTRY_COUNT)
            .map(|index| {
                let text = self
                    .values
                    .get(index * 2)
                    .map(|value| value.text.clone())
                    .unwrap_or_default();
                let append_tab = self
                    .values
                    .get(index * 2 + 1)
                    .and_then(RawValue::as_bool)
                    .unwrap_or(false);
                MacroEntry {
                    slot: index + 1,
                    text,
                    append_tab,
                }
            })
            .collect()
    }

    /// Serializa conservando el orden y el texto crudo.
    pub fn to_text(&self) -> String {
        let mut out = String::new();
        for (index, value) in self.values.iter().enumerate() {
            if index > 0 {
                out.push_str(&self.newline);
            }
            out.push_str(&value.raw);
        }
        if self.trailing_newline && !self.values.is_empty() {
            out.push_str(&self.newline);
        }
        out
    }

    /// Serializa a CP1252.
    pub fn to_bytes(&self) -> Result<Vec<u8>, LegacyFileError> {
        Ok(encode_cp1252(&self.to_text())?)
    }

    /// Serializa a ISO-8859-1 puro.
    pub fn to_iso_8859_1(&self) -> Result<Vec<u8>, LegacyFileError> {
        Ok(encode_iso_8859_1(&self.to_text())?)
    }
}

/// Lista de actores (`Actores.txt`).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ActorList {
    actors: Vec<String>,
    newline: String,
    trailing_newline: bool,
}

impl ActorList {
    /// Interpreta `Actores.txt`.
    ///
    /// Ignora líneas vacías. No recorta los nombres por dentro; solo elimina
    /// el `\r` de un CRLF y los espacios exteriores accidentales.
    pub fn parse(input: &str) -> Self {
        let newline = if input.contains("\r\n") {
            "\r\n".to_owned()
        } else {
            "\n".to_owned()
        };
        let mut actors = Vec::new();
        for line in input.split('\n') {
            let name = line.trim_end_matches('\r').trim();
            if !name.is_empty() {
                actors.push(name.to_owned());
            }
        }
        Self {
            actors,
            newline,
            trailing_newline: input.ends_with('\n'),
        }
    }

    /// Interpreta bytes detectando UTF-8/CP1252.
    pub fn from_bytes(bytes: &[u8]) -> Result<Self, LegacyFileError> {
        let decoded = decode_legacy(bytes).map_err(LegacyFileError::Encoding)?;
        Ok(Self::parse(&decoded.text))
    }

    /// Interpreta bytes ISO-8859-1 puro.
    pub fn from_iso_8859_1(bytes: &[u8]) -> Self {
        Self::parse(&decode_iso_8859_1(bytes))
    }

    /// Actores en orden.
    pub fn actors(&self) -> &[String] {
        &self.actors
    }

    /// Número de actores.
    pub fn len(&self) -> usize {
        self.actors.len()
    }

    /// `true` si no hay actores.
    pub fn is_empty(&self) -> bool {
        self.actors.is_empty()
    }

    /// `true` si un nombre está en la lista (comparación exacta).
    pub fn contains(&self, name: &str) -> bool {
        self.actors.iter().any(|actor| actor == name)
    }

    /// Serializa a texto.
    pub fn to_text(&self) -> String {
        let mut out = self.actors.join(&self.newline);
        if self.trailing_newline && !out.is_empty() {
            out.push_str(&self.newline);
        }
        out
    }

    /// Serializa a CP1252.
    pub fn to_bytes(&self) -> Result<Vec<u8>, LegacyFileError> {
        Ok(encode_cp1252(&self.to_text())?)
    }

    /// Serializa a ISO-8859-1 puro.
    pub fn to_iso_8859_1(&self) -> Result<Vec<u8>, LegacyFileError> {
        Ok(encode_iso_8859_1(&self.to_text())?)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn fixture(name: &str) -> Vec<u8> {
        let path = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("../../_referencia_original")
            .join(name);
        std::fs::read(&path).unwrap_or_else(|err| panic!("no se pudo leer {path:?}: {err}"))
    }

    #[test]
    fn bank_1_has_22_entries_and_exact_spaces() {
        let bytes = fixture("1");
        let bank = MacroBank::from_bytes(&bytes).expect("banco 1");
        assert!(bank.is_canonical());
        assert_eq!(bank.len(), 44);
        let entries = bank.entries();
        assert_eq!(entries.len(), 22);
        assert_eq!(entries[0].text, " (ON) ");
        assert_eq!(entries[0].slot, 1);
        assert_eq!(entries[19].text, " / ");
        assert_eq!(entries[20].text, "");
        assert_eq!(entries[21].text, "");
        assert!(entries.iter().all(|entry| !entry.append_tab));
        assert_eq!(bank.to_bytes().expect("cp1252"), bytes);
    }

    #[test]
    fn bank_2_flags_add_tab_for_characters() {
        let bytes = fixture("2");
        let bank = MacroBank::from_bytes(&bytes).expect("banco 2");
        assert!(bank.is_canonical());
        let entries = bank.entries();
        assert_eq!(entries[0].text, "(VO)");
        assert_eq!(entries[19].text, "*JUAN*");
        assert!(entries[19].append_tab);
        assert_eq!(entries[19].insertion(), "*JUAN*\t");
        assert_eq!(entries[21].text, "*SANDRINE*");
        assert!(entries[21].append_tab);
        assert!(!entries[18].append_tab);
        assert_eq!(bank.to_bytes().expect("cp1252"), bytes);
    }

    #[test]
    fn macros_has_four_entries() {
        let bytes = fixture("macros");
        let macros = MacroList::from_bytes(&bytes).expect("macros");
        assert!(macros.is_canonical());
        let entries = macros.entries();
        assert_eq!(entries.len(), 4);
        assert_eq!(entries[0].text, "*AMBIENTE*");
        assert!(entries[0].append_tab);
        assert_eq!(entries[1].text, "*VO*");
        assert_eq!(entries[2].text, "**");
        assert_eq!(entries[3].text, "**");
        assert_eq!(macros.to_bytes().expect("cp1252"), bytes);
    }

    #[test]
    fn actors_are_cp1252_without_final_newline() {
        let bytes = fixture("Actores.txt");
        let actors = ActorList::from_bytes(&bytes).expect("actores");
        assert_eq!(actors.len(), 10);
        assert_eq!(actors.actors()[0], "Juan Perez");
        assert_eq!(actors.actors()[2], "Jorge García");
        assert_eq!(actors.actors()[6], "Lucía Andro");
        assert!(actors.contains("Carlos Fernandez"));
        assert_eq!(actors.to_bytes().expect("cp1252"), bytes);
    }

    #[test]
    fn missing_values_are_tolerated() {
        let bank = MacroBank::parse("\" (ON) \"\r\n1\r\n").expect("banco parcial");
        assert!(!bank.is_canonical());
        let entries = bank.entries();
        assert_eq!(entries[0].text, " (ON) ");
        assert!(!entries[0].append_tab);
        assert_eq!(entries[1].text, "1");
        assert_eq!(entries[5].text, "");
        assert_eq!(entries[5].slot, 6);
        assert!(matches!(
            bank.validate_count(),
            Err(LegacyFileError::InvalidCount { .. })
        ));
    }

    #[test]
    fn actors_ignore_blank_lines() {
        let actors = ActorList::parse("Ana\r\n\r\nLuis\r\n");
        assert_eq!(actors.len(), 2);
        assert_eq!(actors.actors(), &["Ana".to_owned(), "Luis".to_owned()]);
    }

    #[test]
    fn actors_read_iso_8859_1() {
        let actors = ActorList::from_iso_8859_1(b"Jorge Garc\xEDa\r\nLuc\xEDa Andro\r\n");
        assert_eq!(actors.actors()[0], "Jorge García");
        assert_eq!(actors.actors()[1], "Lucía Andro");
        assert_eq!(
            actors.to_iso_8859_1().ok(),
            Some(b"Jorge Garc\xEDa\r\nLuc\xEDa Andro\r\n".to_vec())
        );
    }

    #[test]
    fn banks_round_trip_iso_8859_1() {
        for name in ["1", "2"] {
            let bytes = fixture(name);
            let bank = MacroBank::from_iso_8859_1(&bytes).expect("banco latin-1");
            assert_eq!(bank.to_iso_8859_1().ok(), Some(bytes));
        }
        let bytes = fixture("macros");
        let macros = MacroList::from_iso_8859_1(&bytes).expect("macros latin-1");
        assert_eq!(macros.to_iso_8859_1().ok(), Some(bytes));
    }
}
