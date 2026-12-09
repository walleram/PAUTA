//! Comandos de archivos legacy de MR2: `settings`, bancos `1`/`2`, `macros` y
//! `Actores.txt` (SPEC §7).
//!
//! Leen y escriben en ISO-8859-1/CP1252, conservan slots desconocidos y crean un
//! `.bak` antes de sobrescribir.

use std::fs;
use std::path::{Path, PathBuf};

use pauta_core::{ActorList, LegacySettings, MacroBank, MacroList};
use serde::Serialize;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LegacyFileDto {
    pub path: String,
    pub kind: String,
    pub content: String,
    pub canonical: bool,
    pub slots: usize,
}

#[tauri::command]
pub fn legacy_open_dialog(kind: String) -> Result<Option<LegacyFileDto>, String> {
    let (filter, extensions) = filter_for(&kind)?;
    let dialog = rfd::FileDialog::new();
    let dialog = if extensions.is_empty() {
        dialog
    } else {
        dialog.add_filter(filter, &extensions)
    };
    let selected = dialog.pick_file();
    let Some(path) = selected else {
        return Ok(None);
    };
    let bytes = fs::read(&path).map_err(|error| format!("no se pudo leer el archivo: {error}"))?;
    let dto = parse_legacy(&kind, &path, &bytes)?;
    Ok(Some(dto))
}

#[tauri::command]
pub fn legacy_open_path(kind: String, path: String) -> Result<LegacyFileDto, String> {
    let path = PathBuf::from(path);
    let bytes = fs::read(&path).map_err(|error| format!("no se pudo leer el archivo: {error}"))?;
    parse_legacy(&kind, &path, &bytes)
}

#[tauri::command]
pub fn legacy_save_dialog(kind: String, content: String) -> Result<Option<String>, String> {
    let (filter, extensions) = filter_for(&kind)?;
    let default_name = default_name(&kind);
    let dialog = rfd::FileDialog::new();
    let dialog = if extensions.is_empty() {
        dialog
    } else {
        dialog.add_filter(filter, &extensions)
    };
    let selected = dialog.set_file_name(default_name).save_file();
    let Some(path) = selected else {
        return Ok(None);
    };
    write_legacy(&kind, &path, &content)?;
    Ok(Some(path.to_string_lossy().into_owned()))
}

#[tauri::command]
pub fn legacy_save_path(kind: String, path: String, content: String) -> Result<String, String> {
    let path = PathBuf::from(&path);
    write_legacy(&kind, &path, &content)?;
    Ok(path.to_string_lossy().into_owned())
}

fn parse_legacy(kind: &str, path: &Path, bytes: &[u8]) -> Result<LegacyFileDto, String> {
    match kind {
        "settings" => {
            let settings =
                LegacySettings::from_bytes(bytes).map_err(|error| error.to_string())?;
            Ok(LegacyFileDto {
                path: path.to_string_lossy().into_owned(),
                kind: kind.to_owned(),
                content: settings.to_text(),
                canonical: settings.is_canonical(),
                slots: settings.len(),
            })
        }
        "bank1" | "bank2" => {
            let bank = MacroBank::from_bytes(bytes).map_err(|error| error.to_string())?;
            Ok(LegacyFileDto {
                path: path.to_string_lossy().into_owned(),
                kind: kind.to_owned(),
                content: bank.to_text(),
                canonical: bank.is_canonical(),
                slots: bank.len(),
            })
        }
        "macros" => {
            let macros = MacroList::from_bytes(bytes).map_err(|error| error.to_string())?;
            Ok(LegacyFileDto {
                path: path.to_string_lossy().into_owned(),
                kind: kind.to_owned(),
                content: macros.to_text(),
                canonical: macros.is_canonical(),
                slots: macros.len(),
            })
        }
        "actors" => {
            let decoded = pauta_core::decode_legacy(bytes)
                .map_err(|error| error.to_string())?
                .text;
            let actors = ActorList::parse(&decoded);
            Ok(LegacyFileDto {
                path: path.to_string_lossy().into_owned(),
                kind: kind.to_owned(),
                content: actors.to_text(),
                canonical: true,
                slots: actors.len(),
            })
        }
        other => Err(format!("tipo de archivo legacy desconocido: {other}")),
    }
}

fn write_legacy(kind: &str, path: &Path, content: &str) -> Result<(), String> {
    let bytes = match kind {
        "settings" => LegacySettings::parse(content)
            .map_err(|error| error.to_string())?
            .to_bytes()
            .map_err(|error| error.to_string())?,
        "bank1" | "bank2" => MacroBank::parse(content)
            .map_err(|error| error.to_string())?
            .to_bytes()
            .map_err(|error| error.to_string())?,
        "macros" => MacroList::parse(content)
            .map_err(|error| error.to_string())?
            .to_bytes()
            .map_err(|error| error.to_string())?,
        "actors" => {
            let list = ActorList::parse(content);
            list.to_bytes()
                .map_err(|error| error.to_string())?
        }
        other => return Err(format!("tipo de archivo legacy desconocido: {other}")),
    };
    if let Some(parent) = path.parent() {
        if !parent.as_os_str().is_empty() {
            fs::create_dir_all(parent).map_err(|error| format!("no se pudo crear la carpeta: {error}"))?;
        }
    }
    if path.is_file() {
        let mut backup = path.as_os_str().to_owned();
        backup.push(".bak");
        fs::copy(path, PathBuf::from(backup))
            .map_err(|error| format!("no se pudo crear el backup: {error}"))?;
    }
    fs::write(path, bytes).map_err(|error| format!("no se pudo guardar el archivo: {error}"))?;
    Ok(())
}

