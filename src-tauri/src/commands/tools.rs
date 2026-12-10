//! Comandos de herramientas: pautado, importación y exportación.
//!
//! Son comandos finos: construyen el guion con `pauta_core`, aplican las
//! opciones del diálogo y escriben el archivo elegido con `rfd`.

use std::fs;

use pauta_core::{
    adaptive_breakdown, breakdown_by_character, export_convocatorias_csv, export_dubcard_bmp,
    export_pdf_atril, export_pdf_lines, export_rtf, export_srt_auto, export_xlm_estadillo,
    export_xlm_graph, export_xlm_subtitles, export_xlsx,
    import_docx_bytes, import_srt_bytes, parse_script, remove_empty_lines, repair_characters,
    repautar, smart_breakdown, strip_take_headers, write_csv, BreakdownConfig, CastIndex, CsvOptions,
    DocxImportOptions, DubCard, DubCardBmpOptions, Estadillo, LegacySettings, ParseOptions,
    PdfOptions, PdfPageSize, Script, ScriptStats, SrtExportOptions, SrtImportOptions, SrtLanguage,
    XlsxProjectInfo,
};
use serde::{Deserialize, Serialize};

use super::production::{build_cast, parse_fps, settings_for, CastInput};

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BreakdownRequest {
    pub text: String,
    pub target_lines: usize,
    pub max_lines_per_character: Option<usize>,
    pub respect_characters: String,
    pub tolerant: bool,
    pub long_line_threshold: usize,
    pub short_line_threshold: usize,
    /// `adaptive`, `smart`, `character` o `repautar`.
    #[serde(default)]
    pub mode: Option<String>,
    #[serde(default)]
    pub start_line: Option<usize>,
}

