//! Pautado automático adaptativo (SPEC.md §3.5.1).
//!
//! El motor es puro: recibe el texto reparado (sin takes) y devuelve el guion
//! pautado con cabeceras `TAKE #n`. La UI se limita a previsualizar y confirmar.
//!
//! Reglas implementadas:
//! - Longitud objetivo por take.
//! - Máximo de líneas de un mismo personaje.
//! - Corte preferente tras los caracteres de respeto.
//! - Corte tolerante: adelanta si la siguiente línea es muy larga y añade una
//!   línea si la siguiente es muy corta.
//! - Pautado por personaje y re-pautado desde una línea.

use thiserror::Error;

use crate::parser::LEGACY_SEPARATOR;

/// Error de configuración o de ejecución del pautado.
#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum BreakdownError {
    /// La longitud objetivo debe ser al menos 1.
    #[error("la longitud del take debe ser mayor que cero")]
    InvalidTargetLines,
    /// El máximo por personaje no puede ser cero si está activo.
    #[error("el máximo de líneas por personaje debe ser mayor que cero")]
    InvalidCharacterLimit,
    /// Los umbrales de tolerancia no son coherentes.
    #[error("el umbral corto debe ser menor que el umbral largo")]
    InvalidThresholds,
    /// Un carácter de respeto no puede ser un salto de línea.
    #[error("los caracteres de respeto no pueden contener saltos de línea")]
    InvalidRespectCharacters,
    /// El guion ya contiene takes.
    #[error("el pautado automático exige un texto sin takes; elimina las cabeceras TAKE #n")]
    TakesPresent,
    /// No hay líneas que pautar.
    #[error("el texto no contiene líneas para pautar")]
    EmptyText,
    /// La línea de inicio del re-pautado está fuera del documento.
    #[error("línea de re-pautado fuera del documento: {0}")]
    InvalidStartLine(usize),
}

/// Parámetros del Pautado Automático Adaptativo.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BreakdownConfig {
    /// Líneas objetivo por take ("Cortar cada").
    pub target_lines: usize,
    /// Máximo de líneas de un solo personaje, si está activo.
    pub max_lines_per_character: Option<usize>,
    /// Caracteres tras los que se permite cortar (`.,;()/\…`).
    pub respect_characters: String,
    /// Activa el corte tolerante/generoso.
    pub tolerant: bool,
    /// Cortar antes si la siguiente línea supera este número de caracteres.
    pub long_line_threshold: usize,
    /// Añadir una línea si la siguiente tiene menos de este número.
    pub short_line_threshold: usize,
}

impl Default for BreakdownConfig {
    fn default() -> Self {
        Self {
            target_lines: 9,
            max_lines_per_character: None,
            respect_characters: ".,;()/\\?¿!¡…".to_owned(),
            tolerant: true,
            long_line_threshold: 45,
            short_line_threshold: 20,
        }
    }
}

impl BreakdownConfig {
    /// Valida los parámetros antes de ejecutar el pautado.
    pub fn validate(&self) -> Result<(), BreakdownError> {
        if self.target_lines == 0 {
            return Err(BreakdownError::InvalidTargetLines);
        }
        if self.max_lines_per_character == Some(0) {
            return Err(BreakdownError::InvalidCharacterLimit);
        }
        if self.tolerant && self.short_line_threshold >= self.long_line_threshold {
            return Err(BreakdownError::InvalidThresholds);
        }
        if self.respect_characters.contains('\n') || self.respect_characters.contains('\r') {
            return Err(BreakdownError::InvalidRespectCharacters);
        }
        Ok(())
    }
}

/// Contadores del informe de pautado que muestra el diálogo.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct BreakdownStats {
    /// Líneas de cabecera/separador insertadas.
    pub lines_added: usize,
    /// Líneas vacías o separadores retirados del texto original.
    pub lines_removed: usize,
    /// Líneas totales del texto resultante.
    pub total_lines: usize,
    /// Takes generados.
    pub takes: usize,
    /// Personajes distintos detectados.
    pub characters: usize,
}

/// Resultado del pautado.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BreakdownResult {
    /// Texto pautado con terminadores CRLF.
    pub text: String,
    /// Informe para la previsualización.
    pub stats: BreakdownStats,
}

