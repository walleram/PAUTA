//! Estadísticas de líneas y takes calculadas desde el guion parseado.
//!
//! Es la fuente única para el contador en vivo, El Gráfico y el Estadillo. No
//! reinterpreta el texto: solo agrega las líneas ya clasificadas por `parser`.

use std::collections::BTreeMap;

use crate::parser::{Script, ScriptLineKind};

/// Métricas de un personaje.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct CharacterStats {
    /// Líneas de intervención (incluye líneas sin texto tras el personaje).
    pub lines: usize,
    /// Takes en los que aparece, una vez por take.
    pub takes: usize,
    /// Palabras de diálogo.
    pub dialogue_words: usize,
}

/// Resumen completo de líneas y takes de un guion.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct ScriptStats {
    /// Líneas físicas del documento.
    pub total_lines: usize,
    /// Líneas no vacías.
    pub non_empty_lines: usize,
    /// Cabeceras de take.
    pub takes: usize,
    /// Takes sin TC válido o sin TC.
    pub takes_without_timecode: usize,
    /// Subtítulos detectados.
    pub subtitles: usize,
    /// Líneas de personaje con texto.
    pub dialogue_lines: usize,
    /// Líneas de acción o texto literal.
    pub action_lines: usize,
    /// Líneas de personaje, incluidas las vacías.
    pub character_entries: usize,
    /// Palabras de diálogo.
    pub dialogue_words: usize,
    /// Palabras de acción.
    pub action_words: usize,
    /// Métricas por personaje, ordenadas por nombre.
    pub characters: BTreeMap<String, CharacterStats>,
    /// Líneas no vacías por take, en orden de documento.
    pub lines_per_take: Vec<usize>,
}

impl ScriptStats {
    /// Calcula las métricas de un guion ya parseado.
    pub fn from_script(script: &Script) -> Self {
        let mut stats = Self {
            total_lines: script.document.lines.len(),
            takes: script.takes.len(),
            takes_without_timecode: script
                .takes
                .iter()
                .filter(|take| match &take.timecode {
                    Some(raw) => raw
                        .to_timecode_with_drop(
                            script.options.fps,
                            Some(raw.drop_frame || script.options.drop_frame),
                        )
                        .is_err(),
                    None => true,
                })
                .count(),
            subtitles: script.subtitles().len(),
            ..Self::default()
        };

        for line in &script.document.lines {
            if !line.raw.trim().is_empty() {
                stats.non_empty_lines += 1;
            }
            match &line.kind {
                ScriptLineKind::Character(character) => {
                    stats.character_entries += 1;
                    let words = word_count(&character.text);
                    stats.dialogue_words += words;
                    if !character.text.trim().is_empty() {
                        stats.dialogue_lines += 1;
                    }
                    let entry = stats.characters.entry(character.name.clone()).or_default();
                    entry.lines += 1;
                    entry.dialogue_words += words;
                }
                ScriptLineKind::Text => {
                    stats.action_lines += 1;
                    stats.action_words += word_count(&line.raw);
                }
                _ => {}
            }
        }

        for (character, takes) in script.character_take_counts() {
            stats.characters.entry(character).or_default().takes = takes;
        }
        for take in &script.takes {
            for character in &take.characters {
                stats.characters.entry(character.clone()).or_default();
            }
        }

        stats.lines_per_take = script
            .takes
            .iter()
            .map(|take| {
                script
                    .document
                    .lines
                    .get(take.header_line..take.end_line)
                    .map(|lines| lines.iter().filter(|line| !line.raw.trim().is_empty()).count())
                    .unwrap_or(0)
            })
            .collect();

        stats
    }

    /// Suma de palabras de diálogo y acción.
    pub fn total_words(&self) -> usize {
        self.dialogue_words + self.action_words
    }

    /// Número de personajes distintos.
    pub fn character_count(&self) -> usize {
        self.characters.len()
    }
}

fn word_count(text: &str) -> usize {
    text.split_whitespace().count()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::parser::{parse_script, ParseOptions};

    fn script() -> Script {
        parse_script(
            "-----------------------------------------------------------------------------------\r\n\
             TAKE #1\r\n\
             00:00:10\r\n\
             *MARTA*\tHola, ¿qué tal?\r\n\
             *JACK*\tBien.\r\n\
             El avión aterriza.\r\n\
             \r\n\
             -----------------------------------------------------------------------------------\r\n\
             TAKE #2\r\n\
             *MARTA*\tOtra vez.\r\n",
            &ParseOptions::default(),
        )
    }

    #[test]
    fn counts_lines_takes_and_words() {
        let stats = ScriptStats::from_script(&script());
        assert_eq!(stats.takes, 2);
        assert_eq!(stats.takes_without_timecode, 1);
        assert_eq!(stats.dialogue_lines, 3);
        assert_eq!(stats.character_entries, 3);
        assert_eq!(stats.action_lines, 1);
        assert_eq!(stats.non_empty_lines, 9);
        assert_eq!(stats.characters.get("MARTA").map(|item| item.lines), Some(2));
        assert_eq!(stats.characters.get("MARTA").map(|item| item.takes), Some(2));
        assert_eq!(stats.characters.get("JACK").map(|item| item.takes), Some(1));
        assert_eq!(stats.lines_per_take, vec![6, 2]);
        assert_eq!(stats.total_words(), 9);
    }

    #[test]
    fn character_count_is_distinct() {
        let stats = ScriptStats::from_script(&script());
        assert_eq!(stats.character_count(), 2);
    }
}
