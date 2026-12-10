//! Importación de la base Access legacy `cnv` mediante `mdb-export`.
//!
//! `cnv` guarda Proyecto, Estadillo y Agenda. PAU·TA no enlaza libmdb; usa el
//! binario `mdb-export` de mdbtools (incluido en Homebrew/macOS y disponible
//! para Windows/Linux). Si no está instalado se devuelve un error explicativo.

use std::collections::BTreeMap;
use std::path::Path;

use pauta_core::{mr2_color_index_to_hex, normalize_hex_color};
use serde::Serialize;

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct CnvCastDto {
    pub character: String,
    pub actor: String,
    /// Color normalizado (`#rrggbb`) o `None` si la base no lo aporta.
    pub color: Option<String>,
    pub takes: u32,
    pub pending: u32,
}

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct CnvAssignmentDto {
    pub actor: String,
    pub characters: Vec<String>,
    pub takes: u32,
    pub start_minute: u32,
    pub takes_per_hour: u32,
}

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct CnvConvocationDto {
    pub date: String,
    pub shift: String,
    pub room: String,
    pub technician: String,
    pub assignments: Vec<CnvAssignmentDto>,
}

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct CnvImportDto {
    pub path: String,
    pub title: String,
    pub subtitle: String,
    pub director: String,
    pub assistant: String,
    pub translator: String,
    pub mixer: String,
    pub cast: Vec<CnvCastDto>,
    pub agenda: Vec<CnvConvocationDto>,
    pub warnings: Vec<String>,
    pub engine: String,
}

#[tauri::command]
pub fn cnv_import_dialog() -> Result<Option<CnvImportDto>, String> {
    let selected = rfd::FileDialog::new()
        .add_filter("Base MR2 (Access)", &["cnv", "mdb", "accdb"])
        .add_filter("Todos los archivos", &["*"])
        .pick_file();
    let Some(path) = selected else {
        return Ok(None);
    };
    read_cnv(&path).map(Some)
}

fn read_cnv(path: &Path) -> Result<CnvImportDto, String> {
    let proyecto = export_table(path, "Proyecto")?;
    let estadillo = export_table(path, "Estadillo")?;
    let agenda = export_table(path, "Agenda")?;
    let mut dto = CnvImportDto {
        path: path.to_string_lossy().into_owned(),
        engine: "mdb-export".to_owned(),
        subtitle: "Importado de cnv".to_owned(),
        ..CnvImportDto::default()
    };

    if let Some(row) = proyecto.rows.first() {
        dto.title = proyecto.value(row, &["Nombre", "Titulo", "Título"]);
        dto.assistant = proyecto.value(row, &["Ayudante"]);
        dto.director = proyecto.value(row, &["Director"]);
        dto.translator = proyecto.value(row, &["Traductor"]);
        dto.mixer = proyecto.value(row, &["Mezclador"]);
    } else {
        dto.warnings.push("La tabla Proyecto está vacía".to_owned());
    }

    for row in &estadillo.rows {
        let character = estadillo.value(row, &["Personaje"]);
        if character.trim().is_empty() {
            continue;
        }
        dto.cast.push(CnvCastDto {
            character,
            actor: estadillo.value(row, &["Actor"]),
            color: parse_chart_color(
                &estadillo.value(row, &["Color", "ColorPersonaje", "ColorFondo"]),
            ),
            takes: parse_u32(&estadillo.value(row, &["Takes"])),
            pending: parse_u32(&estadillo.value(row, &["TakesPendientes", "Pendientes"])),
        });
    }

    let mut grouped: BTreeMap<String, CnvConvocationDto> = BTreeMap::new();
    for row in &agenda.rows {
        let date = agenda.value(row, &["Fecha"]);
        let room = agenda.value(row, &["Sala"]);
        let technician = agenda.value(row, &["Tecnico", "Técnico"]);
        let hour = parse_clock(&agenda.value(row, &["Hora"]));
        let convo = agenda.value(row, &["Convo", "Convocatoria"]);
        let shift = if hour < 14 * 60 { "Mañana" } else { "Tarde" };
        let key = format!("{date}|{shift}|{room}|{convo}");
        let entry = grouped.entry(key).or_insert_with(|| CnvConvocationDto {
            date: date.clone(),
            shift: shift.to_owned(),
            room: room.clone(),
            technician: technician.clone(),
            assignments: Vec::new(),
        });
        let actor = agenda.value(row, &["Actor"]);
        if actor.trim().is_empty() {
            continue;
        }
        let character = agenda.value(row, &["Personaje"]);
        let takes = parse_u32(&agenda.value(row, &["Takes", "TakesTot"]));
        let takes_per_hour = {
            let value = parse_u32(&agenda.value(row, &["TakesHora"]));
            if value == 0 { 10 } else { value }
        };
        if let Some(existing) = entry
            .assignments
            .iter_mut()
            .find(|assignment| assignment.actor == actor)
        {
            if !character.trim().is_empty() && !existing.characters.contains(&character) {
                existing.characters.push(character);
            }
            existing.takes = existing.takes.saturating_add(takes);
        } else {
            entry.assignments.push(CnvAssignmentDto {
                actor,
                characters: if character.trim().is_empty() {
                    Vec::new()
                } else {
                    vec![character]
                },
                takes,
                start_minute: hour,
                takes_per_hour,
            });
        }
    }
    dto.agenda = grouped.into_values().collect();
    if dto.cast.is_empty() {
        dto.warnings.push("La tabla Estadillo no contiene personajes".to_owned());
    }
    if dto.agenda.is_empty() {
        dto.warnings.push("La tabla Agenda no contiene convocatorias".to_owned());
    }
    Ok(dto)
}

