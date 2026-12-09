//! Comandos de persistencia `.mr2x` (SQLite) (SPEC §8).

use std::path::{Path, PathBuf};

use pauta_core::{load_project, save_project, StoredProject};
use serde::Serialize;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Mr2xSaveDto {
    pub path: String,
    pub bytes: u64,
}

fn ensure_extension(path: PathBuf) -> PathBuf {
    match path.extension().and_then(|value| value.to_str()) {
        Some(value) if value.eq_ignore_ascii_case("mr2x") => path,
        _ => {
            let mut value = path.into_os_string();
            value.push(".mr2x");
            PathBuf::from(value)
        }
    }
}

#[tauri::command]
pub fn mr2x_save_dialog(default_name: String) -> Result<Option<String>, String> {
    let selected = rfd::FileDialog::new()
        .add_filter("Proyecto PAU◉TA", &["mr2x"])
        .set_file_name(format!("{}.mr2x", sanitize(&default_name)))
        .save_file();
    Ok(selected.map(|path| path.to_string_lossy().into_owned()))
}

#[tauri::command]
pub fn mr2x_open_dialog() -> Result<Option<String>, String> {
    let selected = rfd::FileDialog::new()
        .add_filter("Proyecto PAU◉TA", &["mr2x"])
        .pick_file();
    Ok(selected.map(|path| path.to_string_lossy().into_owned()))
}

#[tauri::command]
pub fn mr2x_save(path: String, project: StoredProject) -> Result<Mr2xSaveDto, String> {
    let target = ensure_extension(PathBuf::from(&path));
    save_project(&target, &project).map_err(|error| error.to_string())?;
    let bytes = std::fs::metadata(&target)
        .map(|metadata| metadata.len())
        .unwrap_or(0);
    Ok(Mr2xSaveDto {
        path: target.to_string_lossy().into_owned(),
        bytes,
    })
}

#[tauri::command]
pub fn mr2x_load(path: String) -> Result<StoredProject, String> {
    load_project(Path::new(&path)).map_err(|error| error.to_string())
}

#[tauri::command]
pub fn mr2x_is_project(path: String) -> bool {
    pauta_core::is_mr2x(Path::new(&path))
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extension_is_added_once() {
        assert_eq!(
            ensure_extension(PathBuf::from("/tmp/demo")),
            PathBuf::from("/tmp/demo.mr2x")
        );
        assert_eq!(
            ensure_extension(PathBuf::from("/tmp/demo.MR2X")),
            PathBuf::from("/tmp/demo.MR2X")
        );
    }

    #[test]
    fn sanitizes_names() {
        assert_eq!(sanitize("A/B"), "A_B");
        assert_eq!(sanitize(".."), "PROYECTO");
    }
}
