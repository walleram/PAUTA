//! Exportador Excel multi-hoja (`.xlsx`) (SPEC §9.9.2).

use std::collections::{BTreeMap, BTreeSet};

use thiserror::Error;

use crate::convocatorias::Convocatoria;
use crate::estadillo::Estadillo;
use crate::parser::{Script, ScriptLineKind};
use crate::production::CastIndex;
use crate::settings::LegacySettings;
use crate::stats::ScriptStats;
use rust_xlsxwriter::{Format, FormatAlign, Workbook};

/// Error al generar el libro.
#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum XlsxError {
    /// Error del motor XLSX.
    #[error("no se pudo generar el XLSX: {0}")]
    Writer(String),
}

/// Metadatos de cabecera del libro.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct XlsxProjectInfo {
    /// Título del proyecto.
    pub title: String,
    /// Subtítulo o episodio.
    pub subtitle: String,
    /// Ayudante de dirección.
    pub assistant: String,
    /// Director.
    pub director: String,
    /// Ajustador.
    pub adjuster: String,
    /// Traductor.
    pub translator: String,
    /// Mezclador.
    pub mixer: String,
    /// Fecha de generación (ISO).
    pub date: String,
}

/// Genera el libro Excel completo.
pub fn export_xlsx(
    script: &Script,
    cast: &CastIndex,
    stats: &ScriptStats,
    settings: &LegacySettings,
    info: &XlsxProjectInfo,
    convocatorias: &[Convocatoria],
    cell_colors: &BTreeMap<String, String>,
) -> Result<Vec<u8>, XlsxError> {
    let estadillo = Estadillo::from_script(script, cast, settings);
    let mut workbook = Workbook::new();
    let heading = Format::new().set_bold().set_background_color(0x1F2A44).set_font_color(0xFFFFFF);
    let bold = Format::new().set_bold();

    {
        let sheet = workbook.add_worksheet();
        sheet.set_name("Proyecto").map_err(writer)?;
        sheet.set_column_width(0, 26).map_err(writer)?;
        sheet.set_column_width(1, 60).map_err(writer)?;
        let rows = vec![
            ("Título", info.title.clone()),
            ("Subtítulo", info.subtitle.clone()),
            ("Ayudante", info.assistant.clone()),
            ("Director", info.director.clone()),
            ("Ajustador", info.adjuster.clone()),
            ("Traductor", info.translator.clone()),
            ("Mezclador", info.mixer.clone()),
            ("FPS", script.options.fps.canonical_name()),
            (
                "Drop-frame",
                if script.options.drop_frame { "Sí" } else { "No" }.to_owned(),
            ),
            ("Takes", script.take_count().to_string()),
            ("Líneas", stats.total_lines.to_string()),
            ("Personajes", stats.character_count().to_string()),
            ("Fecha", info.date.clone()),
        ];
        sheet.write_string_with_format(0, 0, "Campo", &heading).map_err(writer)?;
        sheet.write_string_with_format(0, 1, "Valor", &heading).map_err(writer)?;
        for (index, (key, value)) in rows.iter().enumerate() {
            let row = (index + 1) as u32;
            sheet.write_string(row, 0, *key).map_err(writer)?;
            sheet.write_string(row, 1, value.as_str()).map_err(writer)?;
        }
    }

    {
        let sheet = workbook.add_worksheet();
        sheet.set_name("Takes").map_err(writer)?;
        let main = crate::exporter::csv::take_rows(script, cast);
        write_grid(sheet, &main, &heading, &bold)?;
        sheet.set_freeze_panes(1, 0).map_err(writer)?;
        sheet.autofilter(0, 0, main.len() as u32, 7).map_err(writer)?;
        let widths = [8.0, 10.0, 14.0, 12.0, 8.0, 42.0, 8.0, 12.0];
        for (column, width) in widths.iter().enumerate() {
            sheet.set_column_width(column as u16, *width).map_err(writer)?;
        }
    }

    {
        let sheet = workbook.add_worksheet();
        sheet.set_name("Estadillo").map_err(writer)?;
        let mut rows = vec![vec![
            "Personaje".to_owned(),
            "Actor".to_owned(),
            "Takes".to_owned(),
            "Pendientes".to_owned(),
            "Líneas".to_owned(),
            "% del total".to_owned(),
        ]];
        let total = estadillo.total_takes().max(1) as f64;
        for row in &estadillo.rows {
            rows.push(vec![
                row.character.clone(),
                row.actor.clone().unwrap_or_default(),
                row.takes.to_string(),
                row.pending.to_string(),
                row.lines.to_string(),
                format!("{:.1}%", f64::from(row.takes) / total * 100.0),
            ]);
        }
        write_grid(sheet, &rows, &heading, &bold)?;
        sheet.set_freeze_panes(1, 0).map_err(writer)?;
        sheet.set_column_width(0, 24).map_err(writer)?;
        sheet.set_column_width(1, 24).map_err(writer)?;
    }

    write_totals_sheet(
        &mut workbook,
        "Por actor",
        "Actor",
        estadillo
            .actors
            .iter()
            .map(|item| (item.actor.clone().unwrap_or_default(), item.takes, item.characters.join(", "))),
        &heading,
        &bold,
    )?;
    write_totals_sheet(
        &mut workbook,
        "Por color",
        "Color",
        if cell_colors.is_empty() {
            estadillo
                .colors
                .iter()
                .map(|item| {
                    (
                        item.color.clone().unwrap_or_default(),
                        item.takes,
                        item.characters.join(", "),
                    )
                })
                .collect::<Vec<_>>()
        } else {
            effective_color_rows(script, cast, cell_colors)
        }
        .into_iter(),
        &heading,
        &bold,
    )?;
    write_totals_sheet(
        &mut workbook,
        "Por rollo",
        "Rollo",
        estadillo
            .rolls
            .iter()
            .map(|item| (item.roll.to_string(), item.takes, item.characters.join(", "))),
        &heading,
        &bold,
    )?;

    {
        let sheet = workbook.add_worksheet();
        sheet.set_name("Convocatorias").map_err(writer)?;
        let mut rows = vec![vec![
            "Fecha".to_owned(),
            "Turno".to_owned(),
            "Sala".to_owned(),
            "Técnico".to_owned(),
            "Actor".to_owned(),
            "Personajes".to_owned(),
            "Takes".to_owned(),
            "Inicio".to_owned(),
            "Fin".to_owned(),
        ]];
        for convocatoria in convocatorias {
            for assignment in &convocatoria.assignments {
                rows.push(vec![
                    convocatoria.date.clone(),
                    convocatoria.shift.label().to_owned(),
                    convocatoria.room.clone(),
                    convocatoria.technician.clone(),
                    assignment.actor.clone(),
                    assignment.characters.join(", "),
                    assignment.takes.to_string(),
                    minutes_to_clock(assignment.start_minute),
                    assignment
                        .end_minute()
                        .map(minutes_to_clock)
                        .unwrap_or_default(),
                ]);
            }
        }
        write_grid(sheet, &rows, &heading, &bold)?;
        sheet.set_freeze_panes(1, 0).map_err(writer)?;
    }

    {
        let sheet = workbook.add_worksheet();
        sheet.set_name("Subtítulos").map_err(writer)?;
        let mut rows = vec![vec![
            "TC IN".to_owned(),
            "TC OUT".to_owned(),
            "Original".to_owned(),
            "Traducción".to_owned(),
        ]];
        for subtitle in script.subtitles() {
            rows.push(vec![
                subtitle.timecode_in,
                subtitle.timecode_out,
                subtitle.original,
                subtitle.translation,
            ]);
        }
        write_grid(sheet, &rows, &heading, &bold)?;
        sheet.set_column_width(2, 60).map_err(writer)?;
        sheet.set_column_width(3, 60).map_err(writer)?;
    }

    {
        let sheet = workbook.add_worksheet();
        sheet.set_name("Revisiones").map_err(writer)?;
        let mut rows = vec![vec![
            "Take base".to_owned(),
            "Revisión".to_owned(),
            "TC".to_owned(),
            "Estado".to_owned(),
            "Personajes".to_owned(),
        ]];
        for take in script.takes.iter().filter(|take| take.is_revision()) {
            rows.push(vec![
                take.number.to_string(),
                take.revision.clone().unwrap_or_default(),
                take.timecode
                    .as_ref()
                    .map(|raw| raw.text.clone())
                    .unwrap_or_default(),
                "vigente".to_owned(),
                take.characters.join(", "),
            ]);
        }
        write_grid(sheet, &rows, &heading, &bold)?;
    }

    {
        let sheet = workbook.add_worksheet();
        sheet.set_name("Texto").map_err(writer)?;
        sheet.set_column_width(0, 14).map_err(writer)?;
        sheet.set_column_width(1, 110).map_err(writer)?;
        sheet.write_string_with_format(0, 0, "Línea", &heading).map_err(writer)?;
        sheet.write_string_with_format(0, 1, "Contenido", &heading).map_err(writer)?;
        for (index, line) in script.document.lines.iter().enumerate() {
            let row = (index + 1) as u32;
            sheet.write_number(row, 0, (index + 1) as f64).map_err(writer)?;
            let text = match &line.kind {
                ScriptLineKind::Character(character) => format!("{}\t{}", character.name, character.text),
                _ => line.raw.clone(),
            };
            sheet.write_string(row, 1, text).map_err(writer)?;
        }
    }

    workbook.save_to_buffer().map_err(writer)
}

