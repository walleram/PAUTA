//! Importador SubRip (`.srt`) (SPEC.md §9.8.1).
//!
//! El parser es tolerante: acepta índices opcionales, `,` o `.` en los
//! milisegundos, ajustes de cue tras el tiempo y etiquetas HTML. La salida es
//! el formato de subtítulo canónico de MR2:
//!
//! ```text
//! *SUBTÍTULO*	00:44:25:00 / 00:44:27:00 / Texto original / Texto traducido
//! ```

use thiserror::Error;

use crate::encoding::{decode_legacy, EncodingError};
use crate::timecode::{Fps, Timecode, TimecodeError};

/// Error del importador SRT.
#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum SrtImportError {
    /// El archivo no contiene ningún cue válido.
    #[error("el archivo SRT no contiene cues válidos")]
    NoCues,
    /// Codificación no reconocida.
    #[error("codificación SRT no válida: {0}")]
    Encoding(String),
    /// Timecode fuera de rango.
    #[error(transparent)]
    Timecode(#[from] TimecodeError),
}

/// Idioma del cue y cómo se reparte en el formato de MR2.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SrtLanguage {
    /// El texto del cue va al campo original.
    Original,
    /// El texto del cue va al campo traducción.
    Translation,
    /// El cue contiene los dos idiomas separados por [`SrtImportOptions::separator`].
    Both,
}

/// Opciones del diálogo de importación.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SrtImportOptions {
    /// Personaje destino (`SUBTÍTULO` por defecto).
    pub character: String,
    /// Framerate del proyecto.
    pub fps: Fps,
    /// `true` para generar TC drop-frame.
    pub drop_frame: bool,
    /// Offset en frames (admite negativos).
    pub offset_frames: i64,
    /// Reparto original/traducción.
    pub language: SrtLanguage,
    /// Separador de idiomas dentro de un cue (`|` por defecto).
    pub separator: String,
    /// Duración mínima para avisar (ms).
    pub min_duration_ms: u64,
    /// Duración máxima para avisar (ms).
    pub max_duration_ms: u64,
    /// Caracteres por línea que generan aviso.
    pub max_chars_per_line: usize,
    /// Caracteres por línea que generan aviso duro.
    pub hard_max_chars: usize,
    /// Elimina cues sin texto.
    pub drop_empty: bool,
    /// Deduplica cues exactos.
    pub deduplicate: bool,
}

impl Default for SrtImportOptions {
    fn default() -> Self {
        Self {
            character: "SUBTÍTULO".to_owned(),
            fps: Fps::FPS_25,
            drop_frame: false,
            offset_frames: 0,
            language: SrtLanguage::Both,
            separator: "|".to_owned(),
            min_duration_ms: 1_000,
            max_duration_ms: 10_000,
            max_chars_per_line: 42,
            hard_max_chars: 60,
            drop_empty: true,
            deduplicate: true,
        }
    }
}

/// Un cue ya normalizado.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SrtCue {
    /// Índice original, si lo traía.
    pub index: Option<u32>,
    /// Inicio en milisegundos.
    pub start_ms: u64,
    /// Fin en milisegundos.
    pub end_ms: u64,
    /// Texto plano (sin etiquetas).
    pub text: String,
    /// Etiquetas detectadas (`i`, `b`, `u`, `font`…).
    pub tags: Vec<String>,
}

impl SrtCue {
    /// Duración en milisegundos.
    pub fn duration_ms(&self) -> u64 {
        self.end_ms.saturating_sub(self.start_ms)
    }
}

/// Incidencia detectada durante la importación.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SrtWarning {
    /// Cue 1-based en el archivo.
    pub cue: usize,
    /// Mensaje legible.
    pub message: String,
}

/// Documento SRT leído.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct SrtDocument {
    /// Cues en orden de archivo.
    pub cues: Vec<SrtCue>,
    /// Incidencias.
    pub warnings: Vec<SrtWarning>,
}

/// Informe final para la previsualización.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct SrtImportReport {
    /// Cues leídos.
    pub read: usize,
    /// Cues importados.
    pub imported: usize,
    /// Cues omitidos.
    pub skipped: usize,
    /// Duplicados eliminados.
    pub duplicates: usize,
    /// Cues fuera de orden.
    pub out_of_order: usize,
    /// Avisos de duración.
    pub duration_warnings: usize,
    /// Avisos de longitud.
    pub length_warnings: usize,
}

/// Resultado completo de importar un SRT.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SrtImportResult {
    /// Texto de subtítulos listo para insertar en el guion.
    pub text: String,
    /// Cues importados.
    pub cues: Vec<SrtCue>,
    /// Informe.
    pub report: SrtImportReport,
    /// Avisos detallados.
    pub warnings: Vec<SrtWarning>,
}

