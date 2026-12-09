//! Archivo `settings` de MR2 (configuración global, 59 valores posicionales).
//!
//! El archivo **no tiene claves**. El significado depende de la posición. Este
//! módulo expone los slots confirmados por el manual y conserva intactos los
//! slots desconocidos para que un guardado no destructive el archivo.
//!
//! Referencia: `_referencia_original/settings` (59 valores lógicos, 60 líneas
//! físicas porque el slot 34 contiene un CRLF dentro de las comillas).

use thiserror::Error;

use crate::encoding::{decode_iso_8859_1, decode_legacy, encode_cp1252, encode_iso_8859_1, EncodingError};
use crate::tokenizer::{tokenize, RawValue, TokenizeError, ValueKind};

/// Número de valores del `settings` canónico de MR2 v3.3.
pub const SETTINGS_SLOT_COUNT: usize = 59;

/// Lista de nombres de subtítulos por defecto (slot 34).
pub const DEFAULT_SUBTITLE_NAMES: &str = "INSERTO / SUBTÍTULO / SUBTÍTULOS / TÍTULO / SUBTITULO / SUBTITULOS / TITULO / SUBTITULADO / INSERT / INSERTS / TÍTOL / TITOL / SUBTÍTOL / SUBTÍTOLS / SUBTITOL / SUBTITOLS";

/// Alias público del tipo de valor legacy.
pub type SettingValue = RawValue;

/// Alias público de la clasificación de valores.
pub type SettingKind = ValueKind;

/// Error al leer o escribir `settings`.
#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum SettingsError {
    /// El archivo no tiene el número canónico de valores.
    #[error("se esperaban {expected} valores de configuración, encontrados {found}")]
    InvalidCount {
        /// Valores esperados.
        expected: usize,
        /// Valores encontrados.
        found: usize,
    },
    /// Cadena entrecomillada sin cerrar.
    #[error("token inválido: {0}")]
    Tokenize(#[from] TokenizeError),
    /// El texto no se puede representar en CP1252.
    #[error("codificación inválida: {0}")]
    Encoding(#[from] EncodingError),
}

/// Configuración global de MR2 expresada como vector posicional.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LegacySettings {
    values: Vec<RawValue>,
    newline: String,
    trailing_newline: bool,
}

impl LegacySettings {
    /// Interpreta el contenido de un archivo `settings`.
    ///
    /// Es tolerante: acepta cualquier número de valores para poder abrir
    /// archivos de otras versiones; [`LegacySettings::validate_count`] avisa
    /// si no son 59.
    pub fn parse(input: &str) -> Result<Self, SettingsError> {
        let tokenized = tokenize(input)?;
        Ok(Self {
            values: tokenized.values,
            newline: tokenized.newline,
            trailing_newline: tokenized.trailing_newline,
        })
    }

    /// Interpreta bytes detectando UTF-8/CP1252.
    pub fn from_bytes(bytes: &[u8]) -> Result<Self, SettingsError> {
        let decoded = decode_legacy(bytes).map_err(SettingsError::Encoding)?;
        Self::parse(&decoded.text)
    }

