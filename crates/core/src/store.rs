//! Persistencia del proyecto moderno `.mr2x` (SQLite) (SPEC §8).
//!
//! Guarda el estado completo del estudio: texto, reparto, estados de take,
//! marcas del gráfico, agenda, DubCard y `settings`. Además normaliza takes y
//! personajes para que el archivo sea consultable sin abrir la interfaz.
//!
//! No usa `.unwrap()` ni `.expect()` en producción.

use std::collections::BTreeMap;
use std::path::Path;

use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use thiserror::Error;

/// Error de persistencia `.mr2x`.
#[derive(Debug, Error)]
pub enum StoreError {
    /// Error de SQLite.
    #[error("SQLite: {0}")]
    Sqlite(#[from] rusqlite::Error),
    /// Error de JSON.
    #[error("JSON: {0}")]
    Json(#[from] serde_json::Error),
    /// Error de entrada/salida.
    #[error("E/S: {0}")]
    Io(#[from] std::io::Error),
    /// El archivo no contiene un proyecto.
    #[error("el archivo .mr2x no contiene un proyecto")]
    NotFound,
    /// Framerate inválido.
    #[error("framerate inválido: {0}")]
    InvalidFps(String),
}

/// Actor/personaje guardado en el proyecto.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StoredCastMember {
    /// Nombre del personaje.
    pub character: String,
    /// Actor asignado.
    #[serde(default)]
    pub actor: String,
    /// Color hex (`None` = sin color).
    #[serde(default)]
    pub color: Option<String>,
    /// Takes pendientes.
    #[serde(default)]
    pub pending: u32,
    /// Takes totales (informativo).
    #[serde(default)]
    pub takes: u32,
}

/// Estado completo del estudio serializado en `.mr2x`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StoredProject {
    /// Identificador estable.
    #[serde(default = "default_id")]
    pub id: String,
    /// Título.
    #[serde(default)]
    pub title: String,
    /// Subtítulo.
    #[serde(default)]
    pub subtitle: String,
    /// Director.
    #[serde(default)]
    pub director: String,
    /// Ayudante.
    #[serde(default)]
    pub assistant: String,
    /// Traductor.
    #[serde(default)]
    pub translator: String,
    /// Mezclador.
    #[serde(default)]
    pub mixer: String,
    /// Framerate canónico (`25`, `23.976`…).
    #[serde(default = "default_fps")]
    pub fps: String,
    /// Drop-frame.
    #[serde(default)]
    pub drop_frame: bool,
    /// Política de revisiones.
    #[serde(default = "default_policy")]
    pub revision_policy: String,
    /// Contenido del archivo `settings`.
    #[serde(default)]
    pub settings: String,
    /// Texto del guion.
    #[serde(default)]
    pub script: String,
    /// Reparto.
    #[serde(default)]
    pub cast: Vec<StoredCastMember>,
    /// Estados de take (`key -> state`).
    #[serde(default)]
    pub take_states: BTreeMap<String, String>,
    /// Marcas del gráfico (`personaje\u{0}take -> marca`).
    #[serde(default)]
    pub marks: BTreeMap<String, String>,
    /// Colores por celda del gráfico (`personaje\u{0}take -> #RRGGBB`).
    #[serde(default)]
    pub cell_colors: BTreeMap<String, String>,
    /// Leyenda de colores (`#rrggbb -> nombre de convocatoria`).
    #[serde(default)]
    pub color_labels: BTreeMap<String, String>,
    /// Agenda serializada tal como la usa la UI.
    #[serde(default)]
    pub agenda_json: String,
    /// DubCard serializada.
    #[serde(default)]
    pub dubcard_json: String,
    /// Offset de TC del vídeo: `displayFrames = frameVídeo + tc_offset_frames`.
    #[serde(default)]
    pub tc_offset_frames: i64,
    /// Origen del offset: `embedded`, `manual` o `none`.
    #[serde(default)]
    pub tc_offset_source: String,
    /// Último TC objetivo calibrado (para recalcular el offset al cambiar FPS).
    #[serde(default)]
    pub tc_reference_tc: String,
    /// Segundo de vídeo donde se calibró el TC de referencia.
    #[serde(default)]
    pub tc_reference_seconds: f64,
    /// Ruta del vídeo al que se aplicó el offset (para conservar la
    /// calibración manual al reabrir el proyecto).
    #[serde(default)]
    pub video_path: String,
    /// Fecha de creación (ISO).
    #[serde(default)]
    pub created_at: String,
    /// Fecha de actualización (ISO).
    #[serde(default)]
    pub updated_at: String,
}

/// Datos auxiliares guardados en `proyecto.extra_json` para no romper los
/// archivos `.mr2x` creados por versiones anteriores.
#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ProjectExtra {
    #[serde(default)]
    tc_offset_frames: i64,
    #[serde(default)]
    tc_offset_source: String,
    #[serde(default)]
    video_path: String,
    #[serde(default)]
    tc_reference_tc: String,
    #[serde(default)]
    tc_reference_seconds: f64,
    #[serde(default)]
    cell_colors: BTreeMap<String, String>,
    #[serde(default)]
    color_labels: BTreeMap<String, String>,
}

