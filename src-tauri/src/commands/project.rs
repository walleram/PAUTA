//! Comandos de proyecto y carga de guiones legacy.
//!
//! Los proyectos PAU◉TA se guardan como archivos `.PTA` (JSON UTF-8) en la
//! carpeta que elija el usuario. Los guiones legacy se pueden abrir desde
//! `.mr2`, `.rtf`, `.txt` o `.srt`; para `.mr2` se resuelve el RTF asociado y
//! se convierte a texto plano conservando saltos, tabuladores y personajes.

use std::fs;
use std::path::{Path, PathBuf};

use pauta_core::{decode_cp1252, decode_legacy, sanitize_script_text};
use serde::Serialize;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScriptFileDto {
    pub path: String,
    pub name: String,
    pub title: String,
    pub text: String,
    pub kind: String,
}

fn sanitize_file_name(name: &str) -> String {
    let cleaned: String = name
        .chars()
        .map(|ch| match ch {
            '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => '_',
            _ => ch,
        })
        .collect();
    let trimmed = cleaned.trim().trim_matches('.');
    if trimmed.is_empty() {
        "PROYECTO".to_owned()
    } else {
        trimmed.to_owned()
    }
}

fn ensure_pta(path: PathBuf) -> PathBuf {
    let has_extension = path
        .extension()
        .and_then(|value| value.to_str())
        .is_some_and(|value| value.eq_ignore_ascii_case("pta"));
    if has_extension {
        return path;
    }
    let mut name = path.into_os_string();
    name.push(".PTA");
    PathBuf::from(name)
}

#[tauri::command]
pub fn project_save_dialog(default_name: String) -> Result<Option<String>, String> {
    let file_name = format!("{}.PTA", sanitize_file_name(&default_name));
    let selected = rfd::FileDialog::new()
        .add_filter("Proyecto PAU◉TA", &["mr2x", "MR2X", "PTA", "pta"])
        .set_file_name(&file_name)
        .save_file();
    Ok(selected.map(|path| path.to_string_lossy().into_owned()))
}

#[tauri::command]
pub fn project_open_dialog() -> Result<Option<String>, String> {
    let selected = rfd::FileDialog::new()
        .add_filter("Proyecto PAU◉TA o guion MR2", &["mr2x", "MR2X", "PTA", "pta", "mr2", "MR2", "rtf", "txt", "srt"])
        .add_filter("Proyecto PAU◉TA", &["mr2x", "MR2X", "PTA", "pta"])
        .add_filter("Proyecto MR2", &["mr2", "MR2"])
        .add_filter("Texto / RTF", &["rtf", "txt", "srt"])
        .pick_file();
    Ok(selected.map(|path| path.to_string_lossy().into_owned()))
}

#[tauri::command]
pub fn script_load_path(path: String) -> Result<ScriptFileDto, String> {
    load_script_path(Path::new(&path))
}

#[tauri::command]
pub fn script_open_dialog() -> Result<Option<ScriptFileDto>, String> {
    let selected = rfd::FileDialog::new()
        .add_filter("Guiones PAU◉TA / MR2", &["mr2", "rtf", "txt", "srt"])
        .add_filter("Proyecto MR2", &["mr2"])
        .add_filter("Texto enriquecido", &["rtf"])
        .add_filter("Texto plano", &["txt"])
        .pick_file();
    match selected {
        Some(path) => load_script_path(&path).map(Some),
        None => Ok(None),
    }
}

#[tauri::command]
pub fn project_write(path: String, content: String) -> Result<String, String> {
    let target = ensure_pta(PathBuf::from(path));
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(|error| format!("no se pudo crear la carpeta: {error}"))?;
    }
    if target.is_file() {
        let mut backup = target.as_os_str().to_owned();
        backup.push(".bak");
        fs::copy(&target, PathBuf::from(backup))
            .map_err(|error| format!("no se pudo crear el backup .bak: {error}"))?;
    }
    fs::write(&target, content.as_bytes())
        .map_err(|error| format!("no se pudo guardar el proyecto: {error}"))?;
    Ok(target.to_string_lossy().into_owned())
}

#[tauri::command]
pub fn project_read(path: String) -> Result<String, String> {
    let bytes = fs::read(&path).map_err(|error| format!("no se pudo abrir el proyecto: {error}"))?;
    decode_legacy(&bytes)
        .map(|decoded| decoded.text)
        .map_err(|error| format!("codificación no válida: {error}"))
}

