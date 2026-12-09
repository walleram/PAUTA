//! Comandos IPC de `settings` legacy.

use serde::Serialize;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SettingsDto {
    pub slots: usize,
    pub canonical: bool,
    pub seconds_step: i64,
    pub minutes_step: i64,
    pub backup_interval_seconds: i64,
    pub graph_lines: i64,
    pub takes_per_hour: i64,
    pub takes_per_hour_banda_aparte: i64,
    pub dubcard_actors: i64,
    pub max_character_length: i64,
    pub subtitles: Vec<String>,
    pub office_header: String,
}

#[tauri::command]
pub fn settings_parse(content: String) -> Result<SettingsDto, String> {
    let settings =
        pauta_core::LegacySettings::parse(&content).map_err(|error| error.to_string())?;
    Ok(SettingsDto {
        slots: settings.len(),
        canonical: settings.is_canonical(),
        seconds_step: settings.seconds_step(),
        minutes_step: settings.minutes_step(),
        backup_interval_seconds: settings.backup_interval_seconds(),
        graph_lines: settings.graph_lines(),
        takes_per_hour: settings.takes_per_hour(),
        takes_per_hour_banda_aparte: settings.takes_per_hour_banda_aparte(),
        dubcard_actors: settings.dubcard_actors(),
        max_character_length: settings.max_character_length(),
        subtitles: settings.subtitle_names(),
        office_header: settings.office_header().to_owned(),
    })
}
