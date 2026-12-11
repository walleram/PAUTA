//! Estadillo de producción (SPEC.md §4.7).
//!
//! Agrega los takes del guion por personaje, actor, color y rollo, y calcula
//! las dos estimaciones de duración (sala normal y banda aparte) a partir de
//! `settings`. No modifica el guion ni el reparto.

use std::collections::{BTreeMap, BTreeSet};

use crate::parser::Script;
use crate::production::CastIndex;
use crate::settings::LegacySettings;
use crate::stats::ScriptStats;

/// Fila del estadillo por personaje.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct EstadilloRow {
    /// Personaje.
    pub character: String,
    /// Actor asignado.
    pub actor: Option<String>,
    /// Color del gráfico.
    pub color: Option<String>,
    /// Takes del personaje.
    pub takes: u32,
    /// Takes pendientes.
    pub pending: u32,
    /// Líneas de intervención.
    pub lines: u32,
    /// Rollos en los que aparece, sin duplicados y en orden.
    pub rolls: Vec<u32>,
}

/// Total agregado por actor.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ActorTotal {
    /// Actor, o `None` para personajes sin asignar.
    pub actor: Option<String>,
    /// Takes sumados.
    pub takes: u32,
    /// Líneas de diálogo sumadas.
    pub lines: u32,
    /// Personajes del actor.
    pub characters: Vec<String>,
}

/// Total agregado por color.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ColorTotal {
    /// Color del gráfico (`None` = sin color).
    pub color: Option<String>,
    /// Nombre opcional de la leyenda de convocatorias.
    pub label: Option<String>,
    /// Takes sumados.
    pub takes: u32,
    /// Claves de take con ese color efectivo.
    pub take_keys: Vec<String>,
    /// Personajes con ese color.
    pub characters: Vec<String>,
}

/// Total agregado por rollo/bobina.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RollTotal {
    /// Número de rollo.
    pub roll: u32,
    /// Takes del rollo.
    pub takes: u32,
    /// Personajes que intervienen.
    pub characters: Vec<String>,
}

/// Estimación de tiempo para un rendimiento dado.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TimeEstimate {
    /// Takes computados.
    pub takes: u32,
    /// Takes por hora.
    pub takes_per_hour: u32,
    /// Minutos estimados, redondeados hacia arriba.
    pub minutes: u32,
}

impl TimeEstimate {
    /// Calcula la estimación si `takes_per_hour` es positivo.
    pub fn from_takes(takes: u32, takes_per_hour: i64) -> Option<Self> {
        if takes_per_hour <= 0 {
            return None;
        }
        let per_hour = u32::try_from(takes_per_hour).unwrap_or(u32::MAX);
        let minutes = (u64::from(takes) * 60 + u64::from(per_hour) - 1) / u64::from(per_hour);
        Some(Self {
            takes,
            takes_per_hour: per_hour,
            minutes: u32::try_from(minutes).unwrap_or(u32::MAX),
        })
    }
}

/// Estadillo completo del proyecto.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct Estadillo {
    /// Filas por personaje, ordenadas por takes descendente.
    pub rows: Vec<EstadilloRow>,
    /// Totales por actor.
    pub actors: Vec<ActorTotal>,
    /// Totales por color.
    pub colors: Vec<ColorTotal>,
    /// Totales por rollo.
    pub rolls: Vec<RollTotal>,
    /// Métricas de líneas y takes del guion.
    pub stats: ScriptStats,
    /// Estimación con `settings.takes_per_hour`.
    pub normal: Option<TimeEstimate>,
    /// Estimación con `settings.takes_per_hour_banda_aparte`.
    pub banda_aparte: Option<TimeEstimate>,
}

impl Estadillo {
    /// Construye el estadillo desde el guion, el reparto y `settings`.
    pub fn from_script(script: &Script, cast: &CastIndex, settings: &LegacySettings) -> Self {
        Self::from_script_with_colors(
            script,
            cast,
            settings,
            &BTreeMap::new(),
            &BTreeMap::new(),
        )
    }