/// Importa un SRT desde bytes detectando UTF-8/UTF-16/CP1252.
pub fn import_srt_bytes(
    bytes: &[u8],
    options: &SrtImportOptions,
) -> Result<SrtImportResult, SrtImportError> {
    let text = decode_srt(bytes)?;
    import_srt(&text, options)
}

/// Importa un SRT ya decodificado.
pub fn import_srt(
    input: &str,
    options: &SrtImportOptions,
) -> Result<SrtImportResult, SrtImportError> {
    let document = parse_srt(input);
    if document.cues.is_empty() {
        return Err(SrtImportError::NoCues);
    }
    let mut warnings = document.warnings;
    let mut report = SrtImportReport {
        read: document.cues.len(),
        ..SrtImportReport::default()
    };
    let mut cues: Vec<SrtCue> = Vec::new();
    let mut previous_start: Option<u64> = None;
    let mut lines: Vec<String> = Vec::new();

    for (position, cue) in document.cues.iter().enumerate() {
        let number = position + 1;
        if options.drop_empty && cue.text.trim().is_empty() {
            report.skipped += 1;
            continue;
        }
        if let Some(previous) = previous_start {
            if cue.start_ms < previous {
                report.out_of_order += 1;
                warnings.push(SrtWarning {
                    cue: number,
                    message: "el cue empieza antes que el anterior".to_owned(),
                });
            }
        }
        previous_start = Some(cue.start_ms);
        if options.deduplicate
            && cues.iter().any(|existing| {
                existing.start_ms == cue.start_ms
                    && existing.end_ms == cue.end_ms
                    && existing.text == cue.text
            })
        {
            report.duplicates += 1;
            continue;
        }
        let duration = cue.duration_ms();
        if duration < options.min_duration_ms || duration > options.max_duration_ms {
            report.duration_warnings += 1;
            warnings.push(SrtWarning {
                cue: number,
                message: format!("duración de {duration} ms fuera del rango habitual"),
            });
        }
        let (original, translation) = split_languages(&cue.text, options);
        let longest = original
            .chars()
            .count()
            .max(translation.chars().count());
        if longest > options.max_chars_per_line {
            report.length_warnings += 1;
            warnings.push(SrtWarning {
                cue: number,
                message: format!("el texto supera {} caracteres", options.max_chars_per_line),
            });
        }
        let Some(start) = ms_to_timecode(cue.start_ms, options) else {
            report.skipped += 1;
            warnings.push(SrtWarning {
                cue: number,
                message: "timecode de entrada fuera de rango".to_owned(),
            });
            continue;
        };
        let Some(end) = ms_to_timecode(cue.end_ms, options) else {
            report.skipped += 1;
            warnings.push(SrtWarning {
                cue: number,
                message: "timecode de salida fuera de rango".to_owned(),
            });
            continue;
        };
        lines.push(format!(
            "*{}*\t{} / {} / {}",
            options.character,
            start.format_with_frames(true),
            end.format_with_frames(true),
            match translation.as_str() {
                "" => original,
                _ => format!("{original} / {translation}"),
            }
        ));
        cues.push(cue.clone());
        report.imported += 1;
    }

    if report.imported == 0 {
        return Err(SrtImportError::NoCues);
    }
    let mut text = lines.join("\r\n");
    text.push_str("\r\n");
    Ok(SrtImportResult {
        text,
        cues,
        report,
        warnings,
    })
}

/// Parsea cues sin aplicar opciones de proyecto.
pub fn parse_srt(input: &str) -> SrtDocument {
    let normalized = input.replace("\r\n", "\n").replace('\r', "\n");
    let lines: Vec<&str> = normalized.split('\n').collect();
    let mut document = SrtDocument::default();
    let mut index = 0usize;
    let mut cue_number = 0usize;

    while index < lines.len() {
        let line = lines[index].trim();
        if line.is_empty() {
            index += 1;
            continue;
        }
        cue_number += 1;
        let mut cue_index = None;
        let mut timing_line = line;
        if !line.contains("-->") {
            cue_index = line.parse::<u32>().ok();
            index += 1;
            while index < lines.len() && lines[index].trim().is_empty() {
                index += 1;
            }
            if index >= lines.len() {
                document.warnings.push(SrtWarning {
                    cue: cue_number,
                    message: "índice sin línea de tiempos".to_owned(),
                });
                break;
            }
            timing_line = lines[index].trim();
        }
        let Some((start_ms, end_ms)) = parse_timing(timing_line) else {
            document.warnings.push(SrtWarning {
                cue: cue_number,
                message: format!("línea de tiempos inválida: {timing_line}"),
            });
            index += 1;
            continue;
        };
        index += 1;
        let mut text_lines: Vec<String> = Vec::new();
        let mut tags: Vec<String> = Vec::new();
        while index < lines.len() {
            let content = lines[index];
            if content.trim().is_empty() {
                break;
            }
            if text_lines.is_empty() && content.contains("-->") {
                break;
            }
            let cleaned = clean_srt_text(content, &mut tags);
            if !cleaned.is_empty() {
                text_lines.push(cleaned);
            }
            index += 1;
        }
        document.cues.push(SrtCue {
            index: cue_index,
            start_ms,
            end_ms,
            text: text_lines.join(" ").trim().to_owned(),
            tags,
        });
        index += 1;
    }

    if document.cues.windows(2).any(|pair| pair[0].start_ms > pair[1].start_ms) {
        document.warnings.push(SrtWarning {
            cue: 0,
            message: "los cues no están ordenados por TC de entrada".to_owned(),
        });
    }
    document
}