fn load_script_path(path: &Path) -> Result<ScriptFileDto, String> {
    let extension = path
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();
    let file_name = path
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or("guion")
        .to_owned();
    let stem = path
        .file_stem()
        .and_then(|value| value.to_str())
        .unwrap_or("GUION")
        .to_owned();

    if extension == "mr2" {
        let bytes = fs::read(path).map_err(|error| format!("no se pudo leer el .mr2: {error}"))?;
        let metadata = decode_legacy(&bytes)
            .map(|decoded| sanitize_script_text(&decoded.text))
            .map_err(|error| format!("codificación no válida en .mr2: {error}"))?;
        let title = first_quoted_line(&metadata).unwrap_or_else(|| stem.clone());
        let text_path = resolve_mr2_text_path(path, &metadata)
            .ok_or_else(|| "no se encontró el texto RTF asociado al proyecto .mr2".to_owned())?;
        let mut dto = load_script_path(&text_path)?;
        dto.path = path.to_string_lossy().into_owned();
        dto.name = file_name;
        dto.title = title;
        dto.kind = "mr2".to_owned();
        return Ok(dto);
    }

    let bytes = fs::read(path).map_err(|error| format!("no se pudo leer el guion: {error}"))?;
    let (text, kind) = if extension == "rtf" {
        (sanitize_script_text(&rtf_to_text(&bytes)), "rtf".to_owned())
    } else {
        let decoded = decode_legacy(&bytes)
            .map(|decoded| sanitize_script_text(&decoded.text))
            .map_err(|error| format!("codificación no válida: {error}"))?;
        (decoded, "text".to_owned())
    };

    Ok(ScriptFileDto {
        path: path.to_string_lossy().into_owned(),
        name: file_name,
        title: stem,
        text,
        kind,
    })
}

fn first_quoted_line(text: &str) -> Option<String> {
    for line in text.lines() {
        let trimmed = line.trim();
        if trimmed.len() >= 2 && trimmed.starts_with('"') && trimmed.ends_with('"') {
            return Some(trimmed[1..trimmed.len() - 1].to_owned());
        }
    }
    None
}

fn quoted_values(text: &str) -> Vec<String> {
    text.lines()
        .filter_map(|line| {
            let trimmed = line.trim();
            if trimmed.len() >= 2 && trimmed.starts_with('"') && trimmed.ends_with('"') {
                Some(trimmed[1..trimmed.len() - 1].to_owned())
            } else {
                None
            }
        })
        .collect()
}

fn resolve_mr2_text_path(project_path: &Path, metadata: &str) -> Option<PathBuf> {
    let values = quoted_values(metadata);
    let raw_text_path = values.get(2)?;
    let file_name = raw_text_path
        .rsplit(['\\', '/'])
        .next()
        .filter(|value| !value.is_empty())?;
    let project_dir = project_path.parent()?;
    let mut directories = vec![project_dir.to_path_buf()];
    if let Some(parent) = project_dir.parent() {
        directories.push(parent.to_path_buf());
        if let Some(grandparent) = parent.parent() {
            directories.push(grandparent.to_path_buf());
        }
    }
    for directory in directories {
        let candidate = directory.join(file_name);
        if candidate.is_file() {
            return Some(candidate);
        }
    }
    None
}

fn find_matching_brace(bytes: &[u8], open: usize) -> usize {
    let mut depth = 0usize;
    let mut index = open;
    while index < bytes.len() {
        match bytes[index] {
            b'{' => depth += 1,
            b'}' => {
                depth = depth.saturating_sub(1);
                if depth == 0 {
                    return index;
                }
            }
            b'\\' => {
                index += 1;
            }
            _ => {}
        }
        index += 1;
    }
    bytes.len().saturating_sub(1)
}

