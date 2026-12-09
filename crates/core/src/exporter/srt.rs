//! Exportador SRT desde los subtítulos del guion (SPEC §9.8.1/§9.9).

use thiserror::Error;

use crate::parser::{parse_subtitle_text, RawTimecode, Script};
use crate::timecode::{Fps, Timecode, TimecodeError};

/// Error al exportar subtítulos.
#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum SrtExportError {
    /// El guion no contiene líneas `*SUBTÍTULO*`.
    #[error("el guion no contiene subtítulos (*SUBTÍTULO*)")]
    NoSubtitles,
    /// Timecode inválido.
    #[error(transparent)]
    Timecode(#[from] TimecodeError),
}

/// Opciones del exportador SRT.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SrtExportOptions {
    /// Framerate del guion.
    pub fps: Fps,
    /// Drop-frame.
    pub drop_frame: bool,
    /// Offset en frames.
    pub offset_frames: i64,
    /// Incluye la traducción después del original.
    pub include_translation: bool,
    /// Texto separador entre original y traducción.
    pub language_separator: String,
}

impl Default for SrtExportOptions {
    fn default() -> Self {
        Self {
            fps: Fps::FPS_25,
            drop_frame: false,
            offset_frames: 0,
            include_translation: true,
            language_separator: "\n".to_owned(),
        }
    }
}

/// Convierte todos los subtítulos del guion a SRT.
pub fn export_srt(script: &Script, options: &SrtExportOptions) -> Result<String, SrtExportError> {
    let subtitles = script.subtitles();
    if subtitles.is_empty() {
        return Err(SrtExportError::NoSubtitles);
    }
    let mut output = String::new();
    for (index, subtitle) in subtitles.iter().enumerate() {
        let start = parse_tc(&subtitle.timecode_in, options)?;
        let end = parse_tc(&subtitle.timecode_out, options)?;
        let mut text = subtitle.original.trim().to_owned();
        if options.include_translation && !subtitle.translation.trim().is_empty() {
            if !text.is_empty() {
                text.push_str(&options.language_separator);
            }
            text.push_str(subtitle.translation.trim());
        }
        if text.is_empty() {
            continue;
        }
        output.push_str(&format!("{}\r\n", index + 1));
        output.push_str(&format!(
            "{} --> {}\r\n",
            format_srt_time(start),
            format_srt_time(end)
        ));
        output.push_str(&text.replace('\n', "\r\n"));
        output.push_str("\r\n\r\n");
    }
    if output.is_empty() {
        return Err(SrtExportError::NoSubtitles);
    }
    Ok(output)
}

/// Exporta un único bloque de subtítulo (TC IN/OUT y texto).
pub fn export_subtitle_line(
    timecode_in: &str,
    timecode_out: &str,
    text: &str,
    options: &SrtExportOptions,
) -> Result<String, SrtExportError> {
    let start = parse_tc(timecode_in, options)?;
    let end = parse_tc(timecode_out, options)?;
    Ok(format!(
        "1\r\n{} --> {}\r\n{}\r\n",
        format_srt_time(start),
        format_srt_time(end),
        text.replace('\n', "\r\n")
    ))
}

fn parse_tc(raw: &str, options: &SrtExportOptions) -> Result<Timecode, SrtExportError> {
    let parsed = RawTimecode::parse(raw)
        .ok_or_else(|| TimecodeError::InvalidFormat(raw.to_owned()))?;
    let drop = parsed.drop_frame || options.drop_frame;
    let timecode = parsed.to_timecode_with_drop(options.fps, Some(drop))?;
    Ok(timecode.wrapped_shift(options.offset_frames))
}

fn format_srt_time(timecode: Timecode) -> String {
    let frames = timecode.total_frames();
    let num = i128::from(timecode.fps().numerator());
    let den = i128::from(timecode.fps().denominator());
    let ms = (i128::from(frames) * 1_000 * den) / num;
    let ms = u64::try_from(ms).unwrap_or(0);
    let hours = ms / 3_600_000;
    let minutes = (ms / 60_000) % 60;
    let seconds = (ms / 1_000) % 60;
    let millis = ms % 1_000;
    format!("{hours:02}:{minutes:02}:{seconds:02},{millis:03}")
}

/// Construye un guion mínimo de subtítulos desde pares TC/texto.
pub fn build_subtitle_script(entries: &[(String, String, String)], character: &str) -> String {
    let mut output = String::new();
    for (timecode_in, timecode_out, text) in entries {
        output.push_str(&format!(
            "*{}*\t{} / {} / {}\r\n",
            character, timecode_in, timecode_out, text
        ));
    }
    output
}

/// Utilidad para tests y hojas de cálculo: duración en frames de un subtítulo.
pub fn subtitle_duration_frames(subtitle: &crate::parser::SubtitleParts, fps: Fps) -> Option<i64> {
    let parts = parse_subtitle_text(&format!(
        "{} / {} / {} / {}",
        subtitle.timecode_in, subtitle.timecode_out, subtitle.original, subtitle.translation
    ))?;
    let start = RawTimecode::parse(&parts.timecode_in)?.to_timecode(fps).ok()?;
    let end = RawTimecode::parse(&parts.timecode_out)?.to_timecode(fps).ok()?;
    Some(end.total_frames() - start.total_frames())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::parser::{parse_script, ParseOptions};

    const SCRIPT: &str = "*SUBTÍTULO*\t00:00:01:00 / 00:00:03:13 / Hello / Hola\n*SUBTÍTULO*\t00:00:04:00 / 00:00:06:00 / Bye / Adiós\n";

    #[test]
    fn exports_srt_with_translation() {
        let script = parse_script(SCRIPT, &ParseOptions::default());
        let srt = export_srt(&script, &SrtExportOptions::default()).expect("srt");
        assert!(srt.starts_with("1\r\n00:00:01,000 --> 00:00:03,520\r\nHello\r\nHola\r\n"));
        assert!(srt.contains("2\r\n00:00:04,000 --> 00:00:06,000\r\nBye\r\nAdiós"));
    }

    #[test]
    fn exports_without_translation() {
        let script = parse_script(SCRIPT, &ParseOptions::default());
        let options = SrtExportOptions {
            include_translation: false,
            ..SrtExportOptions::default()
        };
        let srt = export_srt(&script, &options).expect("srt");
        assert!(!srt.contains("Hola"));
    }

    #[test]
    fn rejects_scripts_without_subtitles() {
        let script = parse_script("TAKE #1\n00:00:01\n*A*\tHola\n", &ParseOptions::default());
        assert_eq!(
            export_srt(&script, &SrtExportOptions::default()),
            Err(SrtExportError::NoSubtitles)
        );
    }

    #[test]
    fn applies_offset() {
        let script = parse_script(SCRIPT, &ParseOptions::default());
        let options = SrtExportOptions {
            offset_frames: 25,
            ..SrtExportOptions::default()
        };
        let srt = export_srt(&script, &options).expect("srt");
        assert!(srt.contains("00:00:02,000 --> 00:00:04,520"));
    }
}
