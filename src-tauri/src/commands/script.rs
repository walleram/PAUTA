//! Comandos IPC del guion. La lógica vive en `pauta_core::parser`.

use std::collections::BTreeMap;

use pauta_core::{parse_script, Fps, ParseOptions, Script};
use serde::Serialize;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WarningDto {
    pub line: usize,
    pub kind: String,
    pub message: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScriptSummaryDto {
    pub takes: usize,
    pub characters: BTreeMap<String, usize>,
    pub subtitles: usize,
    pub warnings: Vec<WarningDto>,
    pub can_round_trip: bool,
}

fn parse_fps(raw: Option<String>) -> Result<Fps, String> {
    match raw {
        Some(value) => value.parse::<Fps>().map_err(|error| error.to_string()),
        None => Ok(Fps::FPS_25),
    }
}

#[tauri::command]
pub fn script_parse(
    text: String,
    fps: Option<String>,
    subtitle_names: Option<Vec<String>>,
) -> Result<ScriptSummaryDto, String> {
    let fps = parse_fps(fps)?;
    let mut options = ParseOptions::default();
    options.fps = fps;
    if let Some(names) = subtitle_names {
        if !names.is_empty() {
            options.subtitle_names = names;
        }
    }
    let script: Script = parse_script(&text, &options);
    let warnings = script
        .warnings
        .iter()
        .map(|warning| WarningDto {
            line: warning.line,
            kind: format!("{:?}", warning.kind),
            message: warning.message.clone(),
        })
        .collect();
    Ok(ScriptSummaryDto {
        takes: script.take_count(),
        characters: script.character_take_counts(),
        subtitles: script.subtitles().len(),
        warnings,
        can_round_trip: script.to_text() == text,
    })
}

#[tauri::command]
pub fn script_resync(
    text: String,
    first: usize,
    last: usize,
    new_first: String,
    fps: Option<String>,
) -> Result<String, String> {
    let fps = parse_fps(fps)?;
    let mut options = ParseOptions::default();
    options.fps = fps;
    let mut script = parse_script(&text, &options);
    script
        .resync_takes(first, last, &new_first)
        .map_err(|error| error.to_string())?;
    Ok(script.to_text())
}

#[derive(Debug, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RevisionDto {
    pub text: String,
    pub key: String,
    pub takes: Vec<String>,
}

#[tauri::command]
pub fn script_revision_create(
    text: String,
    key: String,
    duplicate: bool,
    fps: Option<String>,
) -> Result<RevisionDto, String> {
    let fps = parse_fps(fps)?;
    let mut options = ParseOptions::default();
    options.fps = fps;
    let mut script = parse_script(&text, &options);
    let new_key = script
        .create_revision(&key, duplicate)
        .map_err(|error| error.to_string())?;
    Ok(RevisionDto {
        text: script.to_text(),
        key: new_key,
        takes: script.takes.iter().map(|take| take.key()).collect(),
    })
}

#[tauri::command]
pub fn script_revision_remove(
    text: String,
    key: String,
    fps: Option<String>,
) -> Result<RevisionDto, String> {
    let fps = parse_fps(fps)?;
    let mut options = ParseOptions::default();
    options.fps = fps;
    let mut script = parse_script(&text, &options);
    script
        .remove_revision(&key)
        .map_err(|error| error.to_string())?;
    Ok(RevisionDto {
        text: script.to_text(),
        key,
        takes: script.takes.iter().map(|take| take.key()).collect(),
    })
}

#[derive(Debug, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RevisionPairDto {
    pub base: String,
    pub revisions: Vec<String>,
}

#[tauri::command]
pub fn script_revision_pairs(text: String, fps: Option<String>) -> Result<Vec<RevisionPairDto>, String> {
    let fps = parse_fps(fps)?;
    let mut options = ParseOptions::default();
    options.fps = fps;
    let script = parse_script(&text, &options);
    Ok(script
        .revision_pairs()
        .into_iter()
        .map(|(base, revisions)| RevisionPairDto { base, revisions })
        .collect())
}