fn strip_rtf_destinations(input: &[u8]) -> Vec<u8> {
    const SKIPPED: &[&[u8]] = &[
        b"fonttbl",
        b"colortbl",
        b"stylesheet",
        b"info",
        b"pict",
        b"object",
        b"header",
        b"footer",
        b"footnote",
        b"annotation",
        b"field",
        b"listtable",
        b"listoverridetable",
        b"rsidtbl",
        b"generator",
        b"xmlnstbl",
        b"themedata",
        b"colorschememapping",
        b"latentstyles",
        b"datastore",
    ];
    let mut output = Vec::with_capacity(input.len());
    let mut index = 0usize;
    while index < input.len() {
        if input[index] == b'{' {
            let mut cursor = index + 1;
            while cursor < input.len() && input[cursor].is_ascii_whitespace() {
                cursor += 1;
            }
            if cursor < input.len() && input[cursor] == b'\\' {
                cursor += 1;
                if cursor < input.len() && input[cursor] == b'*' {
                    index = find_matching_brace(input, index) + 1;
                    continue;
                }
                let start = cursor;
                while cursor < input.len() && input[cursor].is_ascii_alphabetic() {
                    cursor += 1;
                }
                let word = &input[start..cursor];
                if SKIPPED.iter().any(|candidate| *candidate == word) {
                    index = find_matching_brace(input, index) + 1;
                    continue;
                }
            }
        }
        output.push(input[index]);
        index += 1;
    }
    output
}