fn default_id() -> String {
    "proyecto".to_owned()
}

fn default_fps() -> String {
    "25".to_owned()
}

fn default_policy() -> String {
    "latest".to_owned()
}

/// Guarda (o reemplaza) un proyecto `.mr2x`.
pub fn save_project(path: &Path, project: &StoredProject) -> Result<(), StoreError> {
    if let Some(parent) = path.parent() {
        if !parent.as_os_str().is_empty() {
            std::fs::create_dir_all(parent)?;
        }
    }
    let mut connection = Connection::open(path)?;
    configure(&connection)?;
    initialize_schema(&connection)?;
    let transaction = connection.transaction()?;
    transaction.execute("DELETE FROM proyecto", [])?;
    let extra = ProjectExtra {
        tc_offset_frames: project.tc_offset_frames,
        tc_offset_source: project.tc_offset_source.clone(),
        video_path: project.video_path.clone(),
        tc_reference_tc: project.tc_reference_tc.clone(),
        tc_reference_seconds: project.tc_reference_seconds,
        cell_colors: project.cell_colors.clone(),
        color_labels: project.color_labels.clone(),
    };
    let extra_json = serde_json::to_string(&extra)?;
    transaction.execute(
        "INSERT INTO proyecto (
            id, nombre, titulo, subtitulo, director, ayudante, traductor, mezclador,
            fps, drop_frame, revision_policy, settings, script, take_states_json,
            agenda_json, dubcard_json, created_at, updated_at, extra_json
        ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19)",
        params![
            project.id,
            project.title,
            project.title,
            project.subtitle,
            project.director,
            project.assistant,
            project.translator,
            project.mixer,
            project.fps,
            i64::from(project.drop_frame),
            project.revision_policy,
            project.settings,
            project.script,
            serde_json::to_string(&project.take_states)?,
            project.agenda_json,
            project.dubcard_json,
            project.created_at,
            project.updated_at,
            extra_json,
        ],
    )?;

    for member in &project.cast {
        transaction.execute(
            "INSERT INTO personaje (id, proyecto_id, nombre, nombre_normalizado, actor, color, pending, takes, es_subtitulo)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 0)",
            params![
                format!("{}:{}", project.id, member.character),
                project.id,
                member.character,
                member.character.to_lowercase(),
                member.actor,
                member.color,
                member.pending,
                member.takes,
            ],
        )?;
    }

    let fps = project
        .fps
        .parse::<crate::timecode::Fps>()
        .map_err(|_| StoreError::InvalidFps(project.fps.clone()))?;
    let mut options = crate::parser::ParseOptions::default();
    options.fps = fps;
    options.drop_frame = project.drop_frame;
    let script = crate::parser::parse_script(&project.script, &options);
    for (order, take) in script.takes.iter().enumerate() {
        let key = take.key();
        let state = project
            .take_states
            .get(&key)
            .cloned()
            .unwrap_or_else(|| {
                if take.timecode.is_some() {
                    "recorded".to_owned()
                } else {
                    "missing-tc".to_owned()
                }
            });
        transaction.execute(
            "INSERT INTO take (id, proyecto_id, clave, numero, revision, tc, orden, personajes_json, estado, rollo, line_start, line_end)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
            params![
                format!("{}:{key}", project.id),
                project.id,
                key,
                i64::from(take.number),
                take.revision,
                take.timecode.as_ref().map(|raw| raw.text.clone()),
                order as i64,
                serde_json::to_string(&take.characters)?,
                state,
                take.roll.map(i64::from),
                take.header_line as i64,
                take.end_line as i64,
            ],
        )?;
    }

    for (key, mark) in &project.marks {
        let (character, take) = key.split_once('\u{0}').unwrap_or((key.as_str(), ""));
        if take.is_empty() {
            continue;
        }
        transaction.execute(
            "INSERT OR REPLACE INTO marca (proyecto_id, personaje, take, marca) VALUES (?1, ?2, ?3, ?4)",
            params![project.id, character, take, mark],
        )?;
    }
    transaction.commit()?;
    Ok(())
}

