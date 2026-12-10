//! `pauta-core` — lógica de dominio de PAU·TA.
//!
//! Este crate no depende de Tauri ni de ninguna interfaz. El motor se organiza
//! en módulos puros y testeables:
//!
//! - [`timecode`]: aritmética exacta de códigos de tiempo, drop-frame,
//!   resincronización y offset.
//! - [`parser`]: lectura/escritura conservadora del formato de guion de MR2.
//! - [`settings`] y [`legacy_files`]: archivos `settings`, bancos `1`/`2`,
//!   `macros` y `Actores.txt`.
//! - [`color`]: catálogo curado de 16 colores, normalización `#rrggbb`,
//!   contraste automático y traductor de índices legacy de MR2.
//! - [`revision`]: claves `14A`/`14B` y políticas de cómputo.
//! - [`stats`], [`breakdown`], [`production`], [`graph`], [`estadillo`],
//!   [`convocatorias`], [`dubcard`]: estructura de pautado y producción.
//! - [`exporter`] e [`importers`]: contratos de los formatos modernos.
//!
//! Regla de seguridad del proyecto: en código de producción no se usa
//! `unwrap()` ni `expect()`; los errores se modelan con [`thiserror`].

#![deny(unsafe_code)]

pub mod breakdown;
pub mod color;
pub mod convocatorias;
pub mod dubcard;
pub mod encoding;
pub mod error;
pub mod estadillo;
pub mod exporter;
pub mod graph;
pub mod importers;
pub mod legacy_files;
pub mod parser;
pub mod production;
pub mod revision;
pub mod search;
pub mod settings;
pub mod stats;
pub mod store;
pub mod timecode;
pub(crate) mod tokenizer;

pub use breakdown::{
    adaptive_breakdown, breakdown_by_character, character_name, remove_empty_lines, repair_characters,
    repautar, smart_breakdown, strip_take_headers, BreakdownConfig, BreakdownError, BreakdownResult,
    BreakdownStats,
};
pub use color::{
    chart_color_at, chart_color_name, color_label, contrast_text_color, hex_to_mr2_color_index,
    hex_to_rgb, hex_to_rgb_u32, mr2_color_index_to_hex, normalize_hex_color, relative_luminance,
    ChartColor, CHART_COLORS, CONTRAST_DARK, CONTRAST_LIGHT,
};
pub use convocatorias::{
    estimated_end_minutes, Agenda, AgendaConflict, AgendaError, Assignment, Convocatoria, Shift,
};
pub use dubcard::{select_actors, DubCard, DubCardActor, DubCardError, MAX_ACTORS, MIN_ACTORS};
pub use encoding::{
    decode_cp1252, decode_iso_8859_1, decode_legacy, encode_cp1252, encode_iso_8859_1,
    DecodedText, EncodingError, TextEncoding,
};
pub use error::CoreError;
pub use estadillo::{ActorTotal, ColorTotal, Estadillo, EstadilloRow, RollTotal, TimeEstimate};
pub use exporter::{
    export_convocatorias_csv, export_dubcard_bmp, export_pdf_atril, export_pdf_lines, export_rtf,
    export_srt, export_srt_auto, export_srt_from_takes, export_xlm_estadillo,
    export_xlm_graph, export_xlm_subtitles, export_xlsx, write_csv, CsvOptions, DubCardBmpOptions,
    ExportFormat, PdfError, PdfOptions, PdfPageSize, SrtExportError, SrtExportOptions, XlsxError,
    XlsxProjectInfo,
};
pub use graph::{CharacterRow, Grafico, GraphMark, GraphMatrix};
pub use importers::ImportFormat;
pub use importers::{
    import_docx_bytes, import_srt, import_srt_bytes, DocxImportError, DocxImportOptions,
    DocxImportResult, SrtImportError, SrtImportOptions, SrtImportResult, SrtLanguage,
};
pub use legacy_files::{ActorList, LegacyFileError, MacroBank, MacroEntry, MacroList};
pub use parser::{
    parentheticals, parse_script, parse_subtitle_text, sanitize_script_text, short_timecodes,
    sync_marks, CharacterDelimiter, CharacterLine, NewlineStyle, Parenthetical, ParseOptions,
    RawTimecode, RollMarker, Script, ScriptDocument, ScriptError, ScriptLine, ScriptLineKind,
    ScriptWarning, ShortTimecode, SubtitleParts, SyncMark, Take, TakeHeader, TimecodeLine,
    WarningKind, LEGACY_SEPARATOR,
};
pub use production::{CastIndex, CastMember, ProductionSummary, Project};
pub use revision::{effective_indices, RevisionError, RevisionPolicy, TakeKey};
pub use search::{SearchFilter, SearchQuery};
pub use settings::{LegacySettings, SettingKind, SettingValue, SettingsError};
pub use stats::{CharacterStats, ScriptStats};
pub use store::{is_mr2x, load_project, save_project, StoreError, StoredCastMember, StoredProject};
pub use timecode::{
    Fps, FpsParseError, Timecode, TimecodeComponents, TimecodeError, TimecodeOffset,
};

/// Versión de la especificación que este código implementa.
pub const SPEC_VERSION: &str = "1.1";

/// Número máximo de takes que el motor acepta en una sola operación de
/// resincronización, para evitar bloqueos accidentales de la interfaz.
pub const MAX_RESYNC_TAKES: usize = 100_000;