fn effective_color_rows(
    script: &Script,
    cast: &CastIndex,
    cell_colors: &BTreeMap<String, String>,
) -> Vec<(String, u32, String)> {
    let mut grouped: BTreeMap<String, (u32, BTreeSet<String>)> = BTreeMap::new();
    for take in &script.takes {
        let key = take.key();
        for character in &take.characters {
            let override_key = format!("{character}\u{0}{key}");
            let color = cell_colors
                .get(&override_key)
                .cloned()
                .or_else(|| cast.color_for(character).map(str::to_owned));
            let Some(color) = color else {
                continue;
            };
            let entry = grouped.entry(color).or_default();
            entry.0 += 1;
            entry.1.insert(character.clone());
        }
    }
    let mut rows: Vec<(String, u32, String)> = grouped
        .into_iter()
        .map(|(color, (takes, characters))| {
            (
                color,
                takes,
                characters.into_iter().collect::<Vec<_>>().join(", "),
            )
        })
        .collect();
    rows.sort_by(|left, right| right.1.cmp(&left.1).then_with(|| left.0.cmp(&right.0)));
    rows
}

fn write_totals_sheet(
    workbook: &mut Workbook,
    name: &str,
    label: &str,
    rows: impl Iterator<Item = (String, u32, String)>,
    heading: &Format,
    _bold: &Format,
) -> Result<(), XlsxError> {
    let sheet = workbook.add_worksheet();
    sheet.set_name(name).map_err(writer)?;
    sheet.write_string_with_format(0, 0, label, heading).map_err(writer)?;
    sheet.write_string_with_format(0, 1, "Takes", heading).map_err(writer)?;
    sheet.write_string_with_format(0, 2, "Personajes", heading).map_err(writer)?;
    let mut row = 1u32;
    for (label_value, takes, characters) in rows {
        sheet.write_string(row, 0, label_value).map_err(writer)?;
        sheet.write_number(row, 1, f64::from(takes)).map_err(writer)?;
        sheet.write_string(row, 2, characters).map_err(writer)?;
        row += 1;
    }
    sheet.set_column_width(0, 24).map_err(writer)?;
    sheet.set_column_width(2, 60).map_err(writer)?;
    Ok(())
}