/// Convierte RTF a texto plano conservando párrafos y tabuladores.
fn rtf_to_text(bytes: &[u8]) -> String {
    let input = strip_rtf_destinations(bytes);
    let mut output = String::with_capacity(input.len() / 2);
    let mut index = 0usize;

    while index < input.len() {
        let byte = input[index];
        match byte {
            b'{' | b'}' => {
                index += 1;
            }
            b'\r' | b'\n' => {
                index += 1;
            }
            b'\\' => {
                index += 1;
                if index >= input.len() {
                    break;
                }
                let control = input[index];
                match control {
                    b'\\' | b'{' | b'}' => {
                        output.push(control as char);
                        index += 1;
                    }
                    b'\'' => {
                        if index + 2 < input.len() {
                            let hex = String::from_utf8_lossy(&input[index + 1..index + 3]);
                            if let Ok(value) = u8::from_str_radix(&hex, 16) {
                                output.push_str(&decode_cp1252(&[value]));
                            }
                            index += 3;
                        } else {
                            index += 1;
                        }
                    }
                    b'u' => {
                        index += 1;
                        let mut negative = false;
                        if index < input.len() && input[index] == b'-' {
                            negative = true;
                            index += 1;
                        }
                        let start = index;
                        while index < input.len() && input[index].is_ascii_digit() {
                            index += 1;
                        }
                        let digits = String::from_utf8_lossy(&input[start..index]);
                        if let Ok(mut value) = digits.parse::<i32>() {
                            if negative {
                                value += 65_536;
                            }
                            if let Some(character) = char::from_u32(value as u32) {
                                output.push(character);
                            }
                        }
                        if index < input.len() && input[index] == b'?' {
                            index += 1;
                        }
                    }
                    b'~' => {
                        output.push(' ');
                        index += 1;
                    }
                    b'_' => {
                        output.push('-');
                        index += 1;
                    }
                    b'-' => {
                        index += 1;
                    }
                    b'*' => {
                        index += 1;
                    }
                    _ if control.is_ascii_alphabetic() => {
                        let start = index;
                        while index < input.len() && input[index].is_ascii_alphabetic() {
                            index += 1;
                        }
                        let word = &input[start..index];
                        if index < input.len() && (input[index] == b'-' || input[index].is_ascii_digit()) {
                            while index < input.len()
                                && (input[index] == b'-' || input[index].is_ascii_digit())
                            {
                                index += 1;
                            }
                        }
                        if index < input.len() && input[index] == b' ' {
                            index += 1;
                        }
                        match word {
                            b"par" | b"line" | b"sect" | b"page" => output.push('\n'),
                            b"tab" | b"cell" => output.push('\t'),
                            b"row" => output.push('\n'),
                            b"emdash" => output.push('—'),
                            b"endash" => output.push('–'),
                            b"lquote" => output.push('‘'),
                            b"rquote" => output.push('’'),
                            b"ldblquote" => output.push('“'),
                            b"rdblquote" => output.push('”'),
                            b"bullet" => output.push('•'),
                            b"nbsp" => output.push(' '),
                            _ => {}
                        }
                    }
                    _ => {
                        index += 1;
                    }
                }
            }
            _ => {
                if byte.is_ascii() {
                    output.push(byte as char);
                } else {
                    output.push_str(&decode_cp1252(&[byte]));
                }
                index += 1;
            }
        }
    }

    let normalized = sanitize_script_text(&output);
    let mut lines: Vec<&str> = normalized.split('\n').map(str::trim_end).collect();
    while lines.last().is_some_and(|line| line.is_empty()) {
        lines.pop();
    }
    lines.join("\n")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rtf_keeps_takes_tabs_and_accents() {
        let rtf = br"{\rtf1\ansi\ansicpg1252{\fonttbl{\f0 Arial;}}\f0\fs20 TAKE #1\par 00:00:10\par *MARTA*\tab Hola, \'bfqu\'e9 tal?\par}";
        let text = rtf_to_text(rtf);
        assert!(text.contains("TAKE #1"));
        assert!(text.contains("00:00:10"));
        assert!(text.contains("*MARTA*\tHola, ¿qué tal?"));
    }

    #[test]
    fn mr2_metadata_resolves_text_file() {
        let metadata = "\"DEMO\"\r\n\"C:\\\\PROYECTO\\\\\"\r\n\"C:\\\\PROYECTO\\\\DEMO TEXTO.rtf\"\r\n";
        assert_eq!(first_quoted_line(metadata).as_deref(), Some("DEMO"));
        assert_eq!(quoted_values(metadata).get(2).map(String::as_str), Some("C:\\\\PROYECTO\\\\DEMO TEXTO.rtf"));
    }

    #[test]
    fn pta_extension_is_added_once() {
        assert_eq!(ensure_pta(PathBuf::from("/tmp/demo")), PathBuf::from("/tmp/demo.PTA"));
        assert_eq!(ensure_pta(PathBuf::from("/tmp/demo.PTA")), PathBuf::from("/tmp/demo.PTA"));
        assert_eq!(ensure_pta(PathBuf::from("/tmp/demo.pta")), PathBuf::from("/tmp/demo.pta"));
    }


    #[test]
    fn pta_write_read_roundtrip() {
        let path = std::env::temp_dir().join(format!("pauta-audit-{}.PTA", std::process::id()));
        let content = r#"{"format":"PAU◉TA-PROJECT","version":1,"script":"TAKE #1\n00:00:10\n*MARTA*\tHola."}"#;
        let written = project_write(path.to_string_lossy().into_owned(), content.to_owned()).expect("write");
        let read = project_read(written.clone()).expect("read");
        assert_eq!(read, content);
        let _ = std::fs::remove_file(written);
    }

    fn examples_root() -> PathBuf {
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../_referencia_original/Ejemplos")
    }

    #[test]
    fn loads_heartland_mr2_example() {
        let path = examples_root().join("HEARTLAND 1401 PREPAU").join("HEARTLAND 1401 PREPAU.mr2");
        let dto = load_script_path(&path).expect("cargar HEARTLAND");
        assert!(dto.text.contains("TAKE #1"), "texto: {}", &dto.text[..dto.text.len().min(200)]);
        assert!(dto.text.contains("*AMY*"), "faltan personajes");
        assert!(dto.text.contains("\t"));
        assert_eq!(dto.kind, "mr2");
    }

    #[test]
    fn loads_golden_axe_mr2_example() {
        let path = examples_root()
            .join("GOLDEN AXE_S1_E01")
            .join("GOLDEN AXE 101 PRE")
            .join("GOLDEN AXE 101 PRE..mr2");
        let dto = load_script_path(&path).expect("cargar GOLDEN AXE");
        assert!(dto.text.contains("TAKE #1"), "texto: {}", &dto.text[..dto.text.len().min(200)]);
        assert!(dto.text.contains("*"), "faltan personajes");
        assert_eq!(dto.kind, "mr2");
    }

    #[test]
    fn golden_rtf_loads_all_takes_without_control_characters() {
        let path = examples_root()
            .join("GOLDEN AXE_S1_E01")
            .join("GOLDEN AXE 101 PRE")
            .join("GOLDEN AXE 101 PRE. TEXTO.rtf");
        let bytes = std::fs::read(&path).expect("leer rtf");
        let text = sanitize_script_text(&rtf_to_text(&bytes));
        assert!(text.contains("TAKE #3"));
        assert!(text.contains("TAKE #57"));
        assert!(!text.contains('\u{0000}'), "el texto conserva un NUL");
        for ch in text.chars() {
            assert!(
                !ch.is_control() || ch == '\n' || ch == '\t',
                "control inesperado U+{:04X}",
                ch as u32
            );
        }
        let script = pauta_core::parse_script(&text, &pauta_core::ParseOptions::default());
        assert_eq!(script.take_count(), 57);
        assert!(script.takes.iter().all(|take| take.timecode.is_none()));
    }
}