/// Convierte milisegundos a timecode con aritmética racional.
pub fn ms_to_timecode(ms: u64, options: &SrtImportOptions) -> Option<Timecode> {
    let num = i128::from(options.fps.numerator());
    let den = i128::from(options.fps.denominator());
    let denominator = 1_000i128 * den;
    let frames = (i128::from(ms) * num + denominator / 2) / denominator;
    let frames = frames + i128::from(options.offset_frames);
    let frames = i64::try_from(frames).ok()?;
    Some(Timecode::zero(options.fps, options.drop_frame).wrapped_shift(frames))
}

fn parse_timing(line: &str) -> Option<(u64, u64)> {
    let (start, rest) = line.split_once("-->")?;
    let end = rest
        .split_whitespace()
        .next()
        .unwrap_or("");
    Some((parse_srt_timestamp(start)?, parse_srt_timestamp(end)?))
}

fn parse_srt_timestamp(value: &str) -> Option<u64> {
    let text = value.trim().replace(',', ".");
    let (clock, millis) = text.split_once('.').unwrap_or((text.as_str(), "0"));
    let parts: Vec<&str> = clock.split(':').collect();
    let (hours, minutes, seconds) = match parts.as_slice() {
        [hours, minutes, seconds] => (
            hours.parse::<u64>().ok()?,
            minutes.parse::<u64>().ok()?,
            seconds.parse::<u64>().ok()?,
        ),
        [minutes, seconds] => (0, minutes.parse::<u64>().ok()?, seconds.parse::<u64>().ok()?),
        _ => return None,
    };
    let millis = format!("{millis:0<3}");
    let millis = millis.get(..3)?.parse::<u64>().ok()?;
    if minutes > 59 || seconds > 59 {
        return None;
    }
    Some(((hours * 60 + minutes) * 60 + seconds) * 1_000 + millis)
}

fn clean_srt_text(line: &str, tags: &mut Vec<String>) -> String {
    let mut output = String::new();
    let mut in_tag = false;
    for character in line.chars() {
        match character {
            '<' => in_tag = true,
            '>' if in_tag => in_tag = false,
            '{' => in_tag = true,
            '}' if in_tag => in_tag = false,
            _ if !in_tag => output.push(character),
            _ => {}
        }
    }
    let mut detected: Vec<String> = Vec::new();
    let mut rest = line;
    while let Some(open) = rest.find('<') {
        let Some(close) = rest[open..].find('>') else {
            break;
        };
        let tag = rest[open + 1..open + close].trim().trim_start_matches('/');
        let name = tag.split_whitespace().next().unwrap_or("");
        if !name.is_empty() && !detected.iter().any(|current| current == name) {
            detected.push(name.to_owned());
        }
        rest = &rest[open + close + 1..];
    }
    for tag in detected {
        if !tags.iter().any(|current| current == &tag) {
            tags.push(tag);
        }
    }
    output
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&apos;", "'")
        .trim()
        .to_owned()
}

fn split_languages(text: &str, options: &SrtImportOptions) -> (String, String) {
    match options.language {
        SrtLanguage::Original => (text.trim().to_owned(), String::new()),
        SrtLanguage::Translation => (String::new(), text.trim().to_owned()),
        SrtLanguage::Both => {
            if options.separator.is_empty() {
                return (text.trim().to_owned(), String::new());
            }
            if let Some((original, translation)) = text.split_once(&options.separator) {
                (original.trim().to_owned(), translation.trim().to_owned())
            } else {
                (text.trim().to_owned(), String::new())
            }
        }
    }
}

