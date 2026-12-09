//! Comandos de sistema y diagnóstico.

use serde::Serialize;
use tauri::State;

use crate::state::AppState;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInfoDto {
    pub name: &'static str,
    pub version: &'static str,
    pub spec_version: &'static str,
    pub tauri_version: &'static str,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectInfoDto {
    pub title: Option<String>,
    pub path: Option<String>,
}

#[tauri::command]
pub fn app_info() -> AppInfoDto {
    AppInfoDto {
        name: "PAU◉TA",
        version: env!("CARGO_PKG_VERSION"),
        spec_version: pauta_core::SPEC_VERSION,
        tauri_version: "2",
    }
}

#[tauri::command]
pub fn take_pending_open(state: State<'_, AppState>) -> Option<String> {
    state
        .pending_open
        .lock()
        .ok()
        .and_then(|mut pending| pending.take())
        .map(|path| path.to_string_lossy().into_owned())
}

#[tauri::command]
pub fn project_info(state: State<'_, AppState>) -> Result<ProjectInfoDto, String> {
    let path = state
        .project_path
        .lock()
        .map_err(|_| "estado del proyecto bloqueado".to_owned())?
        .clone();
    let title = path
        .as_ref()
        .and_then(|value| value.file_stem())
        .and_then(|value| value.to_str())
        .map(str::to_owned);
    Ok(ProjectInfoDto {
        title,
        path: path.map(|value| value.to_string_lossy().into_owned()),
    })
}