impl BreakdownResult {
    /// `true` si el resultado tiene takes.
    pub fn is_empty(&self) -> bool {
        self.stats.takes == 0
    }
}

/// Repara asteriscos: convierte `PERSONAJE<TAB>Texto` en `*PERSONAJE*<TAB>Texto`.
///
/// Solo actúa cuando el prefijo parece un nombre (sin minúsculas), para no
/// confundir líneas de acción con personajes.
pub fn repair_characters(input: &str) -> String {
    let mut output = Vec::new();
    for line in normalize_lines(input) {
        output.push(repair_line(&line));
    }
    join_crlf(&output)
}

/// Elimina las líneas vacías del texto (menú Comandos Especiales).
pub fn remove_empty_lines(input: &str) -> String {
    let lines: Vec<String> = normalize_lines(input)
        .into_iter()
        .filter(|line| !line.trim().is_empty())
        .collect();
    join_crlf(&lines)
}

/// Retira las cabeceras `TAKE #n`, sus TC y los separadores.
///
/// Devuelve el texto y el número de líneas retiradas. Es la operación
/// "Recupera Texto Original" del diálogo de pautado.
pub fn strip_take_headers(input: &str) -> (String, usize) {
    let mut output = Vec::new();
    let mut removed = 0usize;
    let mut expect_timecode = false;
    for line in normalize_lines(input) {
        let trimmed = line.trim();
        if is_take_header(trimmed) {
            removed += 1;
            expect_timecode = true;
            continue;
        }
        if expect_timecode {
            if looks_like_timecode(trimmed) {
                removed += 1;
                expect_timecode = false;
                continue;
            }
            expect_timecode = false;
        }
        if is_separator(trimmed) {
            removed += 1;
            continue;
        }
        output.push(line);
    }
    (join_crlf(&output), removed)
}

/// Pautado adaptativo sobre un texto sin takes.
pub fn adaptive_breakdown(
    input: &str,
    config: &BreakdownConfig,
) -> Result<BreakdownResult, BreakdownError> {
    config.validate()?;
    let prepared = prepare_lines(input)?;
    build_takes(&prepared.lines, prepared.removed, config, 1, CutStrategy::Adaptive)
}

/// Pautado inteligente: agrupa hasta `target_lines` respetando réplicas
/// cortas y cambios rápidos de interlocutor.
pub fn smart_breakdown(
    input: &str,
    config: &BreakdownConfig,
) -> Result<BreakdownResult, BreakdownError> {
    config.validate()?;
    let prepared = prepare_lines(input)?;
    build_takes(&prepared.lines, prepared.removed, config, 1, CutStrategy::Smart)
}

/// Pautado por personaje: un take por intervención (bloque de un personaje).
pub fn breakdown_by_character(input: &str) -> Result<BreakdownResult, BreakdownError> {
    let prepared = prepare_lines(input)?;
    let config = BreakdownConfig {
        target_lines: usize::MAX,
        max_lines_per_character: None,
        tolerant: false,
        ..BreakdownConfig::default()
    };
    build_takes(&prepared.lines, prepared.removed, &config, 1, CutStrategy::ByCharacter)
}