impl BreakdownRequest {
    fn config(&self) -> BreakdownConfig {
        BreakdownConfig {
            target_lines: self.target_lines,
            max_lines_per_character: self.max_lines_per_character,
            respect_characters: self.respect_characters.clone(),
            tolerant: self.tolerant,
            long_line_threshold: self.long_line_threshold,
            short_line_threshold: self.short_line_threshold,
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BreakdownStatsDto {
    pub lines_added: usize,
    pub lines_removed: usize,
    pub total_lines: usize,
    pub takes: usize,
    pub characters: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BreakdownDto {
    pub text: String,
    pub stats: BreakdownStatsDto,
}

#[tauri::command]
pub fn breakdown_preview(request: BreakdownRequest) -> Result<BreakdownDto, String> {
    let config = request.config();
    let result = match request.mode.as_deref().unwrap_or("adaptive") {
        "character" => breakdown_by_character(&request.text),
        "smart" => smart_breakdown(&request.text, &config),
        "repautar" => repautar(
            &request.text,
            request.start_line.unwrap_or(0),
            &config,
        ),
        _ => adaptive_breakdown(&request.text, &config),
    }
    .map_err(|error| error.to_string())?;
    Ok(BreakdownDto {
        text: result.text,
        stats: BreakdownStatsDto {
            lines_added: result.stats.lines_added,
            lines_removed: result.stats.lines_removed,
            total_lines: result.stats.total_lines,
            takes: result.stats.takes,
            characters: result.stats.characters,
        },
    })
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TextToolRequest {
    pub text: String,
    /// `repair`, `remove-empty` o `strip-takes`.
    pub action: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TextToolDto {
    pub text: String,
    pub removed_lines: usize,
}

#[tauri::command]
pub fn text_tool(request: TextToolRequest) -> Result<TextToolDto, String> {
    match request.action.as_str() {
        "repair" => Ok(TextToolDto {
            text: repair_characters(&request.text),
            removed_lines: 0,
        }),
        "remove-empty" => Ok(TextToolDto {
            text: remove_empty_lines(&request.text),
            removed_lines: 0,
        }),
        "strip-takes" => {
            let (text, removed) = strip_take_headers(&request.text);
            Ok(TextToolDto {
                text,
                removed_lines: removed,
            })
        }
        other => Err(format!("acción de texto desconocida: {other}")),
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportRequest {
    pub fps: Option<String>,
    pub drop_frame: Option<bool>,
    /// Personaje destino para subtítulos.
    pub character: Option<String>,
    pub offset_frames: Option<i64>,
    pub language: Option<String>,
    pub separator: Option<String>,
    #[serde(default)]
    pub known_characters: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportDto {
    pub path: String,
    pub kind: String,
    pub original: String,
    pub text: String,
    pub imported: usize,
    pub skipped: usize,
    pub duplicates: usize,
    pub warnings: Vec<String>,
    pub characters: Vec<(String, usize)>,
}

#[tauri::command]
pub fn import_srt_dialog(request: ImportRequest) -> Result<Option<ImportDto>, String> {
    let selected = rfd::FileDialog::new()
        .add_filter("Subtítulos SubRip", &["srt"])
        .pick_file();
    let Some(path) = selected else {
        return Ok(None);
    };
    let bytes = fs::read(&path).map_err(|error| format!("no se pudo leer el SRT: {error}"))?;
    let mut options = SrtImportOptions::default();
    if let Ok(fps) = parse_fps(request.fps.as_deref()) {
        options.fps = fps;
    }
    options.drop_frame = request.drop_frame.unwrap_or(false);
    options.offset_frames = request.offset_frames.unwrap_or(0);
    if let Some(character) = request.character.filter(|value| !value.trim().is_empty()) {
        options.character = character;
    }
    options.language = match request.language.as_deref() {
        Some("original") => SrtLanguage::Original,
        Some("translation") => SrtLanguage::Translation,
        _ => SrtLanguage::Both,
    };
    if let Some(separator) = request.separator {
        options.separator = separator;
    }
    let result = import_srt_bytes(&bytes, &options).map_err(|error| error.to_string())?;
    Ok(Some(ImportDto {
        path: path.to_string_lossy().into_owned(),
        kind: "srt".to_owned(),
        original: result
            .cues
            .iter()
            .map(|cue| cue.text.clone())
            .collect::<Vec<_>>()
            .join("\n"),
        text: result.text,
        imported: result.report.imported,
        skipped: result.report.skipped,
        duplicates: result.report.duplicates,
        warnings: result
            .warnings
            .iter()
            .map(|warning| format!("cue {}: {}", warning.cue, warning.message))
            .collect(),
        characters: Vec::new(),
    }))
}

#[tauri::command]
pub fn import_docx_dialog(request: ImportRequest) -> Result<Option<ImportDto>, String> {
    let selected = rfd::FileDialog::new()
        .add_filter("Documento Word", &["docx"])
        .pick_file();
    let Some(path) = selected else {
        return Ok(None);
    };
    let bytes = fs::read(&path).map_err(|error| format!("no se pudo leer el DOCX: {error}"))?;
    let options = DocxImportOptions {
        known_characters: request.known_characters,
        ..DocxImportOptions::default()
    };
    let result = import_docx_bytes(&bytes, &options).map_err(|error| error.to_string())?;
    Ok(Some(ImportDto {
        path: path.to_string_lossy().into_owned(),
        kind: "docx".to_owned(),
        original: result
            .paragraphs
            .iter()
            .map(|paragraph| paragraph.text.clone())
            .filter(|text| !text.trim().is_empty())
            .collect::<Vec<_>>()
            .join("\n"),
        text: result.text,
        imported: result.paragraphs.len(),
        skipped: 0,
        duplicates: 0,
        warnings: result.warnings,
        characters: result.characters.into_iter().collect(),
    }))
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ExportTeam {
    #[serde(default)]
    pub director: String,
    #[serde(default)]
    pub assistant: String,
    #[serde(default)]
    pub translator: String,
    #[serde(default)]
    pub mixer: String,
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ExportRequest {
    pub script: String,
    pub settings: Option<String>,
    pub fps: Option<String>,
    pub drop_frame: Option<bool>,
    pub title: String,
    #[serde(default)]
    pub subtitle: String,
    #[serde(default)]
    pub date: String,
    #[serde(default)]
    pub team: ExportTeam,
    #[serde(default)]
    pub cast: Vec<CastInput>,
    /// Colores por celda del gráfico (`personaje\0take -> #RRGGBB`).
    #[serde(default)]
    pub cell_colors: std::collections::BTreeMap<String, String>,
    /// Leyenda de colores (`#rrggbb -> nombre opcional`).
    #[serde(default)]
    pub color_labels: std::collections::BTreeMap<String, String>,
    /// `pdf`, `xlsx`, `csv`, `srt`, `rtf`, `xlm`, `dubcard-bmp`.
    pub format: String,
    /// Variante de CSV/XLM/PDF.
    #[serde(default)]
    pub kind: Option<String>,
    #[serde(default)]
    pub include_translation: Option<bool>,
    #[serde(default)]
    pub pdf_character: Option<String>,
    #[serde(default)]
    pub pdf_take_range: Option<(u32, u32)>,
    #[serde(default)]
    pub page_size: Option<String>,
    #[serde(default)]
    pub line_width: Option<usize>,
    #[serde(default)]
    pub csv_separator: Option<String>,
    #[serde(default)]
    pub csv_cp1252: Option<bool>,
    #[serde(default)]
    pub actors: Vec<DubCardActorInput>,
    #[serde(default)]
    pub convocatorias: Vec<ExportConvocation>,
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ExportConvocation {
    pub date: String,
    pub shift: String,
    pub room: String,
    pub technician: String,
    #[serde(default)]
    pub assignments: Vec<ExportAssignment>,
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ExportAssignment {
    pub actor: String,
    #[serde(default)]
    pub characters: Vec<String>,
    pub takes: u32,
    #[serde(default)]
    pub start_minute: u32,
    #[serde(default)]
    pub takes_per_hour: u32,
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct DubCardActorInput {
    pub actor: String,
    pub takes: u32,
    #[serde(default)]
    pub characters: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportDto {
    pub path: String,
    pub bytes: usize,
    pub format: String,
}

struct Prepared {
    script: Script,
    cast: CastIndex,
    stats: ScriptStats,
    settings: LegacySettings,
}

fn prepare(request: &ExportRequest) -> Result<Prepared, String> {
    let settings = settings_for(request.settings.as_deref())?;
    let fps = parse_fps(request.fps.as_deref())?;
    let mut options = ParseOptions::from_settings(&settings);
    options.fps = fps;
    options.drop_frame = request.drop_frame.unwrap_or(false);
    let script = parse_script(&request.script, &options);
    let cast = build_cast(&script, &request.cast);
    let stats = ScriptStats::from_script(&script);
    Ok(Prepared {
        script,
        cast,
        stats,
        settings,
    })
}

#[tauri::command]
pub fn export_save(request: ExportRequest) -> Result<Option<ExportDto>, String> {
    let prepared = prepare(&request)?;
    let (extension, filter) = match request.format.as_str() {
        "pdf" => ("pdf", "PDF de atril"),
        "xlsx" => ("xlsx", "Excel"),
        "csv" => ("csv", "CSV"),
        "srt" => ("srt", "Subtítulos SRT"),
        "rtf" => ("rtf", "Texto enriquecido"),
        "xlm" => ("xlm", "Excel 4 legacy"),
        "dubcard-bmp" => ("bmp", "DubCard BMP"),
        "agenda-pdf" => ("pdf", "Convocatorias PDF"),
        "agenda-csv" => ("csv", "Convocatorias CSV"),
        "estadillo-txt" => ("txt", "Estadillo de texto"),
        other => return Err(format!("formato de exportación desconocido: {other}")),
    };
    let file_name = format!("{} - {}.{}", sanitize(&request.title), label(&request.format), extension);
    let selected = rfd::FileDialog::new()
        .add_filter(filter, &[extension])
        .set_file_name(&file_name)
        .save_file();
    let Some(path) = selected else {
        return Ok(None);
    };

    let bytes = build_export(&request, &prepared)?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|error| format!("no se pudo crear la carpeta: {error}"))?;
    }
    fs::write(&path, &bytes).map_err(|error| format!("no se pudo escribir el archivo: {error}"))?;
    Ok(Some(ExportDto {
        path: path.to_string_lossy().into_owned(),
        bytes: bytes.len(),
        format: request.format.clone(),
    }))
}

fn build_export(request: &ExportRequest, prepared: &Prepared) -> Result<Vec<u8>, String> {
    match request.format.as_str() {
        "pdf" => {
            let page_size = match request.page_size.as_deref() {
                Some("letter") => PdfPageSize::Letter,
                Some("a3") => PdfPageSize::A3,
                Some("half-letter") => PdfPageSize::HalfLetter,
                _ => PdfPageSize::A4,
            };
            let options = PdfOptions {
                title: request.title.clone(),
                subtitle: request.subtitle.clone(),
                date: request.date.clone(),
                footer: format!("PAU·TA · {}", request.title),
                only_character: request.pdf_character.clone(),
                take_range: request.pdf_take_range,
                line_width: request.line_width.unwrap_or(60),
                page_size,
                ..PdfOptions::default()
            };
            export_pdf_atril(&prepared.script, &options).map_err(|error| error.to_string())
        }
        "xlsx" => {
            let info = XlsxProjectInfo {
                title: request.title.clone(),
                subtitle: request.subtitle.clone(),
                assistant: request.team.assistant.clone(),
                director: request.team.director.clone(),
                adjuster: String::new(),
                translator: request.team.translator.clone(),
                mixer: request.team.mixer.clone(),
                date: request.date.clone(),
            };
            let convocatorias = build_convocatorias(request);
            export_xlsx(
                &prepared.script,
                &prepared.cast,
                &prepared.stats,
                &prepared.settings,
                &info,
                &convocatorias,
                &request.cell_colors,
                &request.color_labels,
            )
            .map_err(|error| error.to_string())
        }
        "csv" => {
            let rows = match request.kind.as_deref().unwrap_or("takes") {
                "estadillo" => {
                    pauta_core::exporter::csv::estadillo_rows(
                        &prepared.script,
                        &prepared.cast,
                        &prepared.stats,
                    )
                }
                "subtitulos" => pauta_core::exporter::csv::subtitle_rows(&prepared.script),
                _ => pauta_core::exporter::csv::take_rows(&prepared.script, &prepared.cast),
            };
            let options = csv_options(request);
            write_csv(&rows, &options).map_err(|error| format!("{error:?}"))
        }
        "srt" => {
            let options = SrtExportOptions {
                fps: prepared.script.options.fps,
                drop_frame: prepared.script.options.drop_frame,
                include_translation: request.include_translation.unwrap_or(true),
                ..SrtExportOptions::default()
            };
            export_srt_auto(&prepared.script, &options)
                .map(|text| text.into_bytes())
                .map_err(|error| error.to_string())
        }
        "estadillo-txt" => {
            let estadillo = Estadillo::from_script_with_colors(
                &prepared.script,
                &prepared.cast,
                &prepared.settings,
                &request.cell_colors,
                &request.color_labels,
            );
            Ok(estadillo.to_text().into_bytes())
        }
        "rtf" => Ok(export_rtf(&prepared.script).into_bytes()),
        "xlm" => {
            let text = match request.kind.as_deref().unwrap_or("graph") {
                "subtitles" => export_xlm_subtitles(&prepared.script),
                "estadillo" => {
                    export_xlm_estadillo(&prepared.script, &prepared.cast, &prepared.settings)
                }
                _ => export_xlm_graph(&prepared.script, &prepared.cast),
            };
            Ok(text.into_bytes())
        }
        "agenda-pdf" => {
            let convocatorias = build_convocatorias(request);
            let lines = pauta_core::exporter::agenda::convocatoria_pdf_lines(&convocatorias);
            let options = PdfOptions {
                title: format!("{} · CONVOCATORIAS", request.title),
                subtitle: request.date.clone(),
                footer: format!("PAU·TA · {}", request.title),
                line_width: request.line_width.unwrap_or(80),
                page_size: match request.page_size.as_deref() {
                    Some("letter") => PdfPageSize::Letter,
                    Some("a3") => PdfPageSize::A3,
                    Some("half-letter") => PdfPageSize::HalfLetter,
                    _ => PdfPageSize::A4,
                },
                ..PdfOptions::default()
            };
            export_pdf_lines(&lines, &options).map_err(|error| error.to_string())
        }
        "agenda-csv" => {
            let convocatorias = build_convocatorias(request);
            let options = csv_options(request);
            export_convocatorias_csv(&convocatorias, &options)
                .map_err(|error| format!("{error:?}"))
        }
        "dubcard-bmp" => {
            let actors = if request.actors.is_empty() {
                let estadillo = Estadillo::from_script(
                    &prepared.script,
                    &prepared.cast,
                    &prepared.settings,
                );
                estadillo
                    .actors
                    .iter()
                    .map(|item| pauta_core::DubCardActor {
                        actor: item.actor.clone().unwrap_or_default(),
                        takes: item.takes,
                        characters: item.characters.clone(),
                    })
                    .collect()
            } else {
                request
                    .actors
                    .iter()
                    .map(|item| pauta_core::DubCardActor {
                        actor: item.actor.clone(),
                        takes: item.takes,
                        characters: item.characters.clone(),
                    })
                    .collect()
            };
            let mut card = DubCard::new(request.title.clone(), actors)
                .map_err(|error| error.to_string())?;
            card.director = non_empty(&request.team.director);
            card.assistant = non_empty(&request.team.assistant);
            card.translator = non_empty(&request.team.translator);
            card.mixer = non_empty(&request.team.mixer);
            Ok(export_dubcard_bmp(&card, &DubCardBmpOptions::default()))
        }
        other => Err(format!("formato de exportación desconocido: {other}")),
    }
}

fn build_convocatorias(request: &ExportRequest) -> Vec<pauta_core::Convocatoria> {
    request
        .convocatorias
        .iter()
        .map(|item| pauta_core::Convocatoria {
            date: item.date.clone(),
            shift: if item.shift.eq_ignore_ascii_case("tarde") {
                pauta_core::Shift::Afternoon
            } else {
                pauta_core::Shift::Morning
            },
            room: item.room.clone(),
            technician: item.technician.clone(),
            assignments: item
                .assignments
                .iter()
                .map(|assignment| pauta_core::Assignment {
                    actor: assignment.actor.clone(),
                    characters: assignment.characters.clone(),
                    takes: assignment.takes,
                    start_minute: assignment.start_minute,
                    takes_per_hour: if assignment.takes_per_hour == 0 {
                        10
                    } else {
                        assignment.takes_per_hour
                    },
                })
                .collect(),
        })
        .collect()
}

fn csv_options(request: &ExportRequest) -> CsvOptions {
    let separator = request
        .csv_separator
        .as_deref()
        .and_then(|value| value.chars().next())
        .unwrap_or(';');
    CsvOptions {
        separator,
        encoding: if request.csv_cp1252.unwrap_or(false) {
            pauta_core::TextEncoding::Cp1252
        } else {
            pauta_core::TextEncoding::Utf8
        },
        bom: !request.csv_cp1252.unwrap_or(false),
        ..CsvOptions::default()
    }
}

fn non_empty(value: &str) -> Option<String> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        None
    } else {
        Some(trimmed.to_owned())
    }
}

fn label(format: &str) -> &'static str {
    match format {
        "pdf" => "ATRIL",
        "xlsx" => "LIBRO",
        "csv" => "CSV",
        "srt" => "SUBTITULOS",
        "rtf" => "TEXTO",
        "xlm" => "XLM",
        "dubcard-bmp" => "DUBCARD",
        "agenda-pdf" => "CONVOCATORIAS",
        "agenda-csv" => "CONVOCATORIAS",
        "estadillo-txt" => "ESTADILLO",
        _ => "EXPORT",
    }
}

fn sanitize(name: &str) -> String {
    let cleaned: String = name
        .chars()
        .map(|character| match character {
            '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => '_',
            _ => character,
        })
        .collect();
    let trimmed = cleaned.trim().trim_matches('.');
    if trimmed.is_empty() {
        "PROYECTO".to_owned()
    } else {
        trimmed.to_owned()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn breakdown_preview_adaptive() {
        let request = BreakdownRequest {
            text: "MARTA\tHola.\nJACK\tAdiós.\n".into(),
            target_lines: 1,
            max_lines_per_character: None,
            respect_characters: String::new(),
            tolerant: false,
            long_line_threshold: 45,
            short_line_threshold: 20,
            mode: None,
            start_line: None,
        };
        let dto = breakdown_preview(request).expect("pautado");
        assert_eq!(dto.stats.takes, 2);
        assert!(dto.text.contains("TAKE #2"));
    }

    #[test]
    fn text_tool_strips_takes() {
        let dto = text_tool(TextToolRequest {
            text: "TAKE #1\n00:00:01\n*A*\tHola\n".into(),
            action: "strip-takes".into(),
        })
        .expect("tool");
        assert_eq!(dto.removed_lines, 2);
        assert_eq!(dto.text, "*A*\tHola\r\n");
    }

    #[test]
    fn export_srt_from_request() {
        let request = ExportRequest {
            script: "*SUBTÍTULO*\t00:00:01:00 / 00:00:02:00 / Hello / Hola\n".into(),
            title: "DEMO".into(),
            format: "srt".into(),
            ..ExportRequest::default()
        };
        let prepared = prepare(&request).expect("prepared");
        let bytes = build_export(&request, &prepared).expect("srt");
        assert!(String::from_utf8_lossy(&bytes).contains("00:00:01,000 --> 00:00:02,000"));
    }

    #[test]
    fn export_pdf_from_request() {
        let request = ExportRequest {
            script: "TAKE #1\n00:00:01\n*A*\tHola\n".into(),
            title: "DEMO".into(),
            format: "pdf".into(),
            ..ExportRequest::default()
        };
        let prepared = prepare(&request).expect("prepared");
        let bytes = build_export(&request, &prepared).expect("pdf");
        assert!(bytes.starts_with(b"%PDF-1.7"));
    }

    #[test]
    fn exports_agenda_pdf_and_csv() {
        let request = ExportRequest {
            script: "TAKE #1\n00:00:01\n*A*\tHola\n".into(),
            title: "DEMO".into(),
            format: "agenda-csv".into(),
            convocatorias: vec![ExportConvocation {
                date: "2026-01-02".into(),
                shift: "Mañana".into(),
                room: "Sala 1".into(),
                technician: "Nico".into(),
                assignments: vec![ExportAssignment {
                    actor: "Eva".into(),
                    characters: vec!["MARTA".into()],
                    takes: 10,
                    start_minute: 540,
                    takes_per_hour: 20,
                }],
            }],
            ..ExportRequest::default()
        };
        let prepared = prepare(&request).expect("prepared");
        let csv = build_export(&request, &prepared).expect("csv");
        let text = String::from_utf8_lossy(&csv);
        assert!(text.contains("Eva"));
        assert!(text.contains("09:00"));

        let request = ExportRequest {
            format: "agenda-pdf".into(),
            ..request
        };
        let pdf = build_export(&request, &prepared).expect("pdf");
        assert!(pdf.starts_with(b"%PDF-1.7"));
        assert!(String::from_utf8_lossy(&pdf).contains("CONVOCATORIA"));
    }

    #[test]
    fn sanitizes_file_names() {
        assert_eq!(sanitize("A/B:C"), "A_B_C");
        assert_eq!(sanitize("..."), "PROYECTO");
    }
}