fn filter_for(kind: &str) -> Result<(&'static str, Vec<&'static str>), String> {
    match kind {
        "settings" => Ok(("Configuración MR2", Vec::new())),
        "bank1" | "bank2" => Ok(("Banco de ajuste MR2", Vec::new())),
        "macros" => Ok(("Macros MR2", Vec::new())),
        "actors" => Ok(("Actores MR2", vec!["txt"])),
        other => Err(format!("tipo de archivo legacy desconocido: {other}")),
    }
}

fn default_name(kind: &str) -> &'static str {
    match kind {
        "settings" => "settings",
        "bank1" => "1",
        "bank2" => "2",
        "macros" => "macros",
        _ => "Actores.txt",
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn filters_are_known() {
        assert!(filter_for("settings").is_ok());
        assert!(filter_for("bank1").is_ok());
        assert!(filter_for("actors").is_ok());
        assert!(filter_for("otro").is_err());
    }

    #[test]
    fn writes_and_reads_legacy_settings_with_backup() {
        let path = std::env::temp_dir().join(format!("pauta-settings-{}", std::process::id()));
        let _ = fs::remove_file(&path);
        let content = "25\r\n5\r\n";
        write_legacy("settings", &path, content).expect("write");
        write_legacy("settings", &path, content).expect("write2");
        let bytes = fs::read(&path).expect("read");
        let dto = parse_legacy("settings", &path, &bytes).expect("parse");
        assert_eq!(dto.slots, 2);
        let backup = PathBuf::from(format!("{}.bak", path.display()));
        assert!(backup.is_file());
        let _ = fs::remove_file(&path);
        let _ = fs::remove_file(&backup);
    }
}

#[derive(Debug, Clone, serde::Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct LegacyProjectRequest {
    pub title: String,
    #[serde(default)]
    pub script: String,
    #[serde(default)]
    pub settings: Option<String>,
    #[serde(default)]
    pub macros: Option<String>,
    #[serde(default)]
    pub bank1: Option<String>,
    #[serde(default)]
    pub bank2: Option<String>,
    #[serde(default)]
    pub actors: Option<String>,
    #[serde(default)]
    pub date: String,
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LegacyProjectDto {
    pub directory: String,
    pub project_file: String,
    pub text_file: String,
}

/// Exporta un proyecto en formato MR2 clásico: `.mr2` + `TEXTO.rtf` y, si se
/// facilitan, `settings`, bancos, `macros` y `Actores.txt`.
#[tauri::command]
pub fn legacy_project_save(request: LegacyProjectRequest) -> Result<Option<LegacyProjectDto>, String> {
    let Some(directory) = rfd::FileDialog::new().pick_folder() else {
        return Ok(None);
    };
    let title = sanitize(&request.title);
    let project_dir = directory.join(&title);
    fs::create_dir_all(&project_dir)
        .map_err(|error| format!("no se pudo crear la carpeta del proyecto: {error}"))?;

    let text_name = format!("{title} TEXTO.rtf");
    let text_path = project_dir.join(&text_name);
    let script = pauta_core::parse_script(&request.script, &pauta_core::ParseOptions::default());
    let rtf = pauta_core::export_rtf(&script);
    fs::write(&text_path, rtf.as_bytes())
        .map_err(|error| format!("no se pudo escribir el texto: {error}"))?;

    let project_path = project_dir.join(format!("{title}.mr2"));
    let text_path_text = text_path.to_string_lossy().replace('/', "\\");
    let project_dir_text = project_dir.to_string_lossy().replace('/', "\\");
    let date = if request.date.trim().is_empty() {
        "01-01-26".to_owned()
    } else {
        request.date.clone()
    };
    let metadata = format!(
        "\"{}\"\r\n\"{}\"\r\n\"{}\"\r\n\"\"\r\n\"0\"\r\n\"0\"\r\n\"0\"\r\n\"0\"\r\n\"0\"\r\n\"68 / 15 / 193 / 20 / 24 / {}\"\r\n\"0\"\r\n",
        title, project_dir_text, text_path_text, date
    );
    let bytes = pauta_core::encode_cp1252(&metadata)
        .map_err(|error| format!("el título no se puede codificar en CP1252: {error}"))?;
    fs::write(&project_path, bytes)
        .map_err(|error| format!("no se pudo escribir el .mr2: {error}"))?;

    if let Some(settings) = request.settings {
        write_legacy("settings", &project_dir.join("settings"), &settings)?;
    }
    if let Some(macros) = request.macros {
        write_legacy("macros", &project_dir.join("macros"), &macros)?;
    }
    if let Some(bank) = request.bank1 {
        write_legacy("bank1", &project_dir.join("1"), &bank)?;
    }
    if let Some(bank) = request.bank2 {
        write_legacy("bank2", &project_dir.join("2"), &bank)?;
    }
    if let Some(actors) = request.actors {
        write_legacy("actors", &project_dir.join("Actores.txt"), &actors)?;
    }
    Ok(Some(LegacyProjectDto {
        directory: project_dir.to_string_lossy().into_owned(),
        project_file: project_path.to_string_lossy().into_owned(),
        text_file: text_path.to_string_lossy().into_owned(),
    }))
}

fn sanitize(name: &str) -> String {
    let cleaned: String = name
        .chars()
        .map(|character| match character {
            '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => '_',
            _ => character,
        })
        .collect();
    let trimmed = cleaned.trim().trim_matches('.');
    if trimmed.is_empty() {
        "PROYECTO".to_owned()
    } else {
        trimmed.to_owned()
    }
}