/// Re-pautado desde una línea (0-based) hasta el final.
///
/// Conserva el texto anterior intacto, retira los takes del tramo restante y
/// los vuelve a generar con la configuración indicada.
pub fn repautar(
    input: &str,
    start_line: usize,
    config: &BreakdownConfig,
) -> Result<BreakdownResult, BreakdownError> {
    config.validate()?;
    let lines = normalize_lines(input);
    if start_line > lines.len() {
        return Err(BreakdownError::InvalidStartLine(start_line));
    }
    let (prefix, suffix) = lines.split_at(start_line);
    let suffix_text = join_crlf(suffix);
    let (suffix_clean, removed) = strip_take_headers(&suffix_text);
    let prepared = prepare_lines(&suffix_clean)?;

    let prefix_takes = prefix
        .iter()
        .filter(|line| is_take_header(line.trim()))
        .count();
    let mut result = build_takes(
        &prepared.lines,
        prepared.removed + removed,
        config,
        prefix_takes as u32 + 1,
        CutStrategy::Adaptive,
    )?;

    let mut text = join_crlf(prefix);
    if !text.is_empty() && !text.ends_with("\r\n") {
        text.push_str("\r\n");
    }
    text.push_str(&result.text);
    result.text = text;
    result.stats.lines_removed += prefix.len().saturating_sub(
        prefix.iter().filter(|line| !line.trim().is_empty()).count(),
    );
    result.stats.total_lines = result.text.lines().count();
    Ok(result)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum CutStrategy {
    Adaptive,
    ByCharacter,
    Smart,
}

struct Prepared {
    lines: Vec<String>,
    removed: usize,
}

fn prepare_lines(input: &str) -> Result<Prepared, BreakdownError> {
    let mut lines = Vec::new();
    let mut removed = 0usize;
    for line in normalize_lines(input) {
        let trimmed = line.trim();
        if is_take_header(trimmed) {
            return Err(BreakdownError::TakesPresent);
        }
        if trimmed.is_empty() || is_separator(trimmed) {
            removed += 1;
            continue;
        }
        lines.push(repair_line(&line));
    }
    if lines.is_empty() {
        return Err(BreakdownError::EmptyText);
    }
    Ok(Prepared { lines, removed })
}

fn build_takes(
    lines: &[String],
    removed: usize,
    config: &BreakdownConfig,
    first_number: u32,
    strategy: CutStrategy,
) -> Result<BreakdownResult, BreakdownError> {
    let mut output: Vec<String> = Vec::new();
    let mut stats = BreakdownStats {
        lines_removed: removed,
        ..BreakdownStats::default()
    };
    let mut index = 0usize;
    let mut number = first_number;
    let mut characters: Vec<String> = Vec::new();

    while index < lines.len() {
        let cut = match strategy {
            CutStrategy::ByCharacter => character_cut(lines, index),
            CutStrategy::Adaptive => adaptive_cut(lines, index, config),
            CutStrategy::Smart => smart_cut(lines, index, config),
        };
        let cut = cut.clamp(index + 1, lines.len());
        output.push(LEGACY_SEPARATOR.to_owned());
        output.push(format!("TAKE #{number}"));
        stats.lines_added += 2;
        for line in &lines[index..cut] {
            if let Some(character) = character_name(line) {
                if !characters.iter().any(|name| name == &character) {
                    characters.push(character);
                }
            }
            output.push(line.clone());
        }
        stats.takes += 1;
        number += 1;
        index = cut;
    }

    stats.characters = characters.len();
    stats.total_lines = output.len();
    Ok(BreakdownResult {
        text: join_crlf(&output),
        stats,
    })
}

fn adaptive_cut(lines: &[String], start: usize, config: &BreakdownConfig) -> usize {
    let end = lines.len();
    let mut cut = (start + config.target_lines.max(1)).min(end);

    if let Some(max) = config.max_lines_per_character {
        let mut counts: Vec<(String, usize)> = Vec::new();
        for position in start..cut {
            let Some(name) = character_name(&lines[position]) else {
                continue;
            };
            if let Some(slot) = counts.iter_mut().find(|(current, _)| current == &name) {
                if slot.1 + 1 > max {
                    cut = position.max(start + 1);
                    break;
                }
                slot.1 += 1;
            } else {
                counts.push((name, 1));
            }
        }
    }

    if !config.respect_characters.is_empty() {
        let mut preferred = None;
        for position in start..cut {
            if ends_with_respect(&lines[position], &config.respect_characters) {
                preferred = Some(position + 1);
            }
        }
        if let Some(position) = preferred {
            cut = position;
        }
    }

    if config.tolerant && cut < end {
        let next_length = chars_len(&lines[cut]);
        if next_length > config.long_line_threshold && cut > start + 1 {
            cut -= 1;
        } else if next_length < config.short_line_threshold && cut + 1 <= end {
            cut += 1;
        }
    }

    cut.clamp(start + 1, end)
}

fn smart_cut(lines: &[String], start: usize, config: &BreakdownConfig) -> usize {
    let end = lines.len();
    let target = config.target_lines.max(2);
    let limit = (start + target).min(end);
    let mut cut = limit;

    // Busca el último corte natural antes del objetivo: tras una línea de
    // diálogo terminada en puntuación y antes de un cambio de interlocutor.
    let mut best: Option<usize> = None;
    for position in start..limit {
        let current_is_character = character_name(&lines[position]).is_some();
        let next_is_character = lines
            .get(position + 1)
            .and_then(|line| character_name(line))
            .is_some();
        if ends_with_respect(&lines[position], &config.respect_characters)
            && (next_is_character || !current_is_character)
        {
            best = Some(position + 1);
        }
    }
    if let Some(position) = best {
        cut = position;
    }

    // No dejes una réplica corta o un cambio rápido de interlocutor en un take
    // nuevo de una sola línea: incorpórala al take actual.
    if cut < end {
        if chars_len(&lines[cut]) < config.short_line_threshold {
            cut += 1;
        } else if cut + 1 < end
            && character_name(&lines[cut]).is_some()
            && chars_len(&lines[cut + 1]) < config.short_line_threshold
        {
            cut += 2;
        }
    }

    cut.min(start + target + 1).min(end).max(start + 1)
}

fn character_cut(lines: &[String], start: usize) -> usize {
    let first_character = character_name(&lines[start]);
    let mut cut = start + 1;
    while cut < lines.len() {
        let next = character_name(&lines[cut]);
        if let Some(name) = &next {
            if first_character.as_ref() != Some(name) {
                break;
            }
        }
        cut += 1;
    }
    cut.max(start + 1)
}

fn ends_with_respect(line: &str, respect: &str) -> bool {
    line.trim_end()
        .chars()
        .last()
        .is_some_and(|character| respect.contains(character))
}

fn chars_len(line: &str) -> usize {
    if let Some(tab) = line.find('\t') {
        return line[tab + 1..].trim().chars().count();
    }
    line.trim().chars().count()
}

/// Extrae el nombre de una línea `*NOMBRE*…`.
pub fn character_name(line: &str) -> Option<String> {
    let trimmed = line.trim_start();
    let rest = trimmed.strip_prefix('*')?;
    let close = rest.find('*')?;
    if close == 0 {
        return None;
    }
    Some(rest[..close].to_owned())
}

fn repair_line(line: &str) -> String {
    let trimmed_start = line.trim_start();
    if trimmed_start.starts_with('*') {
        return normalize_character_spacing(line);
    }
    let Some(tab) = line.find('\t') else {
        return line.to_owned();
    };
    let prefix = line[..tab].trim();
    if prefix.is_empty() || !looks_like_character(prefix) {
        return line.to_owned();
    }
    let rest = &line[tab + 1..];
    format!("*{}*\t{}", prefix, rest)
}

fn normalize_character_spacing(line: &str) -> String {
    let trimmed_start = line.trim_start();
    let Some(rest) = trimmed_start.strip_prefix('*') else {
        return line.to_owned();
    };
    let Some(close) = rest.find('*') else {
        return line.to_owned();
    };
    let name = &rest[..close];
    let after = &rest[close + 1..];
    if after.is_empty() || after.starts_with('\t') {
        return line.to_owned();
    }
    if after.starts_with(' ') {
        format!("*{}*\t{}", name, after.trim_start())
    } else {
        line.to_owned()
    }
}

fn looks_like_character(prefix: &str) -> bool {
    if prefix.chars().count() > 35 {
        return false;
    }
    if prefix.chars().any(|character| character.is_ascii_digit()) && prefix.chars().all(|c| c.is_ascii_digit()) {
        return false;
    }
    prefix
        .chars()
        .all(|character| !character.is_lowercase())
}

fn looks_like_timecode(line: &str) -> bool {
    !line.is_empty()
        && line.contains(':')
        && line
            .chars()
            .all(|character| character.is_ascii_digit() || matches!(character, ':' | ';'))
}

fn is_take_header(line: &str) -> bool {
    let upper = line.to_ascii_uppercase();
    let Some(rest) = upper.strip_prefix("TAKE") else {
        return false;
    };
    let rest = rest.trim_start().trim_start_matches('#').trim_start();
    let digits = rest.chars().take_while(|character| character.is_ascii_digit()).count();
    if digits == 0 {
        return false;
    }
    let after = rest[digits..].trim();
    after.is_empty()
        || after
            .chars()
            .all(|character| character.is_ascii_uppercase())
}

fn is_separator(line: &str) -> bool {
    line.len() >= 3 && line.chars().all(|character| character == '-')
}

fn normalize_lines(input: &str) -> Vec<String> {
    let normalized = input.replace("\r\n", "\n").replace('\r', "\n");
    let mut lines: Vec<String> = normalized.split('\n').map(str::to_owned).collect();
    if normalized.ends_with('\n') {
        lines.pop();
    }
    lines
}

fn join_crlf(lines: &[String]) -> String {
    if lines.is_empty() {
        return String::new();
    }
    let mut output = lines.join("\r\n");
    output.push_str("\r\n");
    output
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::parser::{parse_script, ParseOptions};

    const RAW: &str = "NATALIE\tEl avión está a punto de aterrizar.\nSASHA\tLo esperaremos en el aeropuerto.\nNATALIE\t(ON) No tardará.\nJACK\t¿Dónde está el equipaje?\nNATALIE\tEn la cinta.\nSASHA\tVamos.\nJACK\tEspera.\nNATALIE\t¿Qué pasa?\nSASHA\tNada.\nJACK\tVale.\n";

    #[test]
    fn repairs_characters_without_takes() {
        let repaired = repair_characters("MARTA\tHola\nEl avión aterriza.\n");
        assert!(repaired.starts_with("*MARTA*\tHola\r\n"));
        assert!(repaired.contains("El avión aterriza."));
        // Una línea de acción con tabulador no se convierte en personaje.
        let action = repair_characters("El avión\taterriza.\n");
        assert_eq!(action, "El avión\taterriza.\r\n");
    }

    #[test]
    fn adaptive_breakdown_generates_expected_takes() {
        let config = BreakdownConfig {
            target_lines: 3,
            tolerant: false,
            ..BreakdownConfig::default()
        };
        let result = adaptive_breakdown(RAW, &config).expect("pautado");
        assert_eq!(result.stats.takes, 4);
        assert_eq!(result.stats.characters, 3);
        let script = parse_script(&result.text, &ParseOptions::default());
        assert_eq!(script.take_count(), 4);
        assert_eq!(script.takes[0].characters, vec!["NATALIE", "SASHA"]);
        assert_eq!(script.takes[1].characters, vec!["JACK", "NATALIE", "SASHA"]);
        assert!(script.to_text().contains("TAKE #4"));
        assert!(script.warnings.iter().all(|warning| warning.kind == crate::parser::WarningKind::MissingTimecode));
    }

    #[test]
    fn honors_max_lines_per_character() {
        let config = BreakdownConfig {
            target_lines: 10,
            max_lines_per_character: Some(1),
            tolerant: false,
            ..BreakdownConfig::default()
        };
        let text = "*A*\tUno\n*A*\tDos\n*B*\tTres\n";
        let result = adaptive_breakdown(text, &config).expect("pautado");
        assert_eq!(result.stats.takes, 2);
    }

    #[test]
    fn respects_preferred_characters() {
        let config = BreakdownConfig {
            target_lines: 3,
            respect_characters: ".".to_owned(),
            tolerant: false,
            ..BreakdownConfig::default()
        };
        let text = "*A*\tPrimera.\n*A*\tSegunda sin punto\n*A*\tTercera.\n*A*\tCuarta.\n";
        let result = adaptive_breakdown(text, &config).expect("pautado");
        let script = parse_script(&result.text, &ParseOptions::default());
        assert_eq!(script.take_count(), 2);
        assert_eq!(script.takes[0].end_line - script.takes[0].header_line, 5);
    }

    #[test]
    fn tolerant_cut_adds_a_short_line() {
        let config = BreakdownConfig {
            target_lines: 2,
            tolerant: true,
            long_line_threshold: 45,
            short_line_threshold: 10,
            ..BreakdownConfig::default()
        };
        let text = "*A*\tUno.\n*A*\tDos.\n*A*\tCorto.\n*A*\tCuatro.\n";
        let result = adaptive_breakdown(text, &config).expect("pautado");
        let script = parse_script(&result.text, &ParseOptions::default());
        assert_eq!(script.takes[0].end_line - script.takes[0].header_line, 5);
    }

    #[test]
    fn smart_breakdown_keeps_short_replies_with_previous_line() {
        let script = "*A*\tEsta es una réplica completa con puntuación.\n*B*\tSí.\n*C*\tOtra intervención distinta.\n*D*\tNo.\n*E*\tFin de la secuencia.\n";
        let config = BreakdownConfig {
            target_lines: 2,
            tolerant: false,
            ..BreakdownConfig::default()
        };
        let result = smart_breakdown(script, &config).expect("pautado inteligente");
        let parsed = parse_script(&result.text, &ParseOptions::default());
        assert!(parsed.take_count() >= 2);
        // La réplica corta "Sí." no queda aislada en un take de una línea.
        let first = &parsed.takes[0];
        assert!(first.characters.contains(&"A".to_owned()));
        assert!(first.characters.contains(&"B".to_owned()));
    }

    #[test]
    fn by_character_cuts_when_speaker_changes() {
        let text = "*A*\tUno\n*A*\tDos\n*B*\tTres\n*C*\tCuatro\n";
        let result = breakdown_by_character(text).expect("pautado");
        let script = parse_script(&result.text, &ParseOptions::default());
        assert_eq!(script.take_count(), 3);
        assert_eq!(script.takes[0].characters, vec!["A"]);
        assert_eq!(script.takes[1].characters, vec!["B"]);
        assert_eq!(script.takes[2].characters, vec!["C"]);
    }

    #[test]
    fn rejects_text_with_takes() {
        let text = "TAKE #1\n00:00:01\n*A*\tHola\n";
        assert_eq!(
            adaptive_breakdown(text, &BreakdownConfig::default()),
            Err(BreakdownError::TakesPresent)
        );
    }

    #[test]
    fn strips_headers_and_restores_original_lines() {
        let text = format!("{}\r\nTAKE #1\r\n00:00:01\r\n*A*\tHola\r\n", LEGACY_SEPARATOR);
        let (clean, removed) = strip_take_headers(&text);
        assert_eq!(removed, 3);
        assert_eq!(clean, "*A*\tHola\r\n");
    }

    #[test]
    fn repautar_keeps_prefix_and_renumbers() {
        let text = "TAKE #1\n00:00:01\n*A*\tHola\nTAKE #2\n00:00:02\n*B*\tAdiós\n*C*\tHasta luego\n";
        let config = BreakdownConfig {
            target_lines: 1,
            tolerant: false,
            ..BreakdownConfig::default()
        };
        let result = repautar(text, 3, &config).expect("repautado");
        let script = parse_script(&result.text, &ParseOptions::default());
        assert!(script.to_text().contains("TAKE #1"));
        assert!(script.to_text().contains("TAKE #2"));
        assert!(script.to_text().contains("TAKE #3"));
        assert_eq!(script.take_count(), 3);
    }

    #[test]
    fn defaults_are_valid() {
        assert_eq!(BreakdownConfig::default().validate(), Ok(()));
    }

    #[test]
    fn rejects_zero_target() {
        let config = BreakdownConfig {
            target_lines: 0,
            ..BreakdownConfig::default()
        };
        assert_eq!(config.validate(), Err(BreakdownError::InvalidTargetLines));
    }

    #[test]
    fn rejects_incoherent_tolerances() {
        let config = BreakdownConfig {
            short_line_threshold: 45,
            long_line_threshold: 20,
            ..BreakdownConfig::default()
        };
        assert_eq!(config.validate(), Err(BreakdownError::InvalidThresholds));
    }

    #[test]
    fn rejects_line_breaks_in_respect_characters() {
        let config = BreakdownConfig {
            respect_characters: ".,\n".to_owned(),
            ..BreakdownConfig::default()
        };
        assert_eq!(config.validate(), Err(BreakdownError::InvalidRespectCharacters));
    }
}