    /// Construye el estadillo aplicando overrides de color por celda y la
    /// leyenda de colores del proyecto.
    pub fn from_script_with_colors(
        script: &Script,
        cast: &CastIndex,
        settings: &LegacySettings,
        cell_colors: &BTreeMap<String, String>,
        color_labels: &BTreeMap<String, String>,
    ) -> Self {
        let stats = ScriptStats::from_script(script);
        let mut characters = stats.characters.clone();
        for member in cast.values() {
            let entry = characters
                .entry(member.character.clone())
                .or_insert_with(crate::stats::CharacterStats::default);
            if entry.takes == 0 {
                entry.takes = member.takes as usize;
            }
        }
        let mut rows: Vec<EstadilloRow> = characters
            .iter()
            .map(|(character, character_stats)| {
                let member = cast.get(character);
                EstadilloRow {
                    character: character.clone(),
                    actor: member.and_then(|item| item.actor.clone()),
                    color: member
                        .and_then(|item| item.color.as_deref())
                        .and_then(crate::color::normalize_hex_color),
                    takes: saturating_u32(character_stats.takes),
                    pending: member.map(|item| item.pending).unwrap_or(0),
                    lines: saturating_u32(character_stats.lines),
                    rolls: rolls_for(script, character),
                }
            })
            .collect();
        rows.sort_by(|left, right| {
            right
                .takes
                .cmp(&left.takes)
                .then_with(|| left.character.cmp(&right.character))
        });

        let total_takes = rows.iter().map(|row| row.takes).sum::<u32>();
        let normal = TimeEstimate::from_takes(total_takes, settings.takes_per_hour());
        let banda_aparte =
            TimeEstimate::from_takes(total_takes, settings.takes_per_hour_banda_aparte());

        let colors = effective_color_totals(script, &rows, cast, cell_colors, color_labels);

        Self {
            actors: actor_totals(&rows),
            colors,
            rolls: roll_totals(script),
            rows,
            stats,
            normal,
            banda_aparte,
        }
    }

    /// Takes totales del proyecto (suma por personaje).
    pub fn total_takes(&self) -> u32 {
        self.rows.iter().map(|row| row.takes).sum()
    }

    /// Takes pendientes del proyecto.
    pub fn total_pending(&self) -> u32 {
        self.rows.iter().map(|row| row.pending).sum()
    }

    /// Filas de un actor concreto.
    pub fn rows_for_actor(&self, actor: &str) -> Vec<&EstadilloRow> {
        self.rows
            .iter()
            .filter(|row| row.actor.as_deref() == Some(actor))
            .collect()
    }

    /// Informe completo en texto plano (secciones 1-5 del Estadillo).
    pub fn to_text(&self) -> String {
        let mut output = String::new();
        output.push_str("ESTADILLO DE PRODUCCION\r\n");
        output.push_str(&format!(
            "Takes totales: {}\tPendientes: {}\r\n",
            self.total_takes(),
            self.total_pending()
        ));
        if let Some(normal) = &self.normal {
            output.push_str(&format!(
                "Tiempo estimado sala normal: {} min ({} takes/hora)\r\n",
                normal.minutes, normal.takes_per_hour
            ));
        }
        output.push_str("\r\n1. RECUENTO DE TAKES POR COLORES / CONVOCATORIAS\r\n");
        output.push_str("Color\tLeyenda\tTakes\tTakes detallados\tPersonajes\r\n");
        for color in &self.colors {
            output.push_str(&format!(
                "{}\t{}\t{}\t{}\t{}\r\n",
                color
                    .color
                    .as_deref()
                    .unwrap_or("Sin asignar / Pendientes de convocatoria"),
                color.label.as_deref().unwrap_or(""),
                color.takes,
                color.take_keys.join(" "),
                color.characters.join(", ")
            ));
        }
        output.push_str("\r\n2. RECUENTO DE TAKES POR PERSONAJE\r\n");
        output.push_str("Personaje\tActor\tTakes\tPendientes\tLineas\tRollos\r\n");
        for row in &self.rows {
            output.push_str(&format!(
                "{}\t{}\t{}\t{}\t{}\t{}\r\n",
                row.character,
                row.actor.as_deref().unwrap_or("Sin asignar"),
                row.takes,
                row.pending,
                row.lines,
                row.rolls
                    .iter()
                    .map(u32::to_string)
                    .collect::<Vec<_>>()
                    .join(" ")
            ));
        }
        output.push_str("\r\n3. RECUENTO DE TAKES POR ACTOR\r\n");
        output.push_str("Actor\tTakes\tLineas\tPersonajes\r\n");
        for actor in &self.actors {
            output.push_str(&format!(
                "{}\t{}\t{}\t{}\r\n",
                actor.actor.as_deref().unwrap_or("Sin asignar"),
                actor.takes,
                actor.lines,
                actor.characters.join(", ")
            ));
        }
        output.push_str("\r\n4. RECUENTO DE TAKES POR ROLLOS / BOBINAS\r\n");
        output.push_str("Rollo\tTakes\tPersonajes\r\n");
        for roll in &self.rolls {
            output.push_str(&format!(
                "{}\t{}\t{}\r\n",
                roll.roll,
                roll.takes,
                roll.characters.join(", ")
            ));
        }
        output.push_str("\r\n5. RECUENTO DE LINEAS POR ACTOR Y PERSONAJE\r\n");
        output.push_str("Actor\tPersonaje\tLineas\r\n");
        for row in &self.rows {
            output.push_str(&format!(
                "{}\t{}\t{}\r\n",
                row.actor.as_deref().unwrap_or("Sin asignar"),
                row.character,
                row.lines
            ));
        }
        output
    }
}