/// Carga un proyecto `.mr2x`.
pub fn load_project(path: &Path) -> Result<StoredProject, StoreError> {
    let connection = Connection::open(path)?;
    configure(&connection)?;
    initialize_schema(&connection)?;
    let mut statement = connection.prepare(
        "SELECT id, titulo, subtitulo, director, ayudante, traductor, mezclador,
                fps, drop_frame, revision_policy, settings, script, take_states_json,
                agenda_json, dubcard_json, created_at, updated_at, extra_json
         FROM proyecto ORDER BY updated_at DESC LIMIT 1",
    )?;
    let mut rows = statement.query([])?;
    let row = rows.next()?.ok_or(StoreError::NotFound)?;
    let id: String = row.get(0)?;
    let take_states_json: String = row.get(12)?;
    let take_states: BTreeMap<String, String> =
        serde_json::from_str(&take_states_json).unwrap_or_default();
    let extra: ProjectExtra = row
        .get::<_, Option<String>>(17)?
        .and_then(|json| serde_json::from_str(&json).ok())
        .unwrap_or_default();
    let mut project = StoredProject {
        id: id.clone(),
        title: row.get(1)?,
        subtitle: row.get(2)?,
        director: row.get(3)?,
        assistant: row.get(4)?,
        translator: row.get(5)?,
        mixer: row.get(6)?,
        fps: row.get(7)?,
        drop_frame: row.get::<_, i64>(8)? != 0,
        revision_policy: row.get(9)?,
        settings: row.get(10)?,
        script: row.get(11)?,
        take_states,
        agenda_json: row.get(13)?,
        dubcard_json: row.get(14)?,
        tc_offset_frames: extra.tc_offset_frames,
        tc_offset_source: extra.tc_offset_source,
        tc_reference_tc: extra.tc_reference_tc,
        tc_reference_seconds: extra.tc_reference_seconds,
        video_path: extra.video_path,
        cell_colors: extra.cell_colors,
        color_labels: extra.color_labels,
        created_at: row.get(15)?,
        updated_at: row.get(16)?,
        cast: Vec::new(),
        marks: BTreeMap::new(),
    };
    drop(rows);
    drop(statement);

    let mut cast_statement = connection.prepare(
        "SELECT nombre, actor, color, pending, takes FROM personaje WHERE proyecto_id = ?1 ORDER BY nombre",
    )?;
    let cast_rows = cast_statement.query_map(params![id], |row| {
        Ok(StoredCastMember {
            character: row.get(0)?,
            actor: row.get::<_, Option<String>>(1)?.unwrap_or_default(),
            color: row.get::<_, Option<String>>(2)?,
            pending: row.get::<_, i64>(3)?.max(0) as u32,
            takes: row.get::<_, i64>(4)?.max(0) as u32,
        })
    })?;
    for member in cast_rows {
        project.cast.push(member?);
    }

    let mut mark_statement =
        connection.prepare("SELECT personaje, take, marca FROM marca WHERE proyecto_id = ?1")?;
    let mark_rows = mark_statement.query_map(params![id], |row| {
        Ok((
            row.get::<_, String>(0)?,
            row.get::<_, String>(1)?,
            row.get::<_, String>(2)?,
        ))
    })?;
    for mark in mark_rows {
        let (character, take, value) = mark?;
        project.marks.insert(format!("{character}\u{0}{take}"), value);
    }
    Ok(project)
}