fn write_grid(
    sheet: &mut rust_xlsxwriter::Worksheet,
    rows: &[Vec<String>],
    heading: &Format,
    _bold: &Format,
) -> Result<(), XlsxError> {
    for (row_index, row) in rows.iter().enumerate() {
        let row_number = row_index as u32;
        for (column, value) in row.iter().enumerate() {
            let column_number = column as u16;
            if row_index == 0 {
                sheet
                    .write_string_with_format(row_number, column_number, value, heading)
                    .map_err(writer)?;
            } else {
                sheet
                    .write_string(row_number, column_number, value.as_str())
                    .map_err(writer)?;
            }
        }
    }
    Ok(())
}

fn minutes_to_clock(minutes: u32) -> String {
    format!("{:02}:{:02}", (minutes / 60) % 24, minutes % 60)
}

fn writer(error: rust_xlsxwriter::XlsxError) -> XlsxError {
    XlsxError::Writer(error.to_string())
}

/// Formato centrado reutilizable para los TC (por si la UI lo necesita).
pub fn timecode_format() -> Format {
    Format::new().set_align(FormatAlign::Left)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::parser::{parse_script, ParseOptions};

    const SCRIPT: &str = "TAKE #1\r\n00:00:10\r\n*MARTA*\tHola.\r\n*JACK*\tAdiós.\r\nTAKE #2\r\n00:00:20\r\n*MARTA*\tOtra vez.\r\n";

    #[test]
    fn color_rows_keep_cell_color_overrides() {
        let script = parse_script(SCRIPT, &ParseOptions::default());
        let cast = CastIndex::from_members([crate::production::CastMember {
            character: "MARTA".into(),
            actor: Some("Eva".into()),
            takes: 2,
            pending: 0,
            color: Some("#00b050".into()),
            is_subtitle: false,
        }]);
        let mut overrides = BTreeMap::new();
        overrides.insert("MARTA\u{0}2".to_owned(), "#e6007e".to_owned());
        let rows = effective_color_rows(&script, &cast, &overrides);
        let magenta = rows
            .iter()
            .find(|(color, _, _)| color == "#e6007e")
            .expect("magenta");
        assert_eq!(magenta.1, 1);
        assert_eq!(magenta.2, "MARTA");
    }

    #[test]
    fn builds_xlsx_with_expected_sheets() {        let script = parse_script(SCRIPT, &ParseOptions::default());
        let cast = CastIndex::from_members([crate::production::CastMember {
            character: "MARTA".into(),
            actor: Some("Eva".into()),
            takes: 2,
            pending: 0,
            color: Some("#ff0000".into()),
            is_subtitle: false,
        }]);
        let stats = ScriptStats::from_script(&script);
        let settings = LegacySettings::parse("").expect("settings vacío");
        let info = XlsxProjectInfo {
            title: "DEMO".into(),
            date: "2026-01-01".into(),
            ..XlsxProjectInfo::default()
        };
        let bytes = export_xlsx(
            &script,
            &cast,
            &stats,
            &settings,
            &info,
            &[Convocatoria {
                date: "2026-01-02".into(),
                shift: crate::convocatorias::Shift::Morning,
                room: "Sala 1".into(),
                technician: "Nico".into(),
                assignments: vec![crate::convocatorias::Assignment {
                    actor: "Eva".into(),
                    characters: vec!["MARTA".into()],
                    takes: 2,
                    start_minute: 9 * 60,
                    takes_per_hour: 20,
                }],
            }],
            &BTreeMap::new(),
        )
        .expect("xlsx");
        assert_eq!(&bytes[..2], b"PK");
        assert!(bytes.len() > 5_000);
    }

    #[test]
    fn clock_formats_minutes() {
        assert_eq!(minutes_to_clock(0), "00:00");
        assert_eq!(minutes_to_clock(9 * 60 + 5), "09:05");
    }
}