fn saturating_u32(value: usize) -> u32 {
    u32::try_from(value).unwrap_or(u32::MAX)
}

fn rolls_for(script: &Script, character: &str) -> Vec<u32> {
    let mut rolls = Vec::new();
    for take in &script.takes {
        if take.has_character(character) {
            if let Some(roll) = take.roll {
                if !rolls.contains(&roll) {
                    rolls.push(roll);
                }
            }
        }
    }
    rolls
}

fn actor_totals(rows: &[EstadilloRow]) -> Vec<ActorTotal> {
    let mut grouped: BTreeMap<Option<String>, (u32, u32, BTreeSet<String>)> = BTreeMap::new();
    for row in rows {
        let entry = grouped.entry(row.actor.clone()).or_default();
        entry.0 += row.takes;
        entry.1 += row.lines;
        entry.2.insert(row.character.clone());
    }
    let mut totals: Vec<ActorTotal> = grouped
        .into_iter()
        .map(|(actor, (takes, lines, characters))| ActorTotal {
            actor,
            takes,
            lines,
            characters: characters.into_iter().collect(),
        })
        .collect();
    totals.sort_by(|left, right| {
        right
            .takes
            .cmp(&left.takes)
            .then_with(|| left.actor.cmp(&right.actor))
    });
    totals
}

/// Agrupa por color efectivo: override de celda o color del personaje.
fn effective_color_totals(
    script: &Script,
    rows: &[EstadilloRow],
    cast: &CastIndex,
    cell_colors: &BTreeMap<String, String>,
    labels: &BTreeMap<String, String>,
) -> Vec<ColorTotal> {
    let mut grouped: BTreeMap<Option<String>, (u32, BTreeSet<String>, BTreeSet<String>)> =
        BTreeMap::new();
    let mut seen = BTreeSet::new();

    for take in &script.takes {
        let take_key = take.key();
        for character in &take.characters {
            seen.insert(character.clone());
            let override_key = format!("{character}\u{0}{take_key}");
            let color = cell_colors
                .get(&override_key)
                .and_then(|value| crate::color::normalize_hex_color(value))
                .or_else(|| {
                    cast.color_for(character)
                        .and_then(crate::color::normalize_hex_color)
                });
            let entry = grouped.entry(color).or_default();
            entry.0 += 1;
            entry.1.insert(character.clone());
            entry.2.insert(take_key.clone());
        }
    }

    // Personajes con takes de una base legacy que no aparecen en el guion.
    for row in rows {
        if seen.contains(&row.character) || row.takes == 0 {
            continue;
        }
        let entry = grouped.entry(row.color.clone()).or_default();
        entry.0 += row.takes;
        entry.1.insert(row.character.clone());
    }

    sorted_color_totals(grouped, labels)
}

fn sorted_color_totals(
    grouped: BTreeMap<Option<String>, (u32, BTreeSet<String>, BTreeSet<String>)>,
    labels: &BTreeMap<String, String>,
) -> Vec<ColorTotal> {
    let mut totals: Vec<ColorTotal> = grouped
        .into_iter()
        .map(|(color, (takes, characters, take_keys))| {
            let label = color
                .as_deref()
                .and_then(|value| crate::color::color_label(value, labels))
                .map(str::to_owned);
            ColorTotal {
                color,
                label,
                takes,
                take_keys: take_keys.into_iter().collect(),
                characters: characters.into_iter().collect(),
            }
        })
        .collect();
    totals.sort_by(|left, right| {
        right
            .takes
            .cmp(&left.takes)
            .then_with(|| left.color.cmp(&right.color))
    });
    totals
}