/// Comprueba si un archivo es un `.mr2x` con esquema válido.
pub fn is_mr2x(path: &Path) -> bool {
    if !path.is_file() {
        return false;
    }
    let Ok(connection) = Connection::open(path) else {
        return false;
    };
    connection
        .query_row(
            "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'proyecto'",
            [],
            |row| row.get::<_, String>(0),
        )
        .optional()
        .is_ok_and(|value| value.is_some())
}

fn configure(connection: &Connection) -> Result<(), StoreError> {
    connection.execute_batch(
        "PRAGMA journal_mode = WAL;
         PRAGMA foreign_keys = ON;
         PRAGMA synchronous = NORMAL;",
    )?;
    Ok(())
}

fn initialize_schema(connection: &Connection) -> Result<(), StoreError> {
    connection.execute_batch(
        "CREATE TABLE IF NOT EXISTS schema_version (
            version INTEGER NOT NULL,
            applied_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS proyecto (
            id TEXT PRIMARY KEY,
            nombre TEXT NOT NULL,
            titulo TEXT,
            subtitulo TEXT,
            director TEXT,
            ayudante TEXT,
            traductor TEXT,
            mezclador TEXT,
            ruta_texto TEXT,
            ruta_video TEXT,
            fps TEXT NOT NULL,
            drop_frame INTEGER NOT NULL DEFAULT 0,
            revision_policy TEXT NOT NULL DEFAULT 'latest',
            settings TEXT NOT NULL DEFAULT '',
            script TEXT NOT NULL DEFAULT '',
            take_states_json TEXT NOT NULL DEFAULT '{}',
            agenda_json TEXT NOT NULL DEFAULT '[]',
            dubcard_json TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            extra_json TEXT
        );
        CREATE TABLE IF NOT EXISTS personaje (
            id TEXT PRIMARY KEY,
            proyecto_id TEXT NOT NULL REFERENCES proyecto(id) ON DELETE CASCADE,
            nombre TEXT NOT NULL,
            nombre_normalizado TEXT NOT NULL,
            actor TEXT,
            color TEXT,
            pending INTEGER NOT NULL DEFAULT 0,
            takes INTEGER NOT NULL DEFAULT 0,
            es_subtitulo INTEGER NOT NULL DEFAULT 0,
            extra_json TEXT,
            UNIQUE(proyecto_id, nombre)
        );
        CREATE TABLE IF NOT EXISTS take (
            id TEXT PRIMARY KEY,
            proyecto_id TEXT NOT NULL REFERENCES proyecto(id) ON DELETE CASCADE,
            clave TEXT NOT NULL,
            numero INTEGER NOT NULL,
            revision TEXT,
            tc TEXT,
            orden INTEGER NOT NULL,
            personajes_json TEXT NOT NULL DEFAULT '[]',
            estado TEXT NOT NULL DEFAULT 'recorded',
            rollo INTEGER,
            line_start INTEGER NOT NULL DEFAULT 0,
            line_end INTEGER NOT NULL DEFAULT 0,
            extra_json TEXT,
            UNIQUE(proyecto_id, clave)
        );
        CREATE TABLE IF NOT EXISTS marca (
            proyecto_id TEXT NOT NULL REFERENCES proyecto(id) ON DELETE CASCADE,
            personaje TEXT NOT NULL,
            take TEXT NOT NULL,
            marca TEXT NOT NULL,
            PRIMARY KEY (proyecto_id, personaje, take)
        );
        CREATE INDEX IF NOT EXISTS take_proyecto_orden ON take(proyecto_id, orden);
        CREATE INDEX IF NOT EXISTS personaje_normalizado ON personaje(proyecto_id, nombre_normalizado);
        INSERT INTO schema_version (version, applied_at)
            SELECT 1, ''
            WHERE NOT EXISTS (SELECT 1 FROM schema_version);
        ",
    )?;
    if !column_exists(connection, "proyecto", "extra_json")? {
        connection.execute("ALTER TABLE proyecto ADD COLUMN extra_json TEXT", [])?;
    }
    Ok(())
}

