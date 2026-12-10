//! Modelo de El Gráfico: marcas por personaje y take.
//!
//! Las reglas de cómputo están en SPEC.md §4.8: `ST`, `VO`, `R` y `S` no
//! cuentan para el actor; `X` y `O` sí.

use std::collections::{BTreeMap, HashSet};

use crate::color::normalize_hex_color;
use crate::parser::Script;
use crate::production::CastIndex;

/// Marca de una celda del gráfico.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum GraphMark {
    /// Intervención normal.
    #[default]
    Normal,
    /// Take en el soundtrack.
    Soundtrack,
    /// Take de la versión original.
    OriginalVersion,
    /// Take que se repica.
    Repick,
    /// Take que se subtitula.
    Subtitle,
    /// Otra marca visual; sí cuenta para el actor.
    Other,
}

impl GraphMark {
    /// Código que se muestra en la celda.
    pub fn code(self) -> &'static str {
        match self {
            GraphMark::Normal => "X",
            GraphMark::Soundtrack => "ST",
            GraphMark::OriginalVersion => "VO",
            GraphMark::Repick => "R",
            GraphMark::Subtitle => "S",
            GraphMark::Other => "O",
        }
    }

    /// `true` si la marca suma el take al actor.
    pub fn counts_for_actor(self) -> bool {
        matches!(self, GraphMark::Normal | GraphMark::Other)
    }
}

/// Fila de un personaje en la matriz.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CharacterRow {
    /// Nombre del personaje tal como aparece en el guion.
    pub character: String,
    /// Actor asignado, si lo hay.
    pub actor: Option<String>,
    /// Color base del personaje (`#rrggbb`).
    pub color: Option<String>,
    /// Overrides de color por celda (`take -> #rrggbb`).
    pub cell_colors: BTreeMap<String, String>,
    /// Marcas alineadas con las claves de take de la matriz.
    pub marks: Vec<Option<GraphMark>>,
}

impl CharacterRow {
    /// Total de takes computables para el actor.
    pub fn total_for_actor(&self) -> usize {
        self.marks
            .iter()
            .filter(|mark| matches!(mark, Some(value) if value.counts_for_actor()))
            .count()
    }

    /// Total de apariciones, independientemente de la marca.
    pub fn total_appearances(&self) -> usize {
        self.marks.iter().filter(|mark| mark.is_some()).count()
    }

    /// Color efectivo de una celda: override individual o color del personaje.
    pub fn effective_color(&self, take: &str) -> Option<&str> {
        self.cell_colors
            .get(take)
            .map(String::as_str)
            .or(self.color.as_deref())
    }
}

/// Matriz completa: claves de take en columnas y personajes en filas.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct GraphMatrix {
    /// Claves de take en orden de documento.
    pub take_keys: Vec<String>,
    /// Filas de personajes.
    pub rows: Vec<CharacterRow>,
}

/// Alias de dominio en español para El Gráfico.
pub type Grafico = GraphMatrix;

impl GraphMatrix {
    /// Construye la matriz a partir de un guion parseado, sin reparto.
    pub fn from_script(script: &Script) -> Self {
        Self::build(script, None)
    }

    /// Construye la matriz a partir de un guion y un índice de reparto.
    pub fn from_script_with_cast(script: &Script, cast: &CastIndex) -> Self {
        Self::build(script, Some(cast))
    }

    fn build(script: &Script, cast: Option<&CastIndex>) -> Self {
        let take_keys: Vec<String> = script.takes.iter().map(|take| take.key()).collect();

        let mut order: Vec<String> = Vec::new();
        let mut seen: HashSet<String> = HashSet::new();
        for take in &script.takes {
            for character in &take.characters {
                if seen.insert(character.clone()) {
                    order.push(character.clone());
                }
            }
        }

        let rows = order
            .into_iter()
            .map(|character| {
                let marks = script
                    .takes
                    .iter()
                    .map(|take| take.has_character(&character).then_some(GraphMark::Normal))
                    .collect();
                let member = cast.and_then(|index| index.get(&character));
                CharacterRow {
                    character,
                    actor: member.and_then(|item| item.actor.clone()),
                    color: member
                        .and_then(|item| item.color.as_deref())
                        .and_then(normalize_hex_color),
                    cell_colors: BTreeMap::new(),
                    marks,
                }
            })
            .collect();

        Self { take_keys, rows }
    }

    /// Incorpora los overrides de color por celda.
    ///
    /// La clave usa el formato `personaje\u{0}take`, igual que el proyecto.
    /// Los colores se normalizan y se descartan los que no son hexadecimales.
    pub fn apply_cell_colors(&mut self, cell_colors: &BTreeMap<String, String>) {
        let take_keys = self.take_keys.clone();
        for row in &mut self.rows {
            row.cell_colors.clear();
            for key in &take_keys {
                let composite = format!("{}\u{0}{key}", row.character);
                let Some(raw) = cell_colors.get(&composite) else {
                    continue;
                };
                if let Some(color) = normalize_hex_color(raw) {
                    row.cell_colors.insert(key.clone(), color);
                }
            }
        }
    }

