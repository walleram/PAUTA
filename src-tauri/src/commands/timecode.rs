//! Comandos IPC de timecode. La lógica vive en `pauta_core::timecode`.

use pauta_core::{Fps, RawTimecode, Timecode, TimecodeOffset};
use serde::Serialize;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TimecodeDto {
    pub formatted: String,
    pub formatted_seconds: String,
    pub total_frames: i64,
    pub fps: String,
    pub drop_frame: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ResyncDto {
    pub offset_frames: i64,
    pub values: Vec<String>,
}

fn parse_fps(raw: Option<String>) -> Result<Fps, String> {
    match raw {
        Some(value) => value.parse::<Fps>().map_err(|error| error.to_string()),
        None => Ok(Fps::FPS_25),
    }
}

fn parse_timecode(
    value: &str,
    fps: Fps,
    drop_frame: Option<bool>,
) -> Result<Timecode, String> {
    let raw = RawTimecode::parse(value).ok_or_else(|| format!("timecode inválido: {value}"))?;
    raw.to_timecode_with_drop(fps, drop_frame)
        .map_err(|error| error.to_string())
}

fn dto(timecode: Timecode) -> TimecodeDto {
    TimecodeDto {
        formatted: timecode.format(),
        formatted_seconds: timecode.format_seconds(),
        total_frames: timecode.total_frames(),
        fps: timecode.fps().canonical_name(),
        drop_frame: timecode.is_drop_frame(),
    }
}

#[tauri::command]
pub fn timecode_parse(
    value: String,
    fps: Option<String>,
    drop_frame: Option<bool>,
) -> Result<TimecodeDto, String> {
    let fps = parse_fps(fps)?;
    parse_timecode(&value, fps, drop_frame).map(dto)
}

#[tauri::command]
pub fn timecode_format(
    total_frames: i64,
    fps: Option<String>,
    drop_frame: bool,
) -> Result<String, String> {
    let fps = parse_fps(fps)?;
    Timecode::from_total_frames(total_frames, fps, drop_frame)
        .map(|timecode| timecode.format())
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn timecode_apply_offset(
    value: String,
    fps: Option<String>,
    drop_frame: bool,
    offset_frames: i64,
) -> Result<TimecodeDto, String> {
    let fps = parse_fps(fps)?;
    let timecode = parse_timecode(&value, fps, Some(drop_frame))?;
    let offset = TimecodeOffset::from_frames(offset_frames);
    Ok(dto(offset.apply(timecode)))
}

#[tauri::command]
pub fn timecode_resync(
    values: Vec<String>,
    first: usize,
    last: usize,
    new_first: String,
    fps: Option<String>,
    drop_frame: bool,
) -> Result<ResyncDto, String> {
    let fps = parse_fps(fps)?;
    let mut timecodes = Vec::with_capacity(values.len());
    for value in &values {
        timecodes.push(parse_timecode(value, fps, Some(drop_frame))?);
    }
    let new_timecode = parse_timecode(&new_first, fps, Some(drop_frame))?;
    let offset = pauta_core::timecode::resync_range(&mut timecodes, first, last, new_timecode)
        .map_err(|error| error.to_string())?;
    Ok(ResyncDto {
        offset_frames: offset.frames(),
        values: timecodes.iter().map(|timecode| timecode.format()).collect(),
    })
}