fn export_table(path: &Path, table: &str) -> Result<CsvTable, String> {
    let output = std::process::Command::new("mdb-export")
        .arg(path)
        .arg(table)
        .output()
        .map_err(|error| {
            format!(
                "no se encontró mdb-export ({error}). Instala mdbtools para importar cnv"
            )
        })?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("mdb-export falló en {table}: {}", stderr.trim()));
    }
    let text = String::from_utf8_lossy(&output.stdout);
    Ok(CsvTable::parse(&text))
}

#[derive(Debug, Default)]
struct CsvTable {
    headers: Vec<String>,
    rows: Vec<Vec<String>>,
}

impl CsvTable {
    fn parse(input: &str) -> Self {
        let mut records = parse_csv(input);
        if records.is_empty() {
            return Self::default();
        }
        let headers = records.remove(0);
        Self {
            headers,
            rows: records,
        }
    }

    fn index(&self, names: &[&str]) -> Option<usize> {
        self.headers.iter().position(|header| {
            let normalized = normalize(header);
            names
                .iter()
                .any(|name| normalize(name) == normalized || normalized.contains(&normalize(name)))
        })
    }

    fn value(&self, row: &[String], names: &[&str]) -> String {
        self.index(names)
            .and_then(|index| row.get(index))
            .map(|value| value.trim().to_owned())
            .unwrap_or_default()
    }
}

fn normalize(value: &str) -> String {
    value
        .trim()
        .to_lowercase()
        .replace(['á', 'à', 'ä'], "a")
        .replace(['é', 'è', 'ë'], "e")
        .replace(['í', 'ì', 'ï'], "i")
        .replace(['ó', 'ò', 'ö'], "o")
        .replace(['ú', 'ù', 'ü'], "u")
        .replace('ñ', "n")
}

/// Traduce el color de una base cnv legacy.
///
/// Es el único punto del importador clásico que conoce los índices numéricos
/// de MR2; el resto del dominio trabaja siempre con `#rrggbb`.
fn parse_chart_color(value: &str) -> Option<String> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        return None;
    }
    if let Ok(index) = trimmed.parse::<u8>() {
        if let Some(hex) = mr2_color_index_to_hex(index) {
            return Some(hex.to_owned());
        }
    }
    normalize_hex_color(trimmed)
}

fn parse_u32(value: &str) -> u32 {
    value
        .trim()
        .parse::<u32>()
        .or_else(|_| value.trim().parse::<f64>().map(|number| number.max(0.0) as u32))
        .unwrap_or(0)
}

fn parse_clock(value: &str) -> u32 {
    let text = value.trim();
    if text.is_empty() {
        return 0;
    }
    if let Some((hours, minutes)) = text.split_once(':') {
        let hours = hours.trim().parse::<u32>().unwrap_or(0);
        let minutes = minutes.trim().parse::<u32>().unwrap_or(0);
        return (hours * 60 + minutes).min(24 * 60 - 1);
    }
    text.parse::<u32>().unwrap_or(0).min(24 * 60 - 1)
}

fn parse_csv(input: &str) -> Vec<Vec<String>> {
    let mut records = Vec::new();
    let mut row = Vec::new();
    let mut field = String::new();
    let mut in_quotes = false;
    let mut chars = input.trim_start_matches('\u{feff}').chars().peekable();
    while let Some(character) = chars.next() {
        match character {
            '"' if in_quotes => {
                if chars.peek() == Some(&'"') {
                    field.push('"');
                    chars.next();
                } else {
                    in_quotes = false;
                }
            }
            '"' => in_quotes = true,
            ',' if !in_quotes => {
                row.push(std::mem::take(&mut field));
            }
            '\r' if !in_quotes => {}
            '\n' if !in_quotes => {
                row.push(std::mem::take(&mut field));
                if !row.iter().all(|value| value.is_empty()) {
                    records.push(std::mem::take(&mut row));
                } else {
                    row.clear();
                }
            }
            _ => field.push(character),
        }
    }
    if !field.is_empty() || !row.is_empty() {
        row.push(field);
        if !row.iter().all(|value| value.is_empty()) {
            records.push(row);
        }
    }
    records
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_quoted_csv() {
        let records = parse_csv("Id,Nombre,\"A, B\"\r\n1,\"Demo \"\"X\"\"\",2\r\n");
        assert_eq!(records.len(), 2);
        assert_eq!(records[0], vec!["Id", "Nombre", "A, B"]);
        assert_eq!(records[1], vec!["1", "Demo \"X\"", "2"]);
    }

    #[test]
    fn table_finds_accented_and_case_insensitive_columns() {
        let table = CsvTable::parse("Personaje,Actor,TakesPendientes\nMARTA,Eva,2\n");
        let row = table.rows[0].clone();
        assert_eq!(table.value(&row, &["personaje"]), "MARTA");
        assert_eq!(table.value(&row, &["TakesPendientes"]), "2");
    }

    #[test]
    fn translates_legacy_mr2_color_indices() {
        assert_eq!(parse_chart_color("1").as_deref(), Some("#00b050"));
        assert_eq!(parse_chart_color("16").as_deref(), Some("#64748b"));
        assert_eq!(parse_chart_color("#E6007E").as_deref(), Some("#e6007e"));
        assert_eq!(parse_chart_color(""), None);
        assert_eq!(parse_chart_color("99"), None);
    }

    #[test]
    fn parses_clocks_and_numbers() {
        assert_eq!(parse_clock("09:30"), 570);
        assert_eq!(parse_clock(""), 0);
        assert_eq!(parse_u32("12"), 12);
        assert_eq!(parse_u32("3.0"), 3);
    }
}