    /// Interpreta bytes ISO-8859-1 puro (Latin-1), sin autodetección.
    pub fn from_iso_8859_1(bytes: &[u8]) -> Result<Self, SettingsError> {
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

    /// `true` si tiene exactamente 59 valores.
    pub fn is_canonical(&self) -> bool {
        self.values.len() == SETTINGS_SLOT_COUNT
    }

    /// Valida el número canónico de valores.
    pub fn validate_count(&self) -> Result<(), SettingsError> {
        if self.is_canonical() {
            Ok(())
        } else {
            Err(SettingsError::InvalidCount {
                expected: SETTINGS_SLOT_COUNT,
                found: self.values.len(),
            })
        }
    }

    /// Valor en un slot 1-based.
    pub fn slot(&self, slot: usize) -> Option<&SettingValue> {
        if slot == 0 {
            return None;
        }
        self.values.get(slot - 1)
    }

    /// Texto de un slot 1-based.
    pub fn text(&self, slot: usize) -> Option<&str> {
        self.slot(slot).map(|value| value.text.as_str())
    }

    /// Entero de un slot 1-based.
    pub fn integer(&self, slot: usize) -> Option<i64> {
        self.slot(slot).and_then(SettingValue::as_i64)
    }

    /// Booleano de un slot 1-based.
    pub fn boolean(&self, slot: usize) -> Option<bool> {
        self.slot(slot).and_then(SettingValue::as_bool)
    }

    /// Salto de línea detectado.
    pub fn newline(&self) -> &str {
        &self.newline
    }

    /// `true` si el archivo original terminaba en salto de línea.
    pub fn has_trailing_newline(&self) -> bool {
        self.trailing_newline
    }

    /// Serializa conservando el orden, las comillas y los valores crudos.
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

    /// Serializa a bytes CP1252 para el modo legacy.
    pub fn to_bytes(&self) -> Result<Vec<u8>, SettingsError> {
        Ok(encode_cp1252(&self.to_text())?)
    }

    /// Serializa a bytes ISO-8859-1 puro.
    pub fn to_iso_8859_1(&self) -> Result<Vec<u8>, SettingsError> {
        Ok(encode_iso_8859_1(&self.to_text())?)
    }

    /// Interpreta el slot 1 como posible preset de pautado.
    pub fn auto_pautado_preset(&self) -> Option<i64> {
        self.integer(1)
    }

    /// Avance/retroceso en segundos (teclas 1 y 3).
    pub fn seconds_step(&self) -> i64 {
        self.integer(2).unwrap_or(5)
    }

    /// Avance/retroceso en minutos (teclas 4 y 6).
    pub fn minutes_step(&self) -> i64 {
        self.integer(3).unwrap_or(5)
    }

    /// Intervalo de backup en segundos.
    pub fn backup_interval_seconds(&self) -> i64 {
        self.integer(4).unwrap_or(300)
    }

    /// Líneas por página de El Gráfico.
    pub fn graph_lines(&self) -> i64 {
        self.integer(36).unwrap_or(49)
    }

    /// Takes por hora en sala normal.
    pub fn takes_per_hour(&self) -> i64 {
        self.integer(38).unwrap_or(10)
    }

    /// Takes por hora en banda aparte.
    pub fn takes_per_hour_banda_aparte(&self) -> i64 {
        self.integer(39).unwrap_or(30)
    }

    /// Número de actores de la DubCard (4-10).
    pub fn dubcard_actors(&self) -> i64 {
        self.integer(43).unwrap_or(8)
    }

    /// Longitud máxima configurada para nombres de personaje.
    pub fn max_character_length(&self) -> i64 {
        self.integer(57).unwrap_or(20)
    }

    /// Cabecera de la exportación Office.
    pub fn office_header(&self) -> &str {
        self.text(52).unwrap_or("MR2-DUBBING")
    }

    /// Font del código de barras.
    pub fn barcode_font(&self) -> &str {
        self.text(53).unwrap_or("Elfring Bar Code 39 d Ht")
    }

    /// Tamaño de la font del código de barras.
    pub fn barcode_size(&self) -> &str {
        self.text(54).unwrap_or("23")
    }

    /// Lista exacta de nombres de subtítulos del slot 34.
    pub fn subtitle_names(&self) -> Vec<String> {
        self.text(34)
            .unwrap_or(DEFAULT_SUBTITLE_NAMES)
            .split(" / ")
            .map(str::trim)
            .filter(|name| !name.is_empty())
            .map(str::to_owned)
            .collect()
    }

    /// Reemplaza el texto de un slot conservando la posición. Para uso futuro
    /// de la UI; no se usa en el arranque.
    pub fn set_text(&mut self, slot: usize, value: &str) -> bool {
        if slot == 0 {
            return false;
        }
        let Some(target) = self.values.get_mut(slot - 1) else {
            return false;
        };
        target.raw = if target.quoted {
            format!("\"{value}\"")
        } else {
            value.to_owned()
        };
        target.text = value.to_owned();
        true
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
    fn reads_the_canonical_59_slots() {
        let bytes = fixture("settings");
        let settings = LegacySettings::from_bytes(&bytes).expect("settings válido");
        assert!(settings.is_canonical());
        assert_eq!(settings.len(), 59);

        assert_eq!(settings.integer(2), Some(5));
        assert_eq!(settings.integer(3), Some(5));
        assert_eq!(settings.integer(4), Some(300));
        assert_eq!(settings.graph_lines(), 49);
        assert_eq!(settings.takes_per_hour(), 10);
        assert_eq!(settings.takes_per_hour_banda_aparte(), 30);
        assert_eq!(settings.dubcard_actors(), 8);
        assert_eq!(settings.max_character_length(), 20);
        assert_eq!(settings.office_header(), "MR2-DUBBING");
        assert_eq!(settings.barcode_font(), "Elfring Bar Code 39 d Ht");
        assert_eq!(settings.barcode_size(), "23");
        assert_eq!(settings.boolean(25), Some(true));
        assert_eq!(settings.boolean(24), Some(false));
    }

    #[test]
    fn subtitle_list_is_exact() {
        let settings =
            LegacySettings::from_bytes(&fixture("settings")).expect("settings válido");
        let names = settings.subtitle_names();
        assert_eq!(names.len(), 16);
        assert_eq!(
            names,
            vec![
                "INSERTO",
                "SUBTÍTULO",
                "SUBTÍTULOS",
                "TÍTULO",
                "SUBTITULO",
                "SUBTITULOS",
                "TITULO",
                "SUBTITULADO",
                "INSERT",
                "INSERTS",
                "TÍTOL",
                "TITOL",
                "SUBTÍTOL",
                "SUBTÍTOLS",
                "SUBTITOL",
                "SUBTITOLS",
            ]
        );
        assert!(names.contains(&"SUBTÍTULO".to_owned()));
    }

    #[test]
    fn round_trip_is_byte_exact() {
        let bytes = fixture("settings");
        let settings = LegacySettings::from_bytes(&bytes).expect("settings válido");
        let output = settings.to_bytes().expect("representable en CP1252");
        assert_eq!(output, bytes);
        assert_eq!(settings.to_text().matches("\r\n").count(), 60);
    }

    #[test]
    fn multiline_slot_34_contains_crlf() {
        let settings =
            LegacySettings::from_bytes(&fixture("settings")).expect("settings válido");
        let raw = settings.slot(34).expect("slot 34").raw.clone();
        assert!(raw.starts_with('"'));
        assert!(raw.ends_with('"'));
        assert!(raw.contains("\r\n"));
        // El CRLF interno no debe crear un valor extra.
        assert_eq!(settings.len(), 59);
    }

    #[test]
    fn settings_round_trip_iso_8859_1() {
        let bytes = fixture("settings");
        let settings = LegacySettings::from_iso_8859_1(&bytes).expect("settings latin-1");
        assert_eq!(settings.len(), 59);
        assert_eq!(settings.to_iso_8859_1().ok(), Some(bytes));
    }

    #[test]
    fn accepts_boolean_styles_and_extra_values() {
        let text = "\"0\"\r\n#TRUE#\r\n\"#FALSE#\"\r\n1\r\n";
        let settings = LegacySettings::parse(text).expect("parse");
        assert_eq!(settings.len(), 4);
        assert!(!settings.is_canonical());
        assert_eq!(settings.boolean(2), Some(true));
        assert_eq!(settings.boolean(3), Some(false));
        assert_eq!(settings.boolean(4), Some(true));
        assert_eq!(settings.to_text(), text);
        assert!(matches!(
            settings.validate_count(),
            Err(SettingsError::InvalidCount { .. })
        ));
    }

    #[test]
    fn preserves_lf_style() {
        let text = "\"0\"\n\"5\"\n";
        let settings = LegacySettings::parse(text).expect("parse");
        assert_eq!(settings.newline(), "\n");
        assert_eq!(settings.to_text(), text);
    }

    #[test]
    fn rejects_unterminated_string() {
        assert!(matches!(
            LegacySettings::parse("\"0\"\r\n\"sin cerrar"),
            Err(SettingsError::Tokenize(_))
        ));
    }
}
