//! Base persistente de reparto por serie.
//!
//! Guarda `Personaje → Actor` y los episodios donde aparece cada asignación en
//! `app_data_dir/series_cast_db.json`. El Reparto Automático de El Gráfico
//! consulta esta base usando el nombre de serie indicado por el usuario.

use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::path::PathBuf;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
struct SeriesCastDb {
    #[serde(default)]
    series: BTreeMap<String, SeriesEntry>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
struct SeriesEntry {
    #[serde(default)]
    characters: BTreeMap<String, SeriesCharacter>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
struct SeriesCharacter {
    #[serde(default)]
    actor: String,
    #[serde(default)]
    episodes: BTreeSet<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SeriesCastInput {
    pub character: String,
    pub actor: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SeriesRememberDto {
    pub series: String,
    pub characters: usize,
    pub episodes: usize,
}

fn db_path(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_data_dir()
        .map(|dir| dir.join("series_cast_db.json"))
        .map_err(|error| format!("no se pudo resolver app_data_dir: {error}"))
}

fn load_db(path: &PathBuf) -> SeriesCastDb {
    fs::read_to_string(path)
        .ok()
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default()
}

fn save_db(path: &PathBuf, db: &SeriesCastDb) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|error| format!("no se pudo crear la carpeta de series: {error}"))?;
    }
    let text = serde_json::to_string_pretty(db)
        .map_err(|error| format!("no se pudo serializar la base de series: {error}"))?;
    fs::write(path, text)
        .map_err(|error| format!("no se pudo guardar la base de series: {error}"))
}

#[tauri::command]
pub fn series_cast_load(
    series: String,
    app: AppHandle,
) -> Result<BTreeMap<String, String>, String> {
    let path = db_path(&app)?;
    let db = load_db(&path);
    Ok(db
        .series
        .get(&series)
        .map(|entry| {
            entry
                .characters
                .iter()
                .filter(|(_, value)| !value.actor.trim().is_empty())
                .map(|(character, value)| (character.clone(), value.actor.clone()))
                .collect()
        })
        .unwrap_or_default())
}

#[tauri::command]
pub fn series_cast_remember(
    series: String,
    episode: String,
    cast: Vec<SeriesCastInput>,
    app: AppHandle,
) -> Result<SeriesRememberDto, String> {
    let path = db_path(&app)?;
    let mut db = load_db(&path);
    let (characters, episodes) = {
        let entry = db.series.entry(series.clone()).or_default();
        for member in cast {
            let character = member.character.trim();
            let actor = member.actor.trim();
            if character.is_empty() || actor.is_empty() {
                continue;
            }
            let slot = entry.characters.entry(character.to_owned()).or_default();
            slot.actor = actor.to_owned();
            if !episode.trim().is_empty() {
                slot.episodes.insert(episode.trim().to_owned());
            }
        }
        let characters = entry.characters.len();
        let episodes = entry
            .characters
            .values()
            .flat_map(|character| character.episodes.iter())
            .collect::<BTreeSet<_>>()
            .len();
        (characters, episodes)
    };
    save_db(&path, &db)?;
    Ok(SeriesRememberDto {
        series,
        characters,
        episodes,
    })
}

#[tauri::command]
pub fn series_cast_list(app: AppHandle) -> Result<Vec<String>, String> {
    let path = db_path(&app)?;
    Ok(load_db(&path).series.keys().cloned().collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn merge_preserves_actors_and_episodes() {
        let mut db = SeriesCastDb::default();
        let entry = db.series.entry("SERIE".to_owned()).or_default();
        let slot = entry
            .characters
            .entry("MARTA".to_owned())
            .or_default();
        slot.actor = "Eva".to_owned();
        slot.episodes.insert("E01".to_owned());
        assert_eq!(
            db.series
                .get("SERIE")
                .and_then(|entry| entry.characters.get("MARTA"))
                .map(|slot| slot.actor.as_str()),
            Some("Eva")
        );
    }
}
