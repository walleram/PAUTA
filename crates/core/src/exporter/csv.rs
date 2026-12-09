//! Exportador CSV con control de BOM, separador y codificación (SPEC §9.9.2).

use crate::encoding::{encode_with, EncodingError, TextEncoding};
use crate::parser::Script;
use crate::production::CastIndex;
use crate::stats::ScriptStats;

/// Error de exportación.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum CsvError {
    /// Codificación no representable.
    Encoding(String),
}

impl From<EncodingError> for CsvError {
    fn from(error: EncodingError) -> Self {
        CsvError::Encoding(error.to_string())
    }
}

/// Opciones de escritura CSV.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CsvOptions {
    /// Separador de campos (`;` por defecto, locale español).
    pub separator: char,
    /// Incluye BOM UTF-8.
    pub bom: bool,
    /// Codificación de salida.
    pub encoding: TextEncoding,
    /// Fin de línea.
    pub newline: String,
}

impl Default for CsvOptions {
    fn default() -> Self {
        Self {
            separator: ';',
            bom: true,
            encoding: TextEncoding::Utf8,
            newline: "\r\n".to_owned(),
        }
    }
}

/// Serializa filas a CSV.
pub fn write_csv(rows: &[Vec<String>], options: &CsvOptions) -> Result<Vec<u8>, CsvError> {
    let mut text = String::new();
    for (index, row) in rows.iter().enumerate() {
        if index > 0 {
            text.push_str(&options.newline);
        }
        for (column, value) in row.iter().enumerate() {
            if column > 0 {
                text.push(options.separator);
            }
            text.push_str(&escape_field(value, options.separator));
        }
    }
    if !rows.is_empty() {
        text.push_str(&options.newline);
    }
    let mut bytes = encode_with(&text, options.encoding)?;
    if options.bom && matches!(options.encoding, TextEncoding::Utf8) {
        let mut with_bom = vec![0xEF, 0xBB, 0xBF];
        with_bom.append(&mut bytes);
        bytes = with_bom;
    }
    Ok(bytes)
}

fn escape_field(value: &str, separator: char) -> String {
    let needs_quotes = value.contains(separator)
        || value.contains('"')
        || value.contains('\n')
        || value.contains('\r');
    if !needs_quotes {
        return value.to_owned();
    }
    format!("\"{}\"", value.replace('"', "\"\""))
}

/// Filas de la hoja `Takes`.
pub fn take_rows(script: &Script, cast: &CastIndex) -> Vec<Vec<String>> {
    let mut rows = vec![vec![
        "Nº".to_owned(),
        "Revisión".to_owned(),
        "TC".to_owned(),
        "Frames".to_owned(),
        "Rollo".to_owned(),
        "Personajes".to_owned(),
        "Líneas".to_owned(),
        "Estado".to_owned(),
    ]];
    for take in &script.takes {
        let frames = take
            .timecode
            .as_ref()
            .and_then(|raw| raw.to_timecode_with_drop(script.options.fps, Some(raw.drop_frame || script.options.drop_frame)).ok())
            .map(|timecode| timecode.total_frames().to_string())
            .unwrap_or_default();
        let characters: Vec<String> = take
            .characters
            .iter()
            .map(|character| {
                cast.actor_for(character)
                    .map(|actor| format!("{character} ({actor})"))
                    .unwrap_or_else(|| character.clone())
            })
            .collect();
        rows.push(vec![
            take.number.to_string(),
            take.revision.clone().unwrap_or_default(),
            take.timecode
                .as_ref()
                .map(|raw| raw.text.clone())
                .unwrap_or_default(),
            frames,
            take.roll.map(|roll| roll.to_string()).unwrap_or_default(),
            characters.join(", "),
            take.end_line.saturating_sub(take.header_line).to_string(),
            if take.timecode.is_some() {
                "ok".to_owned()
            } else {
                "sin TC".to_owned()
            },
        ]);
    }
    rows
}

/// Filas del `Estadillo`.
pub fn estadillo_rows(script: &Script, cast: &CastIndex, stats: &ScriptStats) -> Vec<Vec<String>> {
    let mut rows = vec![vec![
        "Personaje".to_owned(),
        "Actor".to_owned(),
        "Takes".to_owned(),
        "Pendientes".to_owned(),
        "Líneas".to_owned(),
        "Palabras".to_owned(),
        "Color".to_owned(),
    ]];
    for (character, character_stats) in &stats.characters {
        let member = cast.get(character);
        rows.push(vec![
            character.clone(),
            member
                .and_then(|item| item.actor.clone())
                .unwrap_or_default(),
            character_stats.takes.to_string(),
            member
                .map(|item| item.pending.to_string())
                .unwrap_or_else(|| "0".to_owned()),
            character_stats.lines.to_string(),
            character_stats.dialogue_words.to_string(),
            member
                .and_then(|item| item.color.clone())
                .unwrap_or_default(),
        ]);
    }
    let _ = script;
    rows
}

/// Filas de subtítulos.
pub fn subtitle_rows(script: &Script) -> Vec<Vec<String>> {
    let mut rows = vec![vec![
        "TC IN".to_owned(),
        "TC OUT".to_owned(),
        "Original".to_owned(),
        "Traducción".to_owned(),
    ]];
    for subtitle in script.subtitles() {
        rows.push(vec![
            subtitle.timecode_in,
            subtitle.timecode_out,
            subtitle.original,
            subtitle.translation,
        ]);
    }
    rows
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn writes_quoted_csv_with_bom_and_semicolon() {
        let rows = vec![
            vec!["Nombre".to_owned(), "Texto".to_owned()],
            vec!["MARTA".to_owned(), "Hola; \"mundo\"".to_owned()],
        ];
        let bytes = write_csv(&rows, &CsvOptions::default()).expect("csv");
        assert_eq!(&bytes[..3], &[0xEF, 0xBB, 0xBF]);
        let text = String::from_utf8(bytes[3..].to_vec()).expect("utf8");
        assert_eq!(text, "Nombre;Texto\r\nMARTA;\"Hola; \"\"mundo\"\"\"\r\n");
    }

    #[test]
    fn writes_cp1252_without_bom() {
        let rows = vec![vec!["Jorge García".to_owned()]];
        let options = CsvOptions {
            encoding: TextEncoding::Cp1252,
            ..CsvOptions::default()
        };
        let bytes = write_csv(&rows, &options).expect("csv");
        assert_eq!(bytes[0], b'J');
        assert!(bytes.contains(&0xED));
    }
}