    /// Totales por take (cuántos personajes intervienen en cada columna).
    pub fn take_totals(&self) -> Vec<usize> {
        (0..self.take_keys.len())
            .map(|index| {
                self.rows
                    .iter()
                    .filter(|row| row.marks.get(index).is_some_and(Option::is_some))
                    .count()
            })
            .collect()
    }

    /// Totales por personaje para el actor.
    pub fn actor_totals(&self) -> Vec<usize> {
        self.rows.iter().map(CharacterRow::total_for_actor).collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn marks_map_to_expected_codes() {
        assert_eq!(GraphMark::Normal.code(), "X");
        assert_eq!(GraphMark::Soundtrack.code(), "ST");
        assert_eq!(GraphMark::OriginalVersion.code(), "VO");
        assert_eq!(GraphMark::Repick.code(), "R");
        assert_eq!(GraphMark::Subtitle.code(), "S");
        assert_eq!(GraphMark::Other.code(), "O");
    }

    #[test]
    fn only_normal_and_other_count_for_actor() {
        assert!(GraphMark::Normal.counts_for_actor());
        assert!(GraphMark::Other.counts_for_actor());
        assert!(!GraphMark::Soundtrack.counts_for_actor());
        assert!(!GraphMark::OriginalVersion.counts_for_actor());
        assert!(!GraphMark::Repick.counts_for_actor());
        assert!(!GraphMark::Subtitle.counts_for_actor());
    }

    #[test]
    fn computes_row_and_column_totals() {
        let matrix = GraphMatrix {
            take_keys: vec!["1".into(), "2".into(), "3".into()],
            rows: vec![
                CharacterRow {
                    character: "MARTA".into(),
                    actor: Some("Eva".into()),
                    color: None,
                    cell_colors: BTreeMap::new(),
                    marks: vec![Some(GraphMark::Normal), None, Some(GraphMark::Other)],
                },
                CharacterRow {
                    character: "JACK".into(),
                    actor: Some("Pedro".into()),
                    color: None,
                    cell_colors: BTreeMap::new(),
                    marks: vec![Some(GraphMark::Normal), Some(GraphMark::Soundtrack), None],
                },
            ],
        };
        assert_eq!(matrix.actor_totals(), vec![2, 1]);
        assert_eq!(matrix.take_totals(), vec![2, 1, 1]);
    }

    #[test]
    fn builds_matrix_from_parsed_script() {
        use crate::parser::{parse_script, ParseOptions};

        let script = parse_script(
            "TAKE #1\r\n00:00:10\r\n*MARTA*\tHola.\r\n*JACK*\tAdiós.\r\n\
             TAKE #2\r\n00:00:20\r\n*MARTA*\tOtra vez.\r\n",
            &ParseOptions::default(),
        );
        let matrix = GraphMatrix::from_script(&script);
        assert_eq!(matrix.take_keys, vec!["1".to_owned(), "2".to_owned()]);
        assert_eq!(matrix.rows.len(), 2);
        assert_eq!(matrix.actor_totals(), vec![2, 1]);
        assert_eq!(matrix.take_totals(), vec![2, 1]);
        assert_eq!(matrix.rows[0].character, "MARTA");
        assert_eq!(matrix.rows[1].character, "JACK");
    }

    #[test]
    fn applies_cast_actor_and_color() {
        use crate::parser::{parse_script, ParseOptions};
        use crate::production::{CastIndex, CastMember};

        let script = parse_script(
            "TAKE #1\r\n00:00:10\r\n*MARTA*\tHola.\r\n",
            &ParseOptions::default(),
        );
        let cast = CastIndex::from_members([CastMember {
            character: "MARTA".into(),
            actor: Some("Eva López".into()),
            takes: 1,
            pending: 0,
            color: Some("#ff0000".into()),
            is_subtitle: false,
        }]);
        let matrix = GraphMatrix::from_script_with_cast(&script, &cast);
        assert_eq!(matrix.rows[0].actor.as_deref(), Some("Eva López"));
        assert_eq!(matrix.rows[0].color.as_deref(), Some("#ff0000"));
    }

    #[test]
    fn applies_and_normalizes_cell_color_overrides() {
        use crate::parser::{parse_script, ParseOptions};

        let script = parse_script(
            "TAKE #1\r\n00:00:10\r\n*MARTA*\tHola.\r\n\
             TAKE #2\r\n00:00:20\r\n*MARTA*\tOtra vez.\r\n",
            &ParseOptions::default(),
        );
        let mut matrix = GraphMatrix::from_script(&script);
        matrix.apply_cell_colors(&BTreeMap::from([(
            "MARTA\u{0}2".to_owned(),
            "#E6007E".to_owned(),
        )]));
        assert_eq!(matrix.rows[0].cell_colors.get("2").map(String::as_str), Some("#e6007e"));
        assert_eq!(matrix.rows[0].effective_color("2"), Some("#e6007e"));
        assert_eq!(matrix.rows[0].effective_color("1"), None);
    }
}
