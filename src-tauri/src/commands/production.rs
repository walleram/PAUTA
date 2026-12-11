//! Comandos IPC de producción: análisis del guion, El Gráfico, Estadillo,
//! agenda de convocatorias y DubCard.
//!
//! Toda la lógica de dominio vive en `pauta_core`. Este módulo solo construye
//! las estructuras de entrada/salida que consume la interfaz React.

use std::collections::{BTreeMap, BTreeSet};

use pauta_core::{
    effective_indices, normalize_hex_color, parse_script, select_actors, CastIndex, CastMember,
    DubCardActor, Estadillo, Fps, GraphMark, GraphMatrix, LegacySettings, ParseOptions,
    RevisionPolicy, Script, ScriptLineKind, ScriptStats, TakeKey,
};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct TeamInput {
    pub director: Option<String>,
    pub assistant: Option<String>,
    pub translator: Option<String>,
    pub mixer: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CastInput {
    pub character: String,
    pub actor: Option<String>,
    pub color: Option<String>,
    pub pending: Option<u32>,
    /// Takes de una base legacy (cnv) cuando el guion aún no los contiene.
    pub takes: Option<u32>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MarkInput {
    pub character: String,
    pub take: String,
    pub mark: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CellColorInput {
    pub character: String,
    pub take: String,
    pub color: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AnalyzeRequest {
    pub script: String,
    pub settings: Option<String>,
    pub fps: Option<String>,
    pub drop_frame: Option<bool>,
    pub title: Option<String>,
    pub subtitle: Option<String>,
    #[serde(default)]
    pub team: TeamInput,
    #[serde(default)]
    pub cast: Vec<CastInput>,
    #[serde(default)]
    pub marks: Vec<MarkInput>,
    #[serde(default)]
    pub cell_colors: Vec<CellColorInput>,
    /// Leyenda de colores (`#rrggbb -> nombre opcional`).
    #[serde(default)]
    pub color_labels: BTreeMap<String, String>,
    #[serde(default)]
    pub take_states: BTreeMap<String, String>,
    pub revision_policy: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScriptLineDto {
    pub index: usize,
    pub kind: String,
    pub text: String,
    pub character: Option<String>,
    pub take: Option<String>,
    pub tc: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TakeDto {
    pub key: String,
    pub base: u32,
    pub tc: String,
    pub characters: Vec<String>,
    pub state: String,
    pub roll: Option<u32>,
    pub line_count: usize,
    pub lines: Vec<ScriptLineDto>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CountersDto {
    pub takes: usize,
    pub effective: usize,
    pub revisions: usize,
    pub lines: usize,
    pub dialogue: usize,
    pub characters: usize,
    pub missing_tc: usize,
    pub words: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GraphRowDto {
    pub character: String,
    pub actor: String,
    pub color: Option<String>,
    pub cell_colors: BTreeMap<String, String>,
    pub marks: BTreeMap<String, String>,
    pub total: usize,
    pub appearances: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GraphDto {
    pub take_keys: Vec<String>,
    pub rows: Vec<GraphRowDto>,
    pub take_totals: Vec<usize>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EstadilloRowDto {
    pub character: String,
    pub actor: String,
    pub color: Option<String>,
    pub takes: u32,
    pub pending: u32,
    pub lines: u32,
    pub rolls: Vec<u32>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ActorTotalDto {
    pub actor: String,
    pub takes: u32,
    pub lines: u32,
    pub characters: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ColorTotalDto {
    pub color: Option<String>,
    pub label: Option<String>,
    pub takes: u32,
    pub take_keys: Vec<String>,
    pub characters: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RollTotalDto {
    pub roll: u32,
    pub takes: u32,
    pub characters: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TimeEstimateDto {
    pub takes: u32,
    pub takes_per_hour: u32,
    pub minutes: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EstadilloDto {
    pub rows: Vec<EstadilloRowDto>,
    pub actors: Vec<ActorTotalDto>,
    pub colors: Vec<ColorTotalDto>,
    pub rolls: Vec<RollTotalDto>,
    pub total_takes: u32,
    pub total_pending: u32,
    pub normal: Option<TimeEstimateDto>,
    pub banda_aparte: Option<TimeEstimateDto>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CharacterTakeDto {
    pub character: String,
    pub takes: usize,
    pub actor: String,
    pub color: Option<String>,
    pub pending: u32,
    pub lines: usize,
    pub words: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SettingsSummaryDto {
    pub canonical: bool,
    pub slots: usize,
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

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WarningDto {
    pub line: usize,
    pub kind: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectSnapshotDto {
    pub title: String,
    pub subtitle: String,
    pub director: String,
    pub assistant: String,
    pub translator: String,
    pub mixer: String,
    pub fps: String,
    pub drop_frame: bool,
    pub revision_policy: String,
    pub counters: CountersDto,
    pub takes: Vec<TakeDto>,
    pub script_lines: Vec<ScriptLineDto>,
    pub graph: GraphDto,
    pub estadillo: EstadilloDto,
    pub color_labels: BTreeMap<String, String>,
    pub characters: Vec<CharacterTakeDto>,
    pub dub_card_actors: Vec<DubCardActorDto>,
    pub settings: SettingsSummaryDto,
    pub warnings: Vec<WarningDto>,
    pub can_round_trip: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DubCardActorDto {
    pub actor: String,
    pub takes: u32,
    pub characters: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AssignmentInput {
    pub actor: String,
    #[serde(default)]
    pub characters: Vec<String>,
    pub takes: u32,
    pub start_minute: u32,
    #[serde(default)]
    pub takes_per_hour: Option<u32>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConvocationInput {
    pub id: String,
    pub date: String,
    pub shift: String,
    pub room: String,
    pub technician: String,
    #[serde(default)]
    pub assignments: Vec<AssignmentInput>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgendaRequest {
    pub project_total: u32,
    #[serde(default)]
    pub convocations: Vec<ConvocationInput>,
    #[serde(default)]
    pub default_takes_per_hour: Option<u32>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgendaAssignmentDto {
    pub actor: String,
    pub characters: Vec<String>,
    pub takes: u32,
    pub start_minute: u32,
    pub end_minute: Option<u32>,
    pub takes_per_hour: u32,
    pub status: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgendaConvocationDto {
    pub id: String,
    pub date: String,
    pub shift: String,
    pub room: String,
    pub technician: String,
    pub assignments: Vec<AgendaAssignmentDto>,
    pub total_takes: u32,
    pub end_minute: Option<u32>,
    pub usage_percent: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgendaConflictDto {
    pub actor: String,
    pub first: usize,
    pub second: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgendaPlanDto {
    pub convocations: Vec<AgendaConvocationDto>,
    pub conflicts: Vec<AgendaConflictDto>,
    pub total_takes: u32,
    pub remaining_takes: u32,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DubCardRequest {
    pub title: String,
    pub subtitle: Option<String>,
    pub studio: Option<String>,
    pub actors: Vec<DubCardActorInput>,
    pub limit: Option<usize>,
    #[serde(default)]
    pub team: TeamInput,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DubCardActorInput {
    pub actor: String,
    pub takes: u32,
    #[serde(default)]
    pub characters: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DubCardDto {
    pub title: String,
    pub subtitle: String,
    pub studio: String,
    pub director: String,
    pub assistant: String,
    pub translator: String,
    pub mixer: String,
    pub actors: Vec<DubCardActorDto>,
    pub can_export: bool,
    pub message: String,
}

pub(crate) fn parse_fps(raw: Option<&str>) -> Result<Fps, String> {
    match raw {
        Some(value) => value.parse::<Fps>().map_err(|error| error.to_string()),
        None => Ok(Fps::FPS_25),
    }
}

pub(crate) fn settings_for(raw: Option<&str>) -> Result<LegacySettings, String> {
    match raw {
        Some(value) => LegacySettings::parse(value).map_err(|error| error.to_string()),
        None => LegacySettings::from_bytes(include_bytes!(
            "../../assets/default_settings"
        ))
        .map_err(|error| error.to_string()),
    }
}

fn revision_policy(raw: Option<&str>) -> RevisionPolicy {
    match raw.unwrap_or("latest").to_ascii_lowercase().as_str() {
        "all" => RevisionPolicy::All,
        "base" => RevisionPolicy::Base,
        _ => RevisionPolicy::Latest,
    }
}

fn mark_from_code(code: &str) -> Option<GraphMark> {
    match code.to_ascii_uppercase().as_str() {
        "X" => Some(GraphMark::Normal),
        "ST" => Some(GraphMark::Soundtrack),
        "VO" => Some(GraphMark::OriginalVersion),
        "R" => Some(GraphMark::Repick),
        "S" => Some(GraphMark::Subtitle),
        "O" => Some(GraphMark::Other),
        _ => None,
    }
}

pub(crate) fn build_cast(script: &Script, input: &[CastInput]) -> CastIndex {
    let by_character: BTreeMap<&str, &CastInput> = input
        .iter()
        .map(|member| (member.character.as_str(), member))
        .collect();
    let counts = script.character_take_counts();
    let mut seen = BTreeSet::new();
    let mut members = Vec::new();

    for take in &script.takes {
        for character in &take.characters {
            if !seen.insert(character.clone()) {
                continue;
            }
            let supplied = by_character.get(character.as_str()).copied();
            let script_takes = counts.get(character).copied().unwrap_or(0) as u32;
            members.push(CastMember {
                character: character.clone(),
                actor: supplied.and_then(|member| member.actor.clone()),
                takes: if script_takes > 0 {
                    script_takes
                } else {
                    supplied.and_then(|member| member.takes).unwrap_or(0)
                },
                pending: supplied.and_then(|member| member.pending).unwrap_or(0),
                color: supplied
                    .and_then(|member| member.color.as_deref())
                    .filter(|raw| !raw.trim().is_empty())
                    .and_then(normalize_hex_color),
                is_subtitle: script.options.subtitle_names.iter().any(|name| name == character),
            });
        }
    }

    // Personajes del reparto que aún no aparecen en el guion: útiles para
    // convocatorias y DubCard, pero no crean filas en El Gráfico.
    for member in input {
        if seen.contains(&member.character) {
            continue;
        }
        seen.insert(member.character.clone());
        members.push(CastMember {
            character: member.character.clone(),
            actor: member.actor.clone(),
            takes: member.takes.unwrap_or(0),
            pending: member.pending.unwrap_or(0),
            color: member
                .color
                .as_deref()
                .filter(|raw| !raw.trim().is_empty())
                .and_then(normalize_hex_color),
            is_subtitle: script
                .options
                .subtitle_names
                .iter()
                .any(|name| name == &member.character),
        });
    }

    CastIndex::from_members(members)
}

fn line_dto(index: usize, script: &Script) -> Option<ScriptLineDto> {
    let line = script.document.lines.get(index)?;
    let mut dto = ScriptLineDto {
        index,
        kind: "text".to_owned(),
        text: line.raw.clone(),
        character: None,
        take: None,
        tc: None,
    };
    match &line.kind {
        ScriptLineKind::Blank => dto.kind = "blank".to_owned(),
        ScriptLineKind::Separator => dto.kind = "separator".to_owned(),
        ScriptLineKind::TakeHeader(header) => {
            dto.kind = "take".to_owned();
            dto.take = Some(header.key());
        }
        ScriptLineKind::Timecode(timecode) => {
            dto.kind = "tc".to_owned();
            dto.tc = Some(timecode.raw.text.clone());
        }
        ScriptLineKind::Character(character) => {
            dto.kind = "character".to_owned();
            dto.character = Some(character.name.clone());
            dto.text = character.text.clone();
        }
        ScriptLineKind::SequenceChange => {
            dto.kind = "sequence".to_owned();
            dto.text = "--[CA-SE]--".to_owned();
        }
        ScriptLineKind::Roll(roll) => {
            dto.kind = "roll".to_owned();
            dto.text = format!("ROLLO #{}", roll.number);
        }
        ScriptLineKind::Text => dto.kind = "action".to_owned(),
    }
    Some(dto)
}

fn take_dto(script: &Script, index: usize, take_states: &BTreeMap<String, String>) -> Option<TakeDto> {
    let take = script.takes.get(index)?;
    let key = take.key();
    let mut lines = Vec::new();
    for line_index in take.header_line..take.end_line {
        if let Some(mut line) = line_dto(line_index, script) {
            if line.kind == "take" {
                line.tc = take.timecode.as_ref().map(|raw| raw.text.clone());
            }
            lines.push(line);
        }
    }
    let tc = take
        .timecode
        .as_ref()
        .map(|raw| raw.text.clone())
        .unwrap_or_default();
    let state = take_states.get(&key).cloned().unwrap_or_else(|| {
        if take.timecode.is_none() {
            "missing-tc".to_owned()
        } else {
            "recorded".to_owned()
        }
    });
    Some(TakeDto {
        key,
        base: take.number,
        tc,
        characters: take.characters.clone(),
        state,
        roll: take.roll,
        line_count: take.end_line.saturating_sub(take.header_line),
        lines,
    })
}

fn graph_dto(
    script: &Script,
    cast: &CastIndex,
    marks: &[MarkInput],
    cell_colors: &[CellColorInput],
) -> GraphDto {
    let mut matrix = GraphMatrix::from_script_with_cast(script, cast);
    for mark in marks {
        let value = if mark.mark.trim().is_empty() {
            None
        } else {
            match mark_from_code(&mark.mark) {
                Some(value) => Some(value),
                None => continue,
            }
        };
        let Some(row) = matrix
            .rows
            .iter_mut()
            .find(|row| row.character == mark.character)
        else {
            continue;
        };
        let Some(column) = matrix
            .take_keys
            .iter()
            .position(|key| key == &mark.take)
        else {
            continue;
        };
        if let Some(slot) = row.marks.get_mut(column) {
            *slot = value;
        }
    }

    let overrides: BTreeMap<String, String> = cell_colors
        .iter()
        .filter(|cell| matrix.take_keys.iter().any(|key| key == &cell.take))
        .filter_map(|cell| {
            normalize_hex_color(&cell.color)
                .map(|color| (format!("{}\u{0}{}", cell.character, cell.take), color))
        })
        .collect();
    matrix.apply_cell_colors(&overrides);

    GraphDto {
        take_keys: matrix.take_keys.clone(),
        rows: matrix
            .rows
            .iter()
            .map(|row| {
                let mut mark_map = BTreeMap::new();
                for (index, mark) in row.marks.iter().enumerate() {
                    if let (Some(value), Some(key)) = (mark, matrix.take_keys.get(index)) {
                        mark_map.insert(key.clone(), value.code().to_owned());
                    }
                }
                GraphRowDto {
                    character: row.character.clone(),
                    actor: row.actor.clone().unwrap_or_default(),
                    color: row.color.clone(),
                    cell_colors: row.cell_colors.clone(),
                    marks: mark_map,
                    total: row.total_for_actor(),
                    appearances: row.total_appearances(),
                }
            })
            .collect(),
        take_totals: matrix.take_totals(),
    }
}

fn estadillo_dto(estadillo: &Estadillo) -> EstadilloDto {
    EstadilloDto {
        rows: estadillo
            .rows
            .iter()
            .map(|row| EstadilloRowDto {
                character: row.character.clone(),
                actor: row.actor.clone().unwrap_or_default(),
                color: row.color.clone(),
                takes: row.takes,
                pending: row.pending,
                lines: row.lines,
                rolls: row.rolls.clone(),
            })
            .collect(),
        actors: estadillo
            .actors
            .iter()
            .map(|actor| ActorTotalDto {
                actor: actor
                    .actor
                    .clone()
                    .unwrap_or_else(|| "Sin asignar".to_owned()),
                takes: actor.takes,
                lines: actor.lines,
                characters: actor.characters.clone(),
            })
            .collect(),
        colors: estadillo
            .colors
            .iter()
            .map(|color| ColorTotalDto {
                color: color.color.clone(),
                label: color.label.clone(),
                takes: color.takes,
                take_keys: color.take_keys.clone(),
                characters: color.characters.clone(),
            })
            .collect(),
        rolls: estadillo
            .rolls
            .iter()
            .map(|roll| RollTotalDto {
                roll: roll.roll,
                takes: roll.takes,
                characters: roll.characters.clone(),
            })
            .collect(),
        total_takes: estadillo.total_takes(),
        total_pending: estadillo.total_pending(),
        normal: estadillo.normal.as_ref().map(|estimate| TimeEstimateDto {
            takes: estimate.takes,
            takes_per_hour: estimate.takes_per_hour,
            minutes: estimate.minutes,
        }),
        banda_aparte: estadillo
            .banda_aparte
            .as_ref()
            .map(|estimate| TimeEstimateDto {
                takes: estimate.takes,
                takes_per_hour: estimate.takes_per_hour,
                minutes: estimate.minutes,
            }),
    }
}

fn dubcard_actors(cast: &CastIndex) -> Vec<DubCardActorDto> {
    let mut grouped: BTreeMap<String, (u32, BTreeSet<String>)> = BTreeMap::new();
    for member in cast.values() {
        let Some(actor) = member.actor.as_ref().filter(|actor| !actor.trim().is_empty()) else {
            continue;
        };
        let entry = grouped.entry(actor.clone()).or_default();
        entry.0 = entry.0.saturating_add(member.takes);
        entry.1.insert(member.character.clone());
    }
    let mut actors: Vec<DubCardActorDto> = grouped
        .into_iter()
        .map(|(actor, (takes, characters))| DubCardActorDto {
            actor,
            takes,
            characters: characters.into_iter().collect(),
        })
        .collect();
    actors.sort_by(|left, right| {
        right
            .takes
            .cmp(&left.takes)
            .then_with(|| left.actor.cmp(&right.actor))
    });
    actors
}

fn settings_dto(settings: &LegacySettings) -> SettingsSummaryDto {
    SettingsSummaryDto {
        canonical: settings.is_canonical(),
        slots: settings.len(),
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
    }
}

fn effective_script(script: &Script, policy: RevisionPolicy) -> Script {
    let keys: Vec<TakeKey> = script
        .takes
        .iter()
        .filter_map(|take| TakeKey::parse(&take.key()).ok())
        .collect();
    let indices = effective_indices(&keys, policy);
    if indices.len() == script.takes.len() {
        return script.clone();
    }
    let mut text = String::new();
    for index in indices {
        let Some(take) = script.takes.get(index) else {
            continue;
        };
        for line_index in take.header_line..take.end_line {
            let Some(line) = script.document.lines.get(line_index) else {
                continue;
            };
            text.push_str(&line.raw);
            if line.terminator.is_empty() {
                text.push_str("\r\n");
            } else {
                text.push_str(&line.terminator);
            }
        }
    }
    parse_script(&text, &script.options)
}

fn counters_dto(script: &Script, stats: &ScriptStats, policy: RevisionPolicy) -> CountersDto {
    let keys: Vec<TakeKey> = script
        .takes
        .iter()
        .filter_map(|take| TakeKey::parse(&take.key()).ok())
        .collect();
    let effective = effective_indices(&keys, policy).len();
    let revisions = keys.iter().filter(|key| key.is_revision()).count();
    CountersDto {
        takes: script.take_count(),
        effective,
        revisions,
        lines: stats.total_lines,
        dialogue: stats.dialogue_lines,
        characters: stats.character_count(),
        missing_tc: stats.takes_without_timecode,
        words: stats.total_words(),
    }
}

#[tauri::command]
pub fn project_analyze(request: AnalyzeRequest) -> Result<ProjectSnapshotDto, String> {
    let fps = parse_fps(request.fps.as_deref())?;
    let settings = settings_for(request.settings.as_deref())?;
    let mut options = ParseOptions::from_settings(&settings);
    options.fps = fps;
    options.drop_frame = request.drop_frame.unwrap_or(false);
    let script = parse_script(&request.script, &options);
    let policy = revision_policy(request.revision_policy.as_deref());
    let effective = effective_script(&script, policy);
    let cast = build_cast(&effective, &request.cast);
    let stats = ScriptStats::from_script(&script);
    let effective_stats = ScriptStats::from_script(&effective);
    let counters = counters_dto(&script, &stats, policy);
    let graph = graph_dto(&effective, &cast, &request.marks, &request.cell_colors);
    let overrides: BTreeMap<String, String> = request
        .cell_colors
        .iter()
        .filter_map(|cell| {
            normalize_hex_color(&cell.color)
                .map(|color| (format!("{}\u{0}{}", cell.character, cell.take), color))
        })
        .collect();
    let estadillo = Estadillo::from_script_with_colors(
        &effective,
        &cast,
        &settings,
        &overrides,
        &request.color_labels,
    );
    let mut character_map = effective_stats.characters.clone();
    for member in cast.values() {
        let entry = character_map
            .entry(member.character.clone())
            .or_insert_with(pauta_core::CharacterStats::default);
        if entry.takes == 0 {
            entry.takes = member.takes as usize;
        }
    }
    let characters = character_map
        .iter()
        .map(|(character, character_stats)| {
            let member = cast.get(character);
            CharacterTakeDto {
                character: character.clone(),
                takes: character_stats.takes,
                actor: member
                    .and_then(|item| item.actor.clone())
                    .unwrap_or_default(),
                color: member.and_then(|item| item.color.clone()),
                pending: member.map(|item| item.pending).unwrap_or(0),
                lines: character_stats.lines,
                words: character_stats.dialogue_words,
            }
        })
        .collect();

    let takes = (0..script.takes.len())
        .filter_map(|index| take_dto(&script, index, &request.take_states))
        .collect();
    let script_lines = script
        .takes
        .iter()
        .flat_map(|take| take.header_line..take.end_line)
        .filter_map(|index| line_dto(index, &script))
        .collect();

    let team = request.team;
    Ok(ProjectSnapshotDto {
        title: request
            .title
            .filter(|value| !value.trim().is_empty())
            .unwrap_or_else(|| "PROYECTO SIN TÍTULO".to_owned()),
        subtitle: request.subtitle.unwrap_or_default(),
        director: team.director.unwrap_or_default(),
        assistant: team.assistant.unwrap_or_default(),
        translator: team.translator.unwrap_or_default(),
        mixer: team.mixer.unwrap_or_default(),
        fps: fps.canonical_name(),
        drop_frame: request.drop_frame.unwrap_or(false),
        revision_policy: match policy {
            RevisionPolicy::Latest => "latest",
            RevisionPolicy::All => "all",
            RevisionPolicy::Base => "base",
        }
        .to_owned(),
        counters,
        takes,
        script_lines,
        graph,
        estadillo: estadillo_dto(&estadillo),
        color_labels: request.color_labels.clone(),
        characters,
        dub_card_actors: dubcard_actors(&cast),
        settings: settings_dto(&settings),
        warnings: script
            .warnings
            .iter()
            .map(|warning| WarningDto {
                line: warning.line,
                kind: format!("{:?}", warning.kind),
                message: warning.message.clone(),
            })
            .collect(),
        can_round_trip: script.to_text() == request.script,
    })
}

fn shift_label(raw: &str) -> &str {
    if raw.eq_ignore_ascii_case("tarde") || raw.eq_ignore_ascii_case("afternoon") {
        "Tarde"
    } else {
        "Mañana"
    }
}

#[tauri::command]
pub fn agenda_plan(request: AgendaRequest) -> Result<AgendaPlanDto, String> {
    let default_rate = request.default_takes_per_hour.unwrap_or(15).max(1);
    let mut conflicts = BTreeMap::<String, (usize, usize)>::new();
    let mut duplicate_actors = BTreeSet::<String>::new();
    let mut seen = BTreeMap::<String, usize>::new();
    let mut total_takes = 0u32;

    for (index, convocation) in request.convocations.iter().enumerate() {
        for assignment in &convocation.assignments {
            total_takes = total_takes.saturating_add(assignment.takes);
            match seen.get(&assignment.actor) {
                Some(first) => {
                    duplicate_actors.insert(assignment.actor.clone());
                    conflicts
                        .entry(assignment.actor.clone())
                        .or_insert((*first, index));
                }
                None => {
                    seen.insert(assignment.actor.clone(), index);
                }
            }
        }
    }

    let convocations = request
        .convocations
        .iter()
        .enumerate()
        .map(|(index, convocation)| {
            let assignments: Vec<AgendaAssignmentDto> = convocation
                .assignments
                .iter()
                .map(|assignment| {
                    let rate = assignment.takes_per_hour.unwrap_or(default_rate).max(1);
                    let end_minute = pauta_core::estimated_end_minutes(
                        assignment.start_minute,
                        assignment.takes,
                        rate,
                    );
                    let status = if duplicate_actors.contains(&assignment.actor)
                        && seen.get(&assignment.actor) != Some(&index)
                    {
                        "conflict"
                    } else {
                        "confirmed"
                    };
                    AgendaAssignmentDto {
                        actor: assignment.actor.clone(),
                        characters: assignment.characters.clone(),
                        takes: assignment.takes,
                        start_minute: assignment.start_minute,
                        end_minute,
                        takes_per_hour: rate,
                        status: status.to_owned(),
                    }
                })
                .collect();
            let end_minute = assignments.iter().filter_map(|item| item.end_minute).max();
            let first_start = assignments
                .iter()
                .map(|item| item.start_minute)
                .min()
                .unwrap_or(0);
            let usage_percent = match end_minute {
                Some(end) => {
                    let span = end.saturating_sub(first_start);
                    span.saturating_mul(100) / 480
                }
                None => 0,
            };
            AgendaConvocationDto {
                id: convocation.id.clone(),
                date: convocation.date.clone(),
                shift: shift_label(&convocation.shift).to_owned(),
                room: convocation.room.clone(),
                technician: convocation.technician.clone(),
                assignments,
                total_takes: convocation.assignments.iter().map(|item| item.takes).sum(),
                end_minute,
                usage_percent: usage_percent.min(100),
            }
        })
        .collect();

    Ok(AgendaPlanDto {
        convocations,
        conflicts: conflicts
            .into_iter()
            .map(|(actor, (first, second))| AgendaConflictDto {
                actor,
                first,
                second,
            })
            .collect(),
        total_takes,
        remaining_takes: request.project_total.saturating_sub(total_takes),
    })
}

#[tauri::command]
pub fn dubcard_build(request: DubCardRequest) -> Result<DubCardDto, String> {
    let limit = request.limit.unwrap_or(8).clamp(4, 10);
    let input: Vec<DubCardActor> = request
        .actors
        .into_iter()
        .map(|actor| DubCardActor {
            actor: actor.actor,
            takes: actor.takes,
            characters: actor.characters,
        })
        .collect();
    if input.len() < 4 {
        return Ok(DubCardDto {
            title: request.title,
            subtitle: request.subtitle.unwrap_or_default(),
            studio: request.studio.unwrap_or_else(|| "PAU◉TA Studio".to_owned()),
            director: request.team.director.unwrap_or_default(),
            assistant: request.team.assistant.unwrap_or_default(),
            translator: request.team.translator.unwrap_or_default(),
            mixer: request.team.mixer.unwrap_or_default(),
            actors: Vec::new(),
            can_export: false,
            message: format!("La DubCard necesita al menos 4 actores; hay {}.", input.len()),
        });
    }
    let mut actors = select_actors(input).map_err(|error| error.to_string())?;
    actors.truncate(limit);
    Ok(DubCardDto {
        title: request.title,
        subtitle: request.subtitle.unwrap_or_default(),
        studio: request.studio.unwrap_or_else(|| "PAU◉TA Studio".to_owned()),
        director: request.team.director.unwrap_or_default(),
        assistant: request.team.assistant.unwrap_or_default(),
        translator: request.team.translator.unwrap_or_default(),
        mixer: request.team.mixer.unwrap_or_default(),
        actors: actors
            .into_iter()
            .map(|actor| DubCardActorDto {
                actor: actor.actor,
                takes: actor.takes,
                characters: actor.characters,
            })
            .collect(),
        can_export: true,
        message: String::new(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn request() -> AnalyzeRequest {
        AnalyzeRequest {
            script: "TAKE #1\n00:00:10\n*MARTA*\tHola.\n*JACK*\tAdiós.\nTAKE #2\n00:00:20\n*MARTA*\tOtra vez.\n"
                .to_owned(),
            settings: None,
            fps: Some("25".to_owned()),
            drop_frame: Some(false),
            title: Some("DEMO".to_owned()),
            subtitle: None,
            team: TeamInput::default(),
            cast: vec![
                CastInput {
                    character: "MARTA".to_owned(),
                    actor: Some("Eva".to_owned()),
                    color: None,
                    pending: Some(0),
                    takes: None,
                },
                CastInput {
                    character: "JACK".to_owned(),
                    actor: Some("Pedro".to_owned()),
                    color: None,
                    pending: Some(1),
                    takes: None,
                },
            ],
            marks: vec![MarkInput {
                character: "MARTA".to_owned(),
                take: "2".to_owned(),
                mark: "ST".to_owned(),
            }],
            cell_colors: Vec::new(),
            color_labels: BTreeMap::new(),
            take_states: BTreeMap::new(),
            revision_policy: None,
        }
    }

    #[test]
    fn analyzes_script_for_all_views() {
        let snapshot = project_analyze(request()).expect("análisis");
        assert_eq!(snapshot.counters.takes, 2);
        assert_eq!(snapshot.takes.len(), 2);
        assert_eq!(snapshot.graph.rows.len(), 2);
        assert_eq!(snapshot.graph.rows[0].total, 1);
        assert_eq!(snapshot.graph.rows[0].marks.get("2").map(String::as_str), Some("ST"));
        assert_eq!(snapshot.estadillo.rows.len(), 2);
        assert_eq!(snapshot.dub_card_actors.len(), 2);
        assert!(snapshot.can_round_trip);
    }

    #[test]
    fn new_graph_starts_without_automatic_colors() {
        let snapshot = project_analyze(request()).expect("análisis limpio");
        assert!(
            snapshot.graph.rows.iter().all(|row| row.color.is_none()),
            "los personajes nuevos no deben recibir color automático"
        );
        assert!(
            snapshot.estadillo.rows.iter().all(|row| row.color.is_none()),
            "el estadillo nuevo no debe recibir color automático"
        );
    }

    #[test]
    fn graph_preserves_cell_colors() {
        let mut input = request();
        input.cell_colors = vec![CellColorInput {
            character: "MARTA".to_owned(),
            take: "2".to_owned(),
            color: "#E6007E".to_owned(),
        }];
        let snapshot = project_analyze(input).expect("análisis");
        let row = snapshot
            .graph
            .rows
            .iter()
            .find(|row| row.character == "MARTA")
            .expect("MARTA");
        assert_eq!(row.cell_colors.get("2").map(String::as_str), Some("#e6007e"));
    }

    #[test]
    fn analysis_carries_effective_color_labels() {
        let mut input = request();
        input.cast[0].color = Some("#00b050".to_owned());
        input.cell_colors = vec![CellColorInput {
            character: "MARTA".to_owned(),
            take: "2".to_owned(),
            color: "#E6007E".to_owned(),
        }];
        input.color_labels = BTreeMap::from([(
            "#e6007e".to_owned(),
            "Lunes Mañana".to_owned(),
        )]);
        let snapshot = project_analyze(input).expect("análisis con leyenda");
        let magenta = snapshot
            .estadillo
            .colors
            .iter()
            .find(|total| total.color.as_deref() == Some("#e6007e"))
            .expect("color efectivo");
        assert_eq!(magenta.label.as_deref(), Some("Lunes Mañana"));
        assert_eq!(
            snapshot.color_labels.get("#e6007e").map(String::as_str),
            Some("Lunes Mañana")
        );
    }

    #[test]
    fn empty_mark_clears_graph_cell() {
        let mut input = request();
        input.marks = vec![MarkInput {
            character: "MARTA".to_owned(),
            take: "1".to_owned(),
            mark: String::new(),
        }];
        let snapshot = project_analyze(input).expect("análisis");
        let row = snapshot
            .graph
            .rows
            .iter()
            .find(|row| row.character == "MARTA")
            .expect("fila MARTA");
        assert!(!row.marks.contains_key("1"));
        assert_eq!(row.total, 1); // solo el take 2 cuenta
        assert_eq!(row.appearances, 1);
    }

    #[test]
    fn agenda_plan_marks_conflicts() {
        let plan = agenda_plan(AgendaRequest {
            project_total: 100,
            convocations: vec![
                ConvocationInput {
                    id: "a".to_owned(),
                    date: "2026-08-06".to_owned(),
                    shift: "Mañana".to_owned(),
                    room: "Sala 1".to_owned(),
                    technician: "Nico".to_owned(),
                    assignments: vec![AssignmentInput {
                        actor: "Ana".to_owned(),
                        characters: vec!["NATALIE".to_owned()],
                        takes: 24,
                        start_minute: 510,
                        takes_per_hour: Some(15),
                    }],
                },
                ConvocationInput {
                    id: "b".to_owned(),
                    date: "2026-08-07".to_owned(),
                    shift: "Tarde".to_owned(),
                    room: "Sala 2".to_owned(),
                    technician: "Lucía".to_owned(),
                    assignments: vec![AssignmentInput {
                        actor: "Ana".to_owned(),
                        characters: vec!["NATALIE".to_owned()],
                        takes: 10,
                        start_minute: 930,
                        takes_per_hour: Some(15),
                    }],
                },
            ],
            default_takes_per_hour: Some(15),
        })
        .expect("agenda");
        assert_eq!(plan.conflicts.len(), 1);
        assert_eq!(plan.conflicts[0].actor, "Ana");
        assert_eq!(plan.remaining_takes, 66);
    }

    #[test]
    fn revision_policy_filters_graph_and_estadillo() {
        let request = AnalyzeRequest {
            script: "TAKE #1\r\n00:00:01\r\n*A*\tBase\r\nTAKE #1A\r\n00:00:02\r\n*A*\tRevisión\r\n".into(),
            settings: None,
            fps: None,
            drop_frame: None,
            title: Some("DEMO".into()),
            subtitle: None,
            team: TeamInput::default(),
            cast: Vec::new(),
            marks: Vec::new(),
            cell_colors: Vec::new(),
            color_labels: BTreeMap::new(),
            take_states: BTreeMap::new(),
            revision_policy: Some("latest".into()),
        };
        let latest = project_analyze(request.clone()).expect("latest");
        assert_eq!(latest.counters.effective, 1);
        assert_eq!(latest.graph.take_keys, vec!["1A".to_owned()]);
        assert_eq!(latest.estadillo.total_takes, 1);

        let request = AnalyzeRequest {
            revision_policy: Some("all".into()),
            ..request
        };
        let all = project_analyze(request).expect("all");
        assert_eq!(all.counters.effective, 2);
        assert_eq!(all.estadillo.total_takes, 2);
        assert_eq!(all.graph.take_keys.len(), 2);
    }

    #[test]
    fn dubcard_validates_minimum_actors() {
        let card = dubcard_build(DubCardRequest {
            title: "DEMO".to_owned(),
            subtitle: None,
            studio: None,
            actors: vec![DubCardActorInput {
                actor: "Ana".to_owned(),
                takes: 1,
                characters: vec!["NATALIE".to_owned()],
            }],
            limit: Some(8),
            team: TeamInput::default(),
        })
        .expect("ficha");
        assert!(!card.can_export);
        assert!(card.actors.is_empty());
    }
}