fn decode_srt(bytes: &[u8]) -> Result<String, SrtImportError> {
    if let Some(rest) = bytes.strip_prefix(&[0xFF, 0xFE]) {
        return decode_utf16(rest, true);
    }
    if let Some(rest) = bytes.strip_prefix(&[0xFE, 0xFF]) {
        return decode_utf16(rest, false);
    }
    decode_legacy(bytes)
        .map(|decoded| decoded.text)
        .map_err(|error: EncodingError| SrtImportError::Encoding(error.to_string()))
}

fn decode_utf16(bytes: &[u8], little_endian: bool) -> Result<String, SrtImportError> {
    if bytes.len() % 2 != 0 {
        return Err(SrtImportError::Encoding("UTF-16 truncado".to_owned()));
    }
    let units: Vec<u16> = bytes
        .chunks_exact(2)
        .map(|chunk| {
            if little_endian {
                u16::from_le_bytes([chunk[0], chunk[1]])
            } else {
                u16::from_be_bytes([chunk[0], chunk[1]])
            }
        })
        .collect();
    String::from_utf16(&units).map_err(|error| SrtImportError::Encoding(error.to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::parser::{parse_script, ParseOptions};

    const SRT: &str = "1\r\n00:00:01,000 --> 00:00:03,500\r\n<i>Hola</i>\r\nMundo\r\n\r\n2\r\n00:00:04.000 --> 00:00:06.000 align:start\r\n¿Qué tal?\r\n";

    #[test]
    fn parses_cues_and_cleans_tags() {
        let document = parse_srt(SRT);
        assert_eq!(document.cues.len(), 2);
        assert_eq!(document.cues[0].start_ms, 1_000);
        assert_eq!(document.cues[0].end_ms, 3_500);
        assert_eq!(document.cues[0].text, "Hola Mundo");
        assert!(document.cues[0].tags.contains(&"i".to_owned()));
    }

    #[test]
    fn converts_ms_to_timecode_with_rational_rounding() {
        let options = SrtImportOptions::default();
        let tc = ms_to_timecode(1_000, &options).expect("tc");
        assert_eq!(tc.format_with_frames(true), "00:00:01:00");
        let tc = ms_to_timecode(1_020, &options).expect("tc");
        assert_eq!(tc.format_with_frames(true), "00:00:01:01");
        let tc = ms_to_timecode(1_099, &options).expect("tc");
        assert_eq!(tc.format_with_frames(true), "00:00:01:02");
    }

    #[test]
    fn imports_canonical_subtitle_lines() {
        let result = import_srt(SRT, &SrtImportOptions::default()).expect("importa");
        assert_eq!(result.report.read, 2);
        assert_eq!(result.report.imported, 2);
        assert!(result.text.starts_with("*SUBTÍTULO*\t00:00:01:00 / 00:00:03:13 / Hola Mundo"));
        assert!(result.text.contains("*SUBTÍTULO*\t00:00:04:00 / 00:00:06:00 / ¿Qué tal?"));
        let script = parse_script(&result.text, &ParseOptions::default());
        assert_eq!(script.subtitles().len(), 2);
        assert_eq!(script.subtitles()[0].original, "Hola Mundo");
    }

    #[test]
    fn splits_two_languages() {
        let srt = "1\n00:00:01,000 --> 00:00:02,000\nHello | Hola\n";
        let result = import_srt(srt, &SrtImportOptions::default()).expect("importa");
        let script = parse_script(&result.text, &ParseOptions::default());
        let parts = script.subtitles();
        assert_eq!(parts[0].original, "Hello");
        assert_eq!(parts[0].translation, "Hola");
    }

    #[test]
    fn deduplicates_and_offsets() {
        let srt = "1\n00:00:01,000 --> 00:00:02,000\nHola\n\n2\n00:00:01,000 --> 00:00:02,000\nHola\n";
        let mut options = SrtImportOptions::default();
        options.offset_frames = 25;
        let result = import_srt(srt, &options).expect("importa");
        assert_eq!(result.report.imported, 1);
        assert_eq!(result.report.duplicates, 1);
        assert!(result.text.contains("00:00:02:00"));
    }

    #[test]
    fn decodes_utf16_bom() {
        let mut bytes = vec![0xFF, 0xFE];
        for unit in "1\n00:00:01,000 --> 00:00:02,000\nHola\n".encode_utf16() {
            bytes.extend_from_slice(&unit.to_le_bytes());
        }
        let result = import_srt_bytes(&bytes, &SrtImportOptions::default()).expect("utf16");
        assert_eq!(result.report.imported, 1);
    }

    #[test]
    fn rejects_empty_file() {
        assert_eq!(
            import_srt("", &SrtImportOptions::default()),
            Err(SrtImportError::NoCues)
        );
    }
}