fn column_exists(connection: &Connection, table: &str, column: &str) -> Result<bool, StoreError> {
    let mut statement = connection.prepare(&format!("PRAGMA table_info({table})"))?;
    let mut rows = statement.query([])?;
    while let Some(row) = rows.next()? {
        let name: String = row.get(1)?;
        if name == column {
            return Ok(true);
        }
    }
    Ok(false)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn project() -> StoredProject {
        StoredProject {
            id: "demo".into(),
            title: "DEMO".into(),
            subtitle: "Episodio 1".into(),
            director: "Nico".into(),
            assistant: "Marta".into(),
            translator: "Elena".into(),
            mixer: "Jorge".into(),
            fps: "25".into(),
            drop_frame: false,
            revision_policy: "latest".into(),
            settings: "".into(),
            script: "TAKE #1\r\n00:00:10\r\n*MARTA*\tHola.\r\nTAKE #1A\r\n00:00:12\r\n*MARTA*\tHola corregido.\r\n".into(),
            cast: vec![StoredCastMember {
                character: "MARTA".into(),
                actor: "Eva".into(),
                color: Some("#ff0000".into()),
                pending: 1,
                takes: 2,
            }],
            take_states: BTreeMap::from([("1".to_owned(), "recorded".to_owned())]),
            marks: BTreeMap::from([("MARTA\u{0}1".to_owned(), "X".to_owned())]),
            cell_colors: BTreeMap::from([(
                "MARTA\u{0}1".to_owned(),
                "#ff6b6b".to_owned(),
            )]),
            color_labels: BTreeMap::from([(
                "#ff6b6b".to_owned(),
                "Lunes Mañana".to_owned(),
            )]),
            agenda_json: "[{\"id\":\"conv-1\"}]".into(),
            dubcard_json: "{\"title\":\"DEMO\"}".into(),
            tc_offset_frames: 82650,
            tc_offset_source: "manual".into(),
            tc_reference_tc: "00:55:06:00".into(),
            tc_reference_seconds: 12.5,
            video_path: "/videos/demo.mov".into(),
            created_at: "2026-01-01T00:00:00Z".into(),
            updated_at: "2026-01-02T00:00:00Z".into(),
        }
    }

    fn temp_path(name: &str) -> std::path::PathBuf {
        std::env::temp_dir().join(format!("pauta-store-{}-{name}.mr2x", std::process::id()))
    }

    #[test]
    fn saves_and_loads_full_state() {
        let path = temp_path("full");
        let _ = std::fs::remove_file(&path);
        let original = project();
        save_project(&path, &original).expect("save");
        let loaded = load_project(&path).expect("load");
        assert_eq!(loaded.title, "DEMO");
        assert_eq!(loaded.script, original.script);
        assert_eq!(loaded.cast.len(), 1);
        assert_eq!(loaded.cast[0].actor, "Eva");
        assert_eq!(loaded.take_states.get("1"), Some(&"recorded".to_owned()));
        assert_eq!(loaded.marks.get("MARTA\u{0}1"), Some(&"X".to_owned()));
        assert_eq!(
            loaded.cell_colors.get("MARTA\u{0}1"),
            Some(&"#ff6b6b".to_owned())
        );
        assert_eq!(
            loaded.color_labels.get("#ff6b6b"),
            Some(&"Lunes Mañana".to_owned())
        );
        assert_eq!(loaded.agenda_json, original.agenda_json);
        assert_eq!(loaded.tc_offset_frames, 82650);
        assert_eq!(loaded.tc_offset_source, "manual");
        assert_eq!(loaded.tc_reference_tc, "00:55:06:00");
        assert_eq!(loaded.tc_reference_seconds, 12.5);
        assert_eq!(loaded.video_path, "/videos/demo.mov");
        assert!(is_mr2x(&path));
        let _ = std::fs::remove_file(&path);
    }

    #[test]
    fn saving_again_replaces_previous_project() {
        let path = temp_path("replace");
        let _ = std::fs::remove_file(&path);
        let mut original = project();
        save_project(&path, &original).expect("save");
        original.title = "OTRO".into();
        original.cast.clear();
        save_project(&path, &original).expect("save2");
        let loaded = load_project(&path).expect("load");
        assert_eq!(loaded.title, "OTRO");
        assert!(loaded.cast.is_empty());
        let _ = std::fs::remove_file(&path);
    }

    #[test]
    fn missing_file_is_not_a_project() {
        let path = temp_path("missing");
        let _ = std::fs::remove_file(&path);
        assert!(!is_mr2x(&path));
        assert!(matches!(load_project(&path), Err(StoreError::NotFound)));
    }
}