fn roll_totals(script: &Script) -> Vec<RollTotal> {
    let mut grouped: BTreeMap<u32, (u32, BTreeSet<String>)> = BTreeMap::new();
    for take in &script.takes {
        let Some(roll) = take.roll else {
            continue;
        };
        let entry = grouped.entry(roll).or_default();
        for character in &take.characters {
            entry.0 += 1;
            entry.1.insert(character.clone());
        }
    }
    grouped
        .into_iter()
        .map(|(roll, (takes, characters))| RollTotal {
            roll,
            takes,
            characters: characters.into_iter().collect(),
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::parser::{parse_script, ParseOptions};
    use crate::production::{CastIndex, CastMember};

    fn script() -> Script {
        parse_script(
            "ROLLO #1\r\n\
             TAKE #1\r\n00:00:10\r\n\
             *MARTA*\tHola.\r\n\
             *JACK*\tAdiós.\r\n\
             ROLLO #2\r\n\
             TAKE #2\r\n00:00:20\r\n\
             *MARTA*\tOtra vez.\r\n",
            &ParseOptions::default(),
        )
    }

    fn cast() -> CastIndex {
        CastIndex::from_members([
            CastMember {
                character: "MARTA".into(),
                actor: Some("Eva López".into()),
                takes: 2,
                pending: 1,
                color: Some("#ff0000".into()),
                is_subtitle: false,
            },
            CastMember {
                character: "JACK".into(),
                actor: Some("Pedro González".into()),
                takes: 1,
                pending: 0,
                color: Some("#0000ff".into()),
                is_subtitle: false,
            },
        ])
    }

    fn settings() -> LegacySettings {
        LegacySettings::from_bytes(include_bytes!("../../../_referencia_original/settings"))
            .expect("settings válido")
    }

    #[test]
    fn aggregates_rows_actors_colors_and_rolls() {
        let estadillo = Estadillo::from_script(&script(), &cast(), &settings());
        assert_eq!(estadillo.rows.len(), 2);
        assert_eq!(estadillo.rows[0].character, "MARTA");
        assert_eq!(estadillo.rows[0].takes, 2);
        assert_eq!(estadillo.rows[0].pending, 1);
        assert_eq!(estadillo.rows[0].rolls, vec![1, 2]);
        assert_eq!(estadillo.rows[1].character, "JACK");
        assert_eq!(estadillo.rows[1].takes, 1);
        assert_eq!(estadillo.total_takes(), 3);
        assert_eq!(estadillo.total_pending(), 1);

        assert_eq!(estadillo.actors[0].actor.as_deref(), Some("Eva López"));
        assert_eq!(estadillo.actors[0].takes, 2);
        assert_eq!(estadillo.colors[0].color.as_deref(), Some("#ff0000"));
        assert_eq!(estadillo.rolls.len(), 2);
        assert_eq!(estadillo.rolls[0].roll, 1);
        assert_eq!(estadillo.rolls[0].takes, 2);
        assert_eq!(estadillo.rolls[1].takes, 1);
    }

    #[test]
    fn effective_colors_apply_cell_overrides_and_labels() {
        let cell_colors = BTreeMap::from([(
            "JACK\u{0}1".to_owned(),
            "#E6007E".to_owned(),
        )]);
        let labels = BTreeMap::from([(
            "#e6007e".to_owned(),
            "Lunes Mañana".to_owned(),
        )]);
        let estadillo =
            Estadillo::from_script_with_colors(&script(), &cast(), &settings(), &cell_colors, &labels);
        let magenta = estadillo
            .colors
            .iter()
            .find(|total| total.color.as_deref() == Some("#e6007e"))
            .expect("color con override");
        assert_eq!(magenta.takes, 1);
        assert_eq!(magenta.take_keys, vec!["1".to_owned()]);
        assert_eq!(magenta.label.as_deref(), Some("Lunes Mañana"));
        assert_eq!(magenta.characters, vec!["JACK".to_owned()]);

        let red = estadillo
            .colors
            .iter()
            .find(|total| total.color.as_deref() == Some("#ff0000"))
            .expect("color base de MARTA");
        assert_eq!(red.takes, 2);
        assert_eq!(red.label, None);
    }

    #[test]
    fn estimates_normal_and_banda_aparte() {
        let estadillo = Estadillo::from_script(&script(), &cast(), &settings());
        assert_eq!(
            estadillo.normal,
            Some(TimeEstimate {
                takes: 3,
                takes_per_hour: 10,
                minutes: 18,
            })
        );
        assert_eq!(
            estadillo.banda_aparte,
            Some(TimeEstimate {
                takes: 3,
                takes_per_hour: 30,
                minutes: 6,
            })
        );
    }

    #[test]
    fn rows_for_actor_filters() {
        let estadillo = Estadillo::from_script(&script(), &cast(), &settings());
        assert_eq!(estadillo.rows_for_actor("Eva López").len(), 1);
        assert_eq!(estadillo.rows_for_actor("Nadie").len(), 0);
    }
}
