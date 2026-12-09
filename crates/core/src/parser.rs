//! Parser y escritor del formato de guion de MR2.
//!
//! El parser es **tolerante en lectura y conservador en escritura**:
//!
//! - Conserva cada línea, su terminador (`CRLF`/`LF`) y cualquier texto que no
//!   reconozca. Leer y volver a escribir sin cambios devuelve el mismo texto.
//! - Reconoce cabeceras `TAKE #n`, códigos `HH:MM:SS[:FF]`, personajes
//!   `*NOMBRE*`, cambios de secuencia `--[CA-SE]--`, rollos, subtítulos, TC
//!   cortos y marcas de sincronía.
//! - Nunca descarta texto por no entenderlo: lo clasifica como [`ScriptLineKind::Text`]
//!   y emite un aviso cuando corresponde.

use std::collections::{BTreeMap, HashSet};

use thiserror::Error;

use crate::revision::TakeKey;
use crate::settings::LegacySettings;
use crate::timecode::{Fps, Timecode, TimecodeError, TimecodeOffset};

/// Separador canónico que escribe MR2 (83 guiones).
pub const LEGACY_SEPARATOR: &str =
    "-----------------------------------------------------------------------------------";

/// Estilo de salto de línea.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum NewlineStyle {
    /// `\r\n`.
    Crlf,
    /// `\n`.
    Lf,
    /// Documento sin saltos de línea.
    None,
}

impl NewlineStyle {
    /// Cadena que representa el salto.
    pub fn as_str(self) -> &'static str {
        match self {
            NewlineStyle::Crlf => "\r\n",
            NewlineStyle::Lf => "\n",
            NewlineStyle::None => "",
        }
    }

    fn detect(terminator: &str) -> Self {
        match terminator {
            "\r\n" => NewlineStyle::Crlf,
            "\n" => NewlineStyle::Lf,
            _ => NewlineStyle::None,
        }
    }
}

/// Una línea del documento, con su terminador original.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ScriptLine {
    /// Contenido sin el terminador.
    pub raw: String,
    /// Terminador original (`\r\n`, `\n` o vacío en la última línea).
    pub terminator: String,
    /// Clasificación.
    pub kind: ScriptLineKind,
}

/// Clasificación de una línea.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ScriptLineKind {
    /// Línea vacía o solo espacios.
    Blank,
    /// Separador de guiones (`---...`).
    Separator,
    /// Cabecera de take.
    TakeHeader(TakeHeader),
    /// Línea de timecode inmediatamente posterior a una cabecera.
    Timecode(TimecodeLine),
    /// Intervención de personaje.
    Character(CharacterLine),
    /// `--[CA-SE]--`.
    SequenceChange,
    /// Marcador de rollo/bobina.
    Roll(RollMarker),
    /// Texto literal no clasificado.
    Text,
}

/// Cabecera de take.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TakeHeader {
    /// Número base 1-based.
    pub number: u32,
    /// Sufijo de revisión (`A`, `B`…) cuando la cabecera es `TAKE #14A`.
    pub revision: Option<String>,
}

impl TakeHeader {
    /// Clave canónica del take: `14`, `14A`, `14B`.
    pub fn key(&self) -> String {
        match &self.revision {
            Some(revision) => format!("{}{revision}", self.number),
            None => self.number.to_string(),
        }
    }
}

/// Línea de timecode de una cabecera.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TimecodeLine {
    /// Timecode tal como aparece.
    pub raw: RawTimecode,
}

/// Timecode leído del texto, antes de validarlo contra un framerate.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RawTimecode {
    /// Horas.
    pub hours: u32,
    /// Minutos.
    pub minutes: u32,
    /// Segundos.
    pub seconds: u32,
    /// Frames.
    pub frames: u32,
    /// `true` si el texto incluía frames.
    pub frames_present: bool,
    /// `true` si usaba `;` (drop-frame).
    pub drop_frame: bool,
    /// Texto original recortado.
    pub text: String,
}

impl RawTimecode {
    /// Interpreta `HH:MM:SS`, `HH:MM:SS:FF` o `HH:MM:SS;FF`.
    pub fn parse(raw: &str) -> Option<Self> {
        let text = raw.trim();
        if text.is_empty()
            || text.contains('(')
            || text.contains(')')
            || text.contains(' ')
            || text.contains('\t')
        {
            return None;
        }
        let drop_frame = text.contains(';');
        let normalized = text.replace(';', ":");
        let parts: Vec<&str> = normalized.split(':').collect();
        if parts.len() != 3 && parts.len() != 4 {
            return None;
        }
        let parse_part = |part: &str| -> Option<u32> {
            if part.is_empty() || !part.chars().all(|c| c.is_ascii_digit()) {
                return None;
            }
            part.parse::<u32>().ok()
        };
        let hours = parse_part(parts[0])?;
        let minutes = parse_part(parts[1])?;
        let seconds = parse_part(parts[2])?;
        let frames = if parts.len() == 4 {
            parse_part(parts[3])?
        } else {
            0
        };
        if hours > 23 || minutes > 59 || seconds > 59 || frames > 99 {
            return None;
        }
        Some(Self {
            hours,
            minutes,
            seconds,
            frames,
            frames_present: parts.len() == 4,
            drop_frame,
            text: text.to_owned(),
        })
    }

    /// Convierte a [`Timecode`] validando frames y drop-frame.
    pub fn to_timecode(&self, fps: Fps) -> Result<Timecode, TimecodeError> {
        self.to_timecode_with_drop(fps, None)
    }

    /// Convierte forzando (o no) drop-frame.
    ///
    /// Si el texto no traía frames y el modo es drop-frame, un `HH:MM:00`
    /// situado en un minuto que empieza saltando frames se interpreta como el
    /// primer frame válido (`;02` en 29.97). Así el operador puede teclear
    /// `00:01:00` sin conocer la regla.
    pub fn to_timecode_with_drop(
        &self,
        fps: Fps,
        force_drop_frame: Option<bool>,
    ) -> Result<Timecode, TimecodeError> {
        let drop_frame = force_drop_frame.unwrap_or(self.drop_frame);
        let mut frames = self.frames;
        if drop_frame
            && !self.frames_present
            && self.seconds == 0
            && self.minutes % 10 != 0
            && frames < fps.drop_frames_per_minute()
        {
            frames = fps.drop_frames_per_minute();
        }
        Timecode::from_hmsf(
            self.hours,
            self.minutes,
            self.seconds,
            frames,
            fps,
            drop_frame,
        )
    }
}

/// Delimitador entre `*PERSONAJE*` y su texto.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CharacterDelimiter {
    /// Tabulador canónico.
    Tab,
    /// Espacios (tolerado con aviso).
    Spaces,
    /// Sin texto tras el personaje.
    None,
}

/// Intervención de un personaje.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CharacterLine {
    /// Nombre sin asteriscos.
    pub name: String,
    /// Texto posterior al delimitador.
    pub text: String,
    /// Delimitador encontrado.
    pub delimiter: CharacterDelimiter,
}

impl CharacterLine {
    /// `true` si el nombre está en la lista exacta de subtítulos.
    pub fn is_subtitle(&self, names: &[String]) -> bool {
        names.iter().any(|name| name == &self.name)
    }

    /// Descompone una línea de subtítulo (`TC IN / TC OUT / original / traducción`).
    pub fn subtitle_parts(&self) -> Option<SubtitleParts> {
        parse_subtitle_text(&self.text)
    }
}

/// Marcador de rollo/bobina.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct RollMarker {
    /// Número de rollo.
    pub number: u32,
}

/// Una toma completa del guion.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Take {
    /// Número base de la cabecera (`14` en `TAKE #14A`).
    pub number: u32,
    /// Sufijo de revisión (`A` en `TAKE #14A`).
    pub revision: Option<String>,
    /// Índice 0-based de la línea de cabecera.
    pub header_line: usize,
    /// Índice 0-based de la línea de timecode, si existe.
    pub timecode_line: Option<usize>,
    /// Timecode leído.
    pub timecode: Option<RawTimecode>,
    /// Índice 0-based exclusivo de fin de take.
    pub end_line: usize,
    /// Personajes que intervienen, sin duplicados y en orden de aparición.
    pub characters: Vec<String>,
    /// Rollo al que pertenece, si se declaró antes.
    pub roll: Option<u32>,
}

impl Take {
    /// Clave canónica del take: `14`, `14A`, `14B`.
    pub fn key(&self) -> String {
        match &self.revision {
            Some(revision) => format!("{}{revision}", self.number),
            None => self.number.to_string(),
        }
    }

    /// `true` si el take es una revisión (`14A`).
    pub fn is_revision(&self) -> bool {
        self.revision.is_some()
    }

    /// `true` si un personaje aparece en el take.
    pub fn has_character(&self, name: &str) -> bool {
        self.characters.iter().any(|character| character == name)
    }
}

/// Parte textual de un subtítulo.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SubtitleParts {
    /// TC de entrada.
    pub timecode_in: String,
    /// TC de salida.
    pub timecode_out: String,
    /// Texto en idioma original.
    pub original: String,
    /// Texto traducido.
    pub translation: String,
}

/// Timecode corto entre paréntesis: `(02)` o `(02:24)`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ShortTimecode {
    /// Texto original, incluidos paréntesis.
    pub raw: String,
    /// Minutos, si el formato es `mm:ss`.
    pub minutes: Option<u32>,
    /// Segundos.
    pub seconds: u32,
    /// Posición inicial en el texto.
    pub start: usize,
}

/// Marca de sincronía o interpretación.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum SyncMark {
    /// `(ON)`.
    On,
    /// `(OFF)`.
    Off,
    /// `(G)` / `(GRITO)`.
    Grito,
    /// `(GS)`.
    GritoSeco,
    /// `(CP)`.
    Caida,
    /// `(DE)`.
    DeEspaldas,
    /// `(AD LIBS)`.
    AdLibs,
    /// `(P)`.
    Pensamiento,
    /// `(TLF)`.
    Telefono,
    /// `(FILTR)`.
    Filtro,
    /// `(TAP)`.
    Tapado,
    /// `(TV)`.
    Television,
    /// `(RADIO)`.
    Radio,
    /// `(SORBE)`.
    Sorber,
    /// `(BESO)`.
    Beso,
    /// `(RESP)`.
    Respiracion,
    /// `(SILBA)`.
    Silbido,
    /// `(ORIGINAL)`.
    Original,
    /// `(VO)`.
    VozOriginal,
    /// `(RISA)` / `(RIE)`.
    Risa,
    /// `(AMBIENTE)`.
    Ambiente,
    /// `(LLORA)`.
    Llora,
    /// Barra `/`.
    Slash,
    /// Marca no catalogada.
    Custom(String),
}

impl SyncMark {
    /// Interpreta el contenido de un paréntesis.
    pub fn from_token(token: &str) -> Option<Self> {
        let normalized = token.trim().to_ascii_uppercase();
        let mark = match normalized.as_str() {
            "ON" => Self::On,
            "OFF" => Self::Off,
            "G" | "GRITO" => Self::Grito,
            "GS" => Self::GritoSeco,
            "CP" => Self::Caida,
            "DE" => Self::DeEspaldas,
            "AD LIBS" | "ADLIBS" => Self::AdLibs,
            "P" => Self::Pensamiento,
            "TLF" => Self::Telefono,
            "FILTR" => Self::Filtro,
            "TAP" => Self::Tapado,
            "TV" => Self::Television,
            "RADIO" => Self::Radio,
            "SORBE" => Self::Sorber,
            "BESO" => Self::Beso,
            "RESP" => Self::Respiracion,
            "SILBA" => Self::Silbido,
            "ORIGINAL" => Self::Original,
            "VO" => Self::VozOriginal,
            "RISA" | "RIE" => Self::Risa,
            "AMBIENTE" => Self::Ambiente,
            "LLORA" => Self::Llora,
            _ => Self::Custom(token.trim().to_owned()),
        };
        Some(mark)
    }

    /// Texto canónico de la marca, sin paréntesis.
    pub fn token(&self) -> &str {
        match self {
            Self::On => "ON",
            Self::Off => "OFF",
            Self::Grito => "G",
            Self::GritoSeco => "GS",
            Self::Caida => "CP",
            Self::DeEspaldas => "DE",
            Self::AdLibs => "AD LIBS",
            Self::Pensamiento => "P",
            Self::Telefono => "TLF",
            Self::Filtro => "FILTR",
            Self::Tapado => "TAP",
            Self::Television => "TV",
            Self::Radio => "RADIO",
            Self::Sorber => "SORBE",
            Self::Beso => "BESO",
            Self::Respiracion => "RESP",
            Self::Silbido => "SILBA",
            Self::Original => "ORIGINAL",
            Self::VozOriginal => "VO",
            Self::Risa => "RISA",
            Self::Ambiente => "AMBIENTE",
            Self::Llora => "LLORA",
            Self::Slash => "/",
            Self::Custom(value) => value,
        }
    }
}

/// Paréntesis encontrado en un texto.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Parenthetical {
    /// Texto completo, incluidos paréntesis.
    pub raw: String,
    /// Contenido interior.
    pub content: String,
    /// Posición inicial.
    pub start: usize,
    /// Posición final exclusiva.
    pub end: usize,
}

/// Tipo de aviso.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum WarningKind {
    /// Cabecera de take sin TC.
    MissingTimecode,
    /// Línea que parece TC pero no lo es.
    InvalidTimecode,
    /// Número de take repetido.
    DuplicateTakeNumber,
    /// Nombre de personaje demasiado largo.
    CharacterNameTooLong,
    /// Personaje sin TAB.
    CharacterWithoutTab,
    /// `*...` sin cierre.
    UnclosedCharacter,
    /// Nombre vacío.
    EmptyCharacterName,
    /// Texto antes del primer take.
    TextBeforeFirstTake,
    /// Take sin TC al resincronizar.
    TakeWithoutTimecode,
}

/// Aviso del parser.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ScriptWarning {
    /// Línea 1-based.
    pub line: usize,
    /// Tipo.
    pub kind: WarningKind,
    /// Mensaje legible.
    pub message: String,
}

/// Opciones de parseo.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ParseOptions {
    /// Framerate del proyecto.
    pub fps: Fps,
    /// Modo drop-frame por defecto para TCs sin `;`.
    pub drop_frame: bool,
    /// Nombres exactos que se consideran subtítulos.
    pub subtitle_names: Vec<String>,
    /// Longitud máxima de nombre de personaje.
    pub max_name_length: usize,
}

impl Default for ParseOptions {
    fn default() -> Self {
        Self {
            fps: Fps::FPS_25,
            drop_frame: false,
            subtitle_names: crate::settings::DEFAULT_SUBTITLE_NAMES
                .split(" / ")
                .map(str::to_owned)
                .collect(),
            max_name_length: 20,
        }
    }
}

impl ParseOptions {
    /// Construye opciones a partir de `settings`.
    pub fn from_settings(settings: &LegacySettings) -> Self {
        let mut options = Self::default();
        options.subtitle_names = settings.subtitle_names();
        let max = settings.max_character_length();
        if max > 0 {
            options.max_name_length = max as usize;
        }
        options
    }
}

/// Documento de guion con sus líneas.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ScriptDocument {
    /// Líneas en orden.
    pub lines: Vec<ScriptLine>,
    /// Estilo de salto dominante.
    pub default_newline: NewlineStyle,
}

impl ScriptDocument {
    /// Reconstruye el texto original.
    pub fn to_text(&self) -> String {
        let mut out = String::new();
        for line in &self.lines {
            out.push_str(&line.raw);
            out.push_str(&line.terminator);
        }
        out
    }

    /// `true` si el documento no tiene líneas.
    pub fn is_empty(&self) -> bool {
        self.lines.is_empty()
    }
}

/// Resultado del parseo de un guion.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Script {
    /// Documento con líneas clasificadas.
    pub document: ScriptDocument,
    /// Takes detectados.
    pub takes: Vec<Take>,
    /// Avisos de compatibilidad.
    pub warnings: Vec<ScriptWarning>,
    /// Opciones usadas.
    pub options: ParseOptions,
}

/// Error de operaciones sobre un guion.
#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum ScriptError {
    /// Error de timecode.
    #[error(transparent)]
    Timecode(#[from] TimecodeError),
    /// Un take no tiene timecode.
    #[error("el take {0} no tiene timecode")]
    TakeWithoutTimecode(u32),
    /// No hay takes.
    #[error("el guion no contiene ningún take")]
    NoTakes,
    /// El nuevo TC no es válido.
    #[error("timecode nuevo inválido: {0}")]
    InvalidNewTimecode(String),
    /// No existe un take con esa clave.
    #[error("no existe el take {0}")]
    TakeNotFound(String),
    /// La operación exige una revisión (`14A`), no un take base.
    #[error("el take {0} no es una revisión")]
    NotRevision(String),
    /// Clave de revisión inválida.
    #[error(transparent)]
    Revision(#[from] crate::revision::RevisionError),
}

/// Parsea un guion de MR2.
pub fn parse_script(input: &str, options: &ParseOptions) -> Script {
    let cleaned = sanitize_script_text(input);
    let raw_lines = split_lines(&cleaned);
    let default_newline = raw_lines
        .iter()
        .find_map(|(_, terminator)| {
            if terminator.is_empty() {
                None
            } else {
                Some(NewlineStyle::detect(terminator))
            }
        })
        .unwrap_or(NewlineStyle::Crlf);

    let mut lines: Vec<ScriptLine> = Vec::with_capacity(raw_lines.len());
    let mut takes: Vec<Take> = Vec::new();
    let mut warnings: Vec<ScriptWarning> = Vec::new();
    let mut current_take: Option<usize> = None;
    let mut expect_timecode = false;
    let mut seen_numbers: HashSet<String> = HashSet::new();
    let mut pending_roll: Option<u32> = None;

    for (index, (raw, terminator)) in raw_lines.into_iter().enumerate() {
        let trimmed = raw.trim();
        let line_number = index + 1;

        if trimmed.is_empty() {
            lines.push(ScriptLine {
                raw,
                terminator,
                kind: ScriptLineKind::Blank,
            });
            continue;
        }

        if let Some((header, inline_timecode)) = parse_take_header_with_timecode(&raw) {
            if let Some(previous) = current_take {
                if let Some(take) = takes.get_mut(previous) {
                    take.end_line = index;
                }
            }
            if !seen_numbers.insert(header.key()) {
                warnings.push(ScriptWarning {
                    line: line_number,
                    kind: WarningKind::DuplicateTakeNumber,
                    message: format!("el take #{} aparece más de una vez", header.key()),
                });
            }
            if let Some(timecode) = &inline_timecode {
                let effective_drop = timecode.drop_frame || options.drop_frame;
                if let Err(error) =
                    timecode.to_timecode_with_drop(options.fps, Some(effective_drop))
                {
                    warnings.push(ScriptWarning {
                        line: line_number,
                        kind: WarningKind::InvalidTimecode,
                        message: error.to_string(),
                    });
                }
            }
            let has_inline_timecode = inline_timecode.is_some();
            let take = Take {
                number: header.number,
                revision: header.revision.clone(),
                header_line: index,
                timecode_line: has_inline_timecode.then_some(index),
                timecode: inline_timecode,
                end_line: index + 1,
                characters: Vec::new(),
                roll: pending_roll.take(),
            };
            takes.push(take);
            current_take = Some(takes.len() - 1);
            // Un TAKE con TC en la misma línea no espera otra línea de TC; el
            // resto de variantes (TAKE 001, TAKE #1…) sí lo esperan.
            expect_timecode = !has_inline_timecode;
            lines.push(ScriptLine {
                raw,
                terminator,
                kind: ScriptLineKind::TakeHeader(header),
            });
            continue;
        }

        if expect_timecode {
            if let Some(raw_timecode) = RawTimecode::parse(&raw) {
                let effective_drop = raw_timecode.drop_frame || options.drop_frame;
                let valid =
                    raw_timecode.to_timecode_with_drop(options.fps, Some(effective_drop));
                if let Err(error) = &valid {
                    warnings.push(ScriptWarning {
                        line: line_number,
                        kind: WarningKind::InvalidTimecode,
                        message: error.to_string(),
                    });
                }
                if let Some(take_index) = current_take {
                    if let Some(take) = takes.get_mut(take_index) {
                        take.timecode_line = Some(index);
                        take.timecode = Some(raw_timecode.clone());
                    }
                }
                expect_timecode = false;
                lines.push(ScriptLine {
                    raw,
                    terminator,
                    kind: ScriptLineKind::Timecode(TimecodeLine {
                        raw: raw_timecode,
                    }),
                });
                continue;
            }
            warnings.push(ScriptWarning {
                line: line_number,
                kind: if looks_like_timecode(&raw) {
                    WarningKind::InvalidTimecode
                } else {
                    WarningKind::MissingTimecode
                },
                message: "la cabecera de take no va seguida de un timecode válido".to_owned(),
            });
            expect_timecode = false;
        }

        if is_separator(&raw) {
            lines.push(ScriptLine {
                raw,
                terminator,
                kind: ScriptLineKind::Separator,
            });
            continue;
        }

        if is_sequence_change(&raw) {
            lines.push(ScriptLine {
                raw,
                terminator,
                kind: ScriptLineKind::SequenceChange,
            });
            continue;
        }

        if let Some(roll) = parse_roll(&raw) {
            pending_roll = Some(roll.number);
            lines.push(ScriptLine {
                raw,
                terminator,
                kind: ScriptLineKind::Roll(roll),
            });
            continue;
        }

        if let Some(character) = parse_character_line(&raw) {
            match &character {
                CharacterParse::Ok(line) => {
                    if line.name.chars().count() > options.max_name_length {
                        warnings.push(ScriptWarning {
                            line: line_number,
                            kind: WarningKind::CharacterNameTooLong,
                            message: format!(
                                "el personaje *{}* supera {} caracteres",
                                line.name, options.max_name_length
                            ),
                        });
                    }
                    if line.delimiter == CharacterDelimiter::Spaces {
                        warnings.push(ScriptWarning {
                            line: line_number,
                            kind: WarningKind::CharacterWithoutTab,
                            message: "se esperaba un TAB entre el personaje y el texto".to_owned(),
                        });
                    }
                    if let Some(take_index) = current_take {
                        if let Some(take) = takes.get_mut(take_index) {
                            if !take.characters.iter().any(|name| name == &line.name) {
                                take.characters.push(line.name.clone());
                            }
                        }
                    } else {
                        warnings.push(ScriptWarning {
                            line: line_number,
                            kind: WarningKind::TextBeforeFirstTake,
                            message: "intervención de personaje antes del primer take".to_owned(),
                        });
                    }
                    lines.push(ScriptLine {
                        raw,
                        terminator,
                        kind: ScriptLineKind::Character(line.clone()),
                    });
                    continue;
                }
                CharacterParse::EmptyName => {
                    warnings.push(ScriptWarning {
                        line: line_number,
                        kind: WarningKind::EmptyCharacterName,
                        message: "nombre de personaje vacío".to_owned(),
                    });
                }
                CharacterParse::Unclosed => {
                    warnings.push(ScriptWarning {
                        line: line_number,
                        kind: WarningKind::UnclosedCharacter,
                        message: "falta el asterisco de cierre del personaje".to_owned(),
                    });
                }
            }
        }

        lines.push(ScriptLine {
            raw,
            terminator,
            kind: ScriptLineKind::Text,
        });
    }

    if let Some(previous) = current_take {
        if let Some(take) = takes.get_mut(previous) {
            take.end_line = lines.len();
        }
    }

    Script {
        document: ScriptDocument {
            lines,
            default_newline,
        },
        takes,
        warnings,
        options: options.clone(),
    }
}

impl Script {
    /// Reconstruye el texto original.
    pub fn to_text(&self) -> String {
        self.document.to_text()
    }

    /// Número de takes.
    pub fn take_count(&self) -> usize {
        self.takes.len()
    }

    /// Cuenta takes por personaje, una vez por take.
    pub fn character_take_counts(&self) -> BTreeMap<String, usize> {
        let mut counts = BTreeMap::new();
        for take in &self.takes {
            for character in &take.characters {
                *counts.entry(character.clone()).or_insert(0) += 1;
            }
        }
        counts
    }

    /// Cuenta takes por personaje ignorando mayúsculas/minúsculas.
    pub fn character_take_counts_case_insensitive(&self) -> BTreeMap<String, usize> {
        let mut counts: BTreeMap<String, usize> = BTreeMap::new();
        for take in &self.takes {
            let mut seen = HashSet::new();
            for character in &take.characters {
                let key = character.to_lowercase();
                if seen.insert(key.clone()) {
                    *counts.entry(key).or_insert(0) += 1;
                }
            }
        }
        counts
    }

    /// Líneas de subtítulo detectadas según la lista exacta.
    pub fn subtitles(&self) -> Vec<SubtitleParts> {
        let mut subtitles = Vec::new();
        for line in &self.document.lines {
            if let ScriptLineKind::Character(character) = &line.kind {
                if character.is_subtitle(&self.options.subtitle_names) {
                    if let Some(parts) = character.subtitle_parts() {
                        subtitles.push(parts);
                    }
                }
            }
        }
        subtitles
    }

    /// Renumera los takes en orden de documento y actualiza las cabeceras.
    ///
    /// Las bases se renumeran `1..N` y cada revisión conserva su sufijo
    /// (`14A` pasa a `15A` si su base pasa a `15`).
    pub fn renumber_takes(&mut self) {
        let mut new_base = 0u32;
        let mut previous_base: Option<u32> = None;
        for take in self.takes.iter_mut() {
            if previous_base != Some(take.number) {
                new_base += 1;
                previous_base = Some(take.number);
            }
            let new_number = new_base;
            if let Some(line) = self.document.lines.get_mut(take.header_line) {
                if let Some(rewritten) = rewrite_take_number(&line.raw, new_number) {
                    line.raw = rewritten;
                }
                line.kind = ScriptLineKind::TakeHeader(TakeHeader {
                    number: new_number,
                    revision: take.revision.clone(),
                });
            }
            take.number = new_number;
        }
    }

    /// Resincroniza un rango de takes (1-based) fijando el TC del primero.
    ///
    /// Solo cambia cabeceras de take. No toca TC cortos ni subtítulos, salvo
    /// que en el futuro se añada una opción explícita.
    pub fn resync_takes(
        &mut self,
        first: usize,
        last: usize,
        new_first: &str,
    ) -> Result<TimecodeOffset, ScriptError> {
        let total = self.takes.len();
        if first == 0 || last == 0 || first > last || last > total {
            return Err(TimecodeError::InvalidRange { first, last, total }.into());
        }
        let current_first = self
            .takes
            .get(first - 1)
            .and_then(|take| take.timecode.clone())
            .ok_or_else(|| {
                ScriptError::TakeWithoutTimecode(
                    self.takes.get(first - 1).map(|t| t.number).unwrap_or(0),
                )
            })?;
        let new_raw = RawTimecode::parse(new_first)
            .ok_or_else(|| ScriptError::InvalidNewTimecode(new_first.to_owned()))?;

        let drop_mode = current_first.drop_frame || self.options.drop_frame;
        let current_tc =
            current_first.to_timecode_with_drop(self.options.fps, Some(drop_mode))?;
        let new_tc = new_raw.to_timecode_with_drop(self.options.fps, Some(drop_mode))?;
        let offset = TimecodeOffset::between(current_tc, new_tc)?;

        for index in first - 1..last {
            let Some(take) = self.takes.get(index) else {
                continue;
            };
            let Some(raw_timecode) = take.timecode.clone() else {
                self.warnings.push(ScriptWarning {
                    line: take.header_line + 1,
                    kind: WarningKind::TakeWithoutTimecode,
                    message: format!("el take #{} no tiene timecode; se omite", take.number),
                });
                continue;
            };
            let original = raw_timecode.to_timecode_with_drop(self.options.fps, Some(drop_mode))?;
            let shifted = offset.apply(original);
            let include_frames = raw_timecode.frames_present || shifted.components().frames != 0;
            let formatted = shifted.format_with_frames(include_frames);
            let line_index = take.timecode_line.unwrap_or(take.header_line);
            if let Some(line) = self.document.lines.get_mut(line_index) {
                line.raw = formatted.clone();
                if let Some(reparsed) = RawTimecode::parse(&formatted) {
                    line.kind = ScriptLineKind::Timecode(TimecodeLine { raw: reparsed });
                }
            }
            if let Some(take) = self.takes.get_mut(index) {
                take.timecode = RawTimecode::parse(&formatted);
            }
        }
        Ok(offset)
    }

    /// Devuelve el take con la clave indicada.
    pub fn take_by_key(&self, key: &str) -> Option<&Take> {
        self.takes.iter().find(|take| take.key() == key)
    }

    /// Crea la siguiente revisión de un take (`14` → `14A`, `14A` → `14B`).
    ///
    /// `duplicate` copia el texto y los personajes del take original; el TC no
    /// se copia (queda pendiente para que el operador lo introduzca con F2).
    /// Devuelve la clave nueva.
    pub fn create_revision(
        &mut self,
        key: &str,
        duplicate: bool,
    ) -> Result<String, ScriptError> {
        let take = self
            .take_by_key(key)
            .cloned()
            .ok_or_else(|| ScriptError::TakeNotFound(key.to_owned()))?;
        let base = take.number;
        let mut suffixes: Vec<String> = self
            .takes
            .iter()
            .filter(|item| item.number == base)
            .filter_map(|item| item.revision.clone())
            .collect();
        suffixes.sort_by(|left, right| (left.len(), left).cmp(&(right.len(), right)));
        let new_revision = match suffixes.last() {
            Some(current) => TakeKey::revision(base, current)
                .map_err(ScriptError::Revision)?
                .next_revision()
                .map_err(ScriptError::Revision)?
                .suffix()
                .unwrap_or("A")
                .to_owned(),
            None => "A".to_owned(),
        };
        let new_key = format!("{base}{new_revision}");
        let newline = self.document.default_newline.as_str().to_owned();
        let newline = if newline.is_empty() { "\r\n".to_owned() } else { newline };

        let mut block: Vec<ScriptLine> = Vec::new();
        block.push(ScriptLine {
            raw: LEGACY_SEPARATOR.to_owned(),
            terminator: newline.clone(),
            kind: ScriptLineKind::Separator,
        });
        block.push(ScriptLine {
            raw: format!("TAKE #{new_key}"),
            terminator: newline.clone(),
            kind: ScriptLineKind::TakeHeader(TakeHeader {
                number: base,
                revision: Some(new_revision),
            }),
        });
        if duplicate {
            for index in take.header_line + 1..take.end_line {
                if Some(index) == take.timecode_line {
                    continue;
                }
                let Some(line) = self.document.lines.get(index) else {
                    continue;
                };
                if matches!(
                    line.kind,
                    ScriptLineKind::Separator | ScriptLineKind::TakeHeader(_)
                ) {
                    continue;
                }
                block.push(ScriptLine {
                    raw: line.raw.clone(),
                    terminator: newline.clone(),
                    kind: line.kind.clone(),
                });
            }
        }

        let insert_at = take.end_line.min(self.document.lines.len());
        for (offset, line) in block.into_iter().enumerate() {
            self.document.lines.insert(insert_at + offset, line);
        }
        self.reparse_in_place();
        Ok(new_key)
    }

    /// Elimina una revisión (`14A`). No permite borrar el take base.
    pub fn remove_revision(&mut self, key: &str) -> Result<(), ScriptError> {
        let take = self
            .take_by_key(key)
            .cloned()
            .ok_or_else(|| ScriptError::TakeNotFound(key.to_owned()))?;
        if !take.is_revision() {
            return Err(ScriptError::NotRevision(key.to_owned()));
        }
        let start = if take.header_line > 0
            && matches!(
                self.document.lines.get(take.header_line - 1).map(|line| &line.kind),
                Some(ScriptLineKind::Separator)
            )
        {
            take.header_line - 1
        } else {
            take.header_line
        };
        self.document.lines.drain(start..take.end_line);
        self.reparse_in_place();
        Ok(())
    }

    /// Recalcula líneas y takes conservando las opciones del documento.
    pub fn reparse_in_place(&mut self) {
        let reparsed = parse_script(&self.to_text(), &self.options);
        *self = reparsed;
    }

    /// Pares base/revisión resueltos para la vista de revisiones.
    pub fn revision_pairs(&self) -> Vec<(String, Vec<String>)> {
        let mut bases: Vec<(u32, String, Vec<String>)> = Vec::new();
        for take in &self.takes {
            match bases.iter_mut().find(|(base, _, _)| *base == take.number) {
                Some((_, _, revisions)) => {
                    if take.revision.is_some() {
                        revisions.push(take.key());
                    }
                }
                None => {
                    let mut revisions = Vec::new();
                    if take.revision.is_some() {
                        revisions.push(take.key());
                    }
                    bases.push((take.number, take.key(), revisions));
                }
            }
        }
        bases
            .into_iter()
            .filter(|(_, _, revisions)| !revisions.is_empty())
            .map(|(_, base, revisions)| (base, revisions))
            .collect()
    }

    /// Aplica un [`TimecodeOffset`] ya calculado a un rango de takes (1-based).
    ///
    /// Es la operación de “Offset” del motor: conserva las diferencias
    /// relativas entre los takes del rango y no toca el resto del documento.
    pub fn apply_offset(
        &mut self,
        first: usize,
        last: usize,
        offset: TimecodeOffset,
    ) -> Result<(), ScriptError> {
        let total = self.takes.len();
        if first == 0 || last == 0 || first > last || last > total {
            return Err(TimecodeError::InvalidRange { first, last, total }.into());
        }

        for index in first - 1..last {
            let Some(take) = self.takes.get(index) else {
                continue;
            };
            let Some(raw_timecode) = take.timecode.clone() else {
                self.warnings.push(ScriptWarning {
                    line: take.header_line + 1,
                    kind: WarningKind::TakeWithoutTimecode,
                    message: format!("el take #{} no tiene timecode; se omite", take.number),
                });
                continue;
            };
            let drop_mode = raw_timecode.drop_frame || self.options.drop_frame;
            let original = raw_timecode.to_timecode_with_drop(self.options.fps, Some(drop_mode))?;
            let shifted = offset.apply(original);
            let include_frames = raw_timecode.frames_present || shifted.components().frames != 0;
            let formatted = shifted.format_with_frames(include_frames);
            let line_index = take.timecode_line.unwrap_or(take.header_line);
            if let Some(line) = self.document.lines.get_mut(line_index) {
                line.raw = formatted.clone();
                if let Some(reparsed) = RawTimecode::parse(&formatted) {
                    line.kind = ScriptLineKind::Timecode(TimecodeLine { raw: reparsed });
                }
            }
            if let Some(take) = self.takes.get_mut(index) {
                take.timecode = RawTimecode::parse(&formatted);
            }
        }
        Ok(())
    }
}

/// Extrae los paréntesis de un texto.
pub fn parentheticals(text: &str) -> Vec<Parenthetical> {
    let mut out = Vec::new();
    let mut start = None;
    for (index, ch) in text.char_indices() {
        match ch {
            '(' if start.is_none() => start = Some(index),
            ')' => {
                if let Some(open) = start.take() {
                    let end = index + ch.len_utf8();
                    let content = text[open + 1..index].to_owned();
                    out.push(Parenthetical {
                        raw: text[open..end].to_owned(),
                        content,
                        start: open,
                        end,
                    });
                }
            }
            _ => {}
        }
    }
    out
}

/// Extrae TC cortos `(SS)` o `(MM:SS)` de un texto.
pub fn short_timecodes(text: &str) -> Vec<ShortTimecode> {
    let mut out = Vec::new();
    for parenthetical in parentheticals(text) {
        let content = parenthetical.content.trim();
        let parts: Vec<&str> = content.split(':').collect();
        if parts.is_empty() || parts.len() > 2 {
            continue;
        }
        if !parts
            .iter()
            .all(|part| !part.is_empty() && part.chars().all(|c| c.is_ascii_digit()))
        {
            continue;
        }
        let (minutes, seconds) = if parts.len() == 2 {
            let minutes = parts[0].parse::<u32>().ok();
            let seconds = parts[1].parse::<u32>().ok();
            (minutes, seconds)
        } else {
            (None, parts[0].parse::<u32>().ok())
        };
        let Some(seconds) = seconds else {
            continue;
        };
        if seconds > 59 || minutes.is_some_and(|value| value > 59) {
            continue;
        }
        out.push(ShortTimecode {
            raw: parenthetical.raw,
            minutes,
            seconds,
            start: parenthetical.start,
        });
    }
    out
}

/// Extrae marcas de sincronía en orden de aparición.
pub fn sync_marks(text: &str) -> Vec<SyncMark> {
    let mut marks: Vec<(usize, SyncMark)> = Vec::new();
    for parenthetical in parentheticals(text) {
        if let Some(mark) = SyncMark::from_token(&parenthetical.content) {
            marks.push((parenthetical.start, mark));
        }
    }
    for (index, _) in text.match_indices('/') {
        marks.push((index, SyncMark::Slash));
    }
    marks.sort_by_key(|(index, _)| *index);
    marks.into_iter().map(|(_, mark)| mark).collect()
}

/// Descompone el texto de un subtítulo.
pub fn parse_subtitle_text(text: &str) -> Option<SubtitleParts> {
    let parts: Vec<&str> = text.split(" / ").collect();
    if parts.len() < 2 {
        return None;
    }
    RawTimecode::parse(parts[0])?;
    RawTimecode::parse(parts[1])?;
    let original = parts.get(2).copied().unwrap_or("").trim().to_owned();
    let translation = parts
        .get(3..)
        .map(|rest| rest.join(" / "))
        .unwrap_or_default()
        .trim()
        .to_owned();
    Some(SubtitleParts {
        timecode_in: parts[0].trim().to_owned(),
        timecode_out: parts[1].trim().to_owned(),
        original,
        translation,
    })
}

// ---------------------------------------------------------------------------
// Utilidades internas
// ---------------------------------------------------------------------------
// Saneado de texto
// ---------------------------------------------------------------------------

/// Normaliza el texto de un guion para poder analizarlo y renderizarlo sin
/// caracteres de control invisibles.
///
/// - `CRLF` se conserva para mantener el round-trip; un `CR` solitario se
///   convierte en `LF`.
/// - Se eliminan `NUL`, `VT` (0x0B), `FF`/salto de página de Word (0x0C),
///   controles C0/C1 y el BOM (`U+FEFF`).
/// - Se conservan `LF` y `TAB`, y por supuesto `<` y `>` (el renderizado React
///   los escapa como texto, nunca como HTML).
///
/// No se aplica a los bytes originales legacy: solo al texto que se analiza o
/// se muestra, de modo que un archivo se pueda volver a escribir sin perder
/// información distinta de los controles invisibles.
pub fn sanitize_script_text(input: &str) -> String {
    let mut output = String::with_capacity(input.len());
    let mut chars = input.chars().peekable();
    while let Some(ch) = chars.next() {
        match ch {
            '\r' => {
                // CRLF se conserva para no romper el round-trip legacy; un CR
                // solitario se normaliza a LF.
                if chars.peek() == Some(&'\n') {
                    chars.next();
                    output.push('\r');
                    output.push('\n');
                } else {
                    output.push('\n');
                }
            }
            '\n' | '\t' => output.push(ch),
            '\u{0000}' | '\u{000B}' | '\u{000C}' | '\u{FEFF}' => {}
            '\u{2028}' | '\u{2029}' => output.push('\n'),
            ch if ch.is_control() => {}
            ch => output.push(ch),
        }
    }
    output
}

// ---------------------------------------------------------------------------
// Líneas
// ---------------------------------------------------------------------------

fn split_lines(input: &str) -> Vec<(String, String)> {
    let bytes = input.as_bytes();
    let mut lines = Vec::new();
    let mut start = 0usize;
    let mut index = 0usize;
    while index < bytes.len() {
        if bytes[index] == b'\n' {
            let mut end = index;
            let terminator = if end > start && bytes[end - 1] == b'\r' {
                end -= 1;
                "\r\n"
            } else {
                "\n"
            };
            lines.push((input[start..end].to_owned(), terminator.to_owned()));
            start = index + 1;
        }
        index += 1;
    }
    if start < bytes.len() {
        lines.push((input[start..].to_owned(), String::new()));
    }
    lines
}

fn is_separator(raw: &str) -> bool {
    let trimmed = raw.trim();
    trimmed.len() >= 3 && trimmed.chars().all(|ch| ch == '-')
}

fn looks_like_timecode(raw: &str) -> bool {
    let trimmed = raw.trim();
    trimmed.contains(':')
        && trimmed
            .chars()
            .all(|ch| ch.is_ascii_digit() || matches!(ch, ':' | ';'))
}

/// Reconoce una cabecera de take y, si viene en la misma línea, su timecode.
///
/// Variantes aceptadas (además de las clásicas `TAKE #1` / `TAKE #1A`):
/// `TAKE 001`, `Take 1`, `TAKE 1 01:00:12`, `TAKE 1 - 01:00:12:00`,
/// `TAKE 1 (01:00:12)` o `TAKE 1 TC 01:00:12`. El texto original de la línea
/// nunca se modifica: el parser solo clasifica y extrae el TC.
fn parse_take_header_with_timecode(raw: &str) -> Option<(TakeHeader, Option<RawTimecode>)> {
    let trimmed = raw.trim();
    if let Some((start, end, timecode)) = find_inline_timecode(trimmed) {
        let tail = &trimmed[end..];
        let tail_is_decorative = tail
            .chars()
            .all(|ch| ch.is_whitespace() || matches!(ch, '-' | ')' | ']' | ',' | '.'));
        if tail_is_decorative {
            let mut header_text = String::with_capacity(trimmed.len());
            header_text.push_str(&trimmed[..start]);
            let head = strip_trailing_tc_label(header_text.as_str());
            if let Some(header) = parse_take_header_core(head) {
                return Some((header, timecode));
            }
        }
    }
    parse_take_header_core(trimmed).map(|header| (header, None))
}

/// Busca un token con forma de timecode (`HH:MM:SS`, `HH:MM:SS:FF` o `;FF`).
///
/// Devuelve su rango de bytes y el timecode validado. Los tokens con forma de
/// TC pero con valores fuera de rango se devuelven con `None` para que la
/// cabecera siga reconociéndose y no se pierda la línea.
fn find_inline_timecode(raw: &str) -> Option<(usize, usize, Option<RawTimecode>)> {
    let bytes = raw.as_bytes();
    let mut index = 0usize;
    while index < bytes.len() {
        let starts_token = bytes[index].is_ascii_digit()
            && (index == 0 || !bytes[index - 1].is_ascii_alphanumeric());
        if !starts_token {
            index += 1;
            continue;
        }
        let start = index;
        let mut end = index;
        while end < bytes.len() && matches!(bytes[end], b'0'..=b'9' | b':' | b';') {
            end += 1;
        }
        let token = &raw[start..end];
        if token.matches(':').count() >= 2 {
            return Some((start, end, RawTimecode::parse(token)));
        }
        index = end.max(index + 1);
    }
    None
}

/// Elimina la etiqueta opcional `TC` / `T.C.` que precede al timecode.
fn strip_trailing_tc_label(text: &str) -> &str {
    fn trim(value: &str) -> &str {
        value.trim_end_matches(|ch: char| {
            ch.is_whitespace() || matches!(ch, '-' | '(' | '[' | '.' | ',')
        })
    }
    let mut head = trim(text);
    let upper = head.to_ascii_uppercase();
    for label in ["TIME CODE", "TIMECODE", "T.C.", "TC"] {
        if upper.ends_with(label) {
            head = trim(&head[..head.len() - label.len()]);
            break;
        }
    }
    head
}

fn parse_take_header_core(raw: &str) -> Option<TakeHeader> {
    let trimmed = raw.trim().trim_matches('-').trim();
    let upper = trimmed.to_ascii_uppercase();
    let rest = upper.strip_prefix("TAKE")?;
    let rest = rest.trim();
    let rest = rest.strip_prefix('#').unwrap_or(rest).trim();
    let digits: String = rest.chars().take_while(|ch| ch.is_ascii_digit()).collect();
    if digits.is_empty() {
        return None;
    }
    let after_digits = &rest[digits.len()..];
    let suffix_len = after_digits
        .chars()
        .take_while(|ch| ch.is_ascii_uppercase())
        .count();
    let revision = if suffix_len > 0 {
        let suffix = after_digits[..suffix_len].to_owned();
        if suffix.len() > 3 {
            return None;
        }
        Some(suffix)
    } else {
        None
    };
    let after = after_digits[suffix_len..].trim().trim_matches('-').trim();
    if !after.is_empty() {
        return None;
    }
    let number = digits.parse::<u32>().ok()?;
    if number == 0 {
        return None;
    }
    Some(TakeHeader { number, revision })
}

fn rewrite_take_number(raw: &str, number: u32) -> Option<String> {
    let upper = raw.to_ascii_uppercase();
    let take_pos = upper.find("TAKE")?;
    let mut index = take_pos + 4;
    let bytes = raw.as_bytes();
    while index < bytes.len() && (bytes[index] == b'#' || bytes[index].is_ascii_whitespace()) {
        index += 1;
    }
    let digits_start = index;
    while index < bytes.len() && bytes[index].is_ascii_digit() {
        index += 1;
    }
    if digits_start == index {
        return None;
    }
    let mut output = String::with_capacity(raw.len() + 4);
    output.push_str(&raw[..digits_start]);
    output.push_str(&number.to_string());
    output.push_str(&raw[index..]);
    Some(output)
}

enum CharacterParse {
    Ok(CharacterLine),
    EmptyName,
    Unclosed,
}

fn parse_character_line(raw: &str) -> Option<CharacterParse> {
    let trimmed_start = raw.trim_start();
    if !trimmed_start.starts_with('*') {
        return None;
    }
    let rest = &trimmed_start[1..];
    let Some(close) = rest.find('*') else {
        return Some(CharacterParse::Unclosed);
    };
    let name = &rest[..close];
    if name.is_empty() {
        return Some(CharacterParse::EmptyName);
    }
    if name.contains('\t') {
        return Some(CharacterParse::EmptyName);
    }
    let after = &rest[close + 1..];
    let (delimiter, text) = if after.is_empty() {
        (CharacterDelimiter::None, String::new())
    } else if let Some(text) = after.strip_prefix('\t') {
        (CharacterDelimiter::Tab, text.to_owned())
    } else {
        (CharacterDelimiter::Spaces, after.trim_start().to_owned())
    };
    Some(CharacterParse::Ok(CharacterLine {
        name: name.to_owned(),
        text,
        delimiter,
    }))
}

fn is_sequence_change(raw: &str) -> bool {
    let compact = raw.replace(' ', "").replace('—', "-");
    compact.trim_matches('-') == "[CA-SE]"
}

fn parse_roll(raw: &str) -> Option<RollMarker> {
    let compact = raw.trim().to_ascii_uppercase().replace(' ', "");
    let core = compact
        .trim_matches('-')
        .trim_start_matches('[')
        .trim_end_matches(']');
    let rest = core
        .strip_prefix("ROLLO#")
        .or_else(|| core.strip_prefix("ROLLO"))?;
    let rest = rest.trim_start_matches('#');
    let digits: String = rest.chars().take_while(|ch| ch.is_ascii_digit()).collect();
    if digits.is_empty() {
        return None;
    }
    let after = rest[digits.len()..].trim_matches('-').trim();
    if !after.is_empty() && after != "]" {
        return None;
    }
    Some(RollMarker {
        number: digits.parse::<u32>().ok()?,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    const EXAMPLE: &str = "-----------------------------------------------------------------------------------\r\nTAKE #1\r\n01:00:12\r\n*NATALIE*\tEl avión está a punto de aterrizar.\r\n*SASHA*\tLo esperaremos en el aeropuerto.\r\n*NATALIE*\t(ON) No tardará.\r\n\r\n-----------------------------------------------------------------------------------\r\nTAKE #2\r\n01:00:25\r\n*JACK*\t¿Dónde está el equipaje?\r\n";

    fn options() -> ParseOptions {
        ParseOptions::default()
    }

    #[test]
    fn parses_takes_characters_and_timecodes() {
        let script = parse_script(EXAMPLE, &options());
        assert_eq!(script.take_count(), 2);
        assert_eq!(script.takes[0].number, 1);
        assert_eq!(script.takes[0].timecode.as_ref().unwrap().seconds, 12);
        assert_eq!(script.takes[0].characters, vec!["NATALIE", "SASHA"]);
        assert_eq!(script.takes[1].number, 2);
        assert_eq!(script.takes[1].characters, vec!["JACK"]);
        assert_eq!(script.takes[1].timecode.as_ref().unwrap().seconds, 25);
        assert!(script.warnings.is_empty(), "{:?}", script.warnings);
    }

    #[test]
    fn round_trip_is_text_exact() {
        let script = parse_script(EXAMPLE, &options());
        assert_eq!(script.to_text(), EXAMPLE);
    }

    #[test]
    fn counts_one_take_per_character_even_if_repeated() {
        let script = parse_script(EXAMPLE, &options());
        let counts = script.character_take_counts();
        assert_eq!(counts.get("NATALIE"), Some(&1));
        assert_eq!(counts.get("SASHA"), Some(&1));
        assert_eq!(counts.get("JACK"), Some(&1));
    }

    #[test]
    fn accepts_lf_and_mixed_endings() {
        let text = "TAKE #1\n00:00:01\r\n*A*\tHola\n";
        let script = parse_script(text, &options());
        assert_eq!(script.to_text(), text);
        assert_eq!(script.take_count(), 1);
    }

    #[test]
    fn detects_subtitles_exactly() {
        let text = "*SUBTÍTULO*\t00:44:25:00 / 00:44:27:00 / The plane is landing. / El avión está aterrizando.\n";
        let script = parse_script(text, &options());
        let subtitles = script.subtitles();
        assert_eq!(subtitles.len(), 1);
        assert_eq!(subtitles[0].timecode_in, "00:44:25:00");
        assert_eq!(subtitles[0].timecode_out, "00:44:27:00");
        assert_eq!(subtitles[0].original, "The plane is landing.");
        assert_eq!(subtitles[0].translation, "El avión está aterrizando.");

        let lowercase = parse_script("*Subtitulo*\t00:00:01:00 / 00:00:02:00 / A / B\n", &options());
        assert!(lowercase.subtitles().is_empty());
    }

    #[test]
    fn extracts_short_timecodes() {
        let marks = short_timecodes("Hola (02) y luego (02:24).");
        assert_eq!(marks.len(), 2);
        assert_eq!(marks[0].seconds, 2);
        assert_eq!(marks[0].minutes, None);
        assert_eq!(marks[1].minutes, Some(2));
        assert_eq!(marks[1].seconds, 24);
        assert!(short_timecodes("(ON) (G) (123)").is_empty());
    }

    #[test]
    fn extracts_sync_marks_in_order() {
        let marks = sync_marks("(ON) Hola / (OFF) (G) (DESCONOCIDA)");
        assert_eq!(
            marks,
            vec![
                SyncMark::On,
                SyncMark::Slash,
                SyncMark::Off,
                SyncMark::Grito,
                SyncMark::Custom("DESCONOCIDA".to_owned()),
            ]
        );
    }

    #[test]
    fn detects_sequence_change_and_rolls() {
        let text = "--[CA-SE]--\nROLLO #3\nTAKE #1\n00:00:01\n";
        let script = parse_script(text, &options());
        assert!(matches!(
            script.document.lines[0].kind,
            ScriptLineKind::SequenceChange
        ));
        assert!(matches!(
            script.document.lines[1].kind,
            ScriptLineKind::Roll(RollMarker { number: 3 })
        ));
        assert_eq!(script.takes[0].roll, Some(3));

        let em = parse_script("--[CA-SE]—\nTAKE #1\n00:00:01\n", &options());
        assert!(matches!(
            em.document.lines[0].kind,
            ScriptLineKind::SequenceChange
        ));
    }

    #[test]
    fn warns_about_bad_timecodes_and_names() {
        let text = "TAKE #1\nno es tc\n*UN_NOMBRE_DEMASIADO_LARGO*\tHola\n";
        let script = parse_script(text, &options());
        assert!(script
            .warnings
            .iter()
            .any(|w| w.kind == WarningKind::MissingTimecode));
        assert!(script
            .warnings
            .iter()
            .any(|w| w.kind == WarningKind::CharacterNameTooLong));
    }

    #[test]
    fn warns_about_duplicate_take_numbers() {
        let text = "TAKE #1\n00:00:01\nTAKE #1\n00:00:02\n";
        let script = parse_script(text, &options());
        assert!(script
            .warnings
            .iter()
            .any(|w| w.kind == WarningKind::DuplicateTakeNumber));
    }

    #[test]
    fn renumbers_takes_in_document_order() {
        let text = "TAKE #7\n00:00:01\n*A*\tHola\nTAKE #3\n00:00:02\n*B*\tAdiós\n";
        let mut script = parse_script(text, &options());
        script.renumber_takes();
        assert_eq!(script.takes[0].number, 1);
        assert_eq!(script.takes[1].number, 2);
        assert!(script.to_text().contains("TAKE #1\n"));
        assert!(script.to_text().contains("TAKE #2\n"));
    }

    #[test]
    fn resync_updates_range_and_preserves_differences() {
        let text = "TAKE #1\n01:00:00\n*A*\tUno\nTAKE #2\n01:00:10\n*B*\tDos\nTAKE #3\n01:00:20\n*C*\tTres\n";
        let mut script = parse_script(text, &options());
        let offset = script
            .resync_takes(1, 3, "02:00:00")
            .expect("resincroniza");
        assert_eq!(offset.frames(), 90_000);
        let text = script.to_text();
        assert!(text.contains("02:00:00\n"));
        assert!(text.contains("02:00:10\n"));
        assert!(text.contains("02:00:20\n"));
        assert_eq!(script.takes[0].timecode.as_ref().unwrap().hours, 2);
    }

    #[test]
    fn applies_offset_to_selected_takes() {
        let text = "TAKE #1\n00:00:10\n*A*\tUno\nTAKE #2\n00:00:20\n*B*\tDos\nTAKE #3\n00:00:30\n*C*\tTres\n";
        let mut script = parse_script(text, &options());
        script
            .apply_offset(2, 3, TimecodeOffset::from_frames(25))
            .expect("offset");
        let text = script.to_text();
        assert!(text.contains("00:00:10\n"));
        assert!(text.contains("00:00:21\n"));
        assert!(text.contains("00:00:31\n"));
        assert_eq!(script.takes[1].timecode.as_ref().map(|tc| tc.seconds), Some(21));
    }

    #[test]
    fn apply_offset_skips_missing_timecode_with_warning() {
        let mut script = parse_script("TAKE #1\n*A*\tUno\n", &options());
        assert!(script
            .apply_offset(1, 1, TimecodeOffset::from_frames(25))
            .is_ok());
        assert!(script
            .warnings
            .iter()
            .any(|warning| warning.kind == WarningKind::TakeWithoutTimecode));
    }

    #[test]
    fn resync_negative_and_wrap() {
        let text = "TAKE #1\n02:00:00\n*A*\tUno\nTAKE #2\n02:00:10\n*B*\tDos\n";
        let mut script = parse_script(text, &options());
        script
            .resync_takes(1, 2, "01:00:00")
            .expect("resincroniza");
        assert!(script.to_text().contains("01:00:00\n"));
        assert!(script.to_text().contains("01:00:10\n"));

        let wrap_text = "TAKE #1\n00:00:00\n*A*\tUno\n";
        let mut wrap = parse_script(wrap_text, &options());
        wrap.resync_takes(1, 1, "23:59:59").expect("wrap");
        assert!(wrap.to_text().contains("23:59:59\n"));
    }

    #[test]
    fn resync_rejects_invalid_range_and_missing_tc() {
        let text = "TAKE #1\n01:00:00\n*A*\tUno\n";
        let mut script = parse_script(text, &options());
        assert!(matches!(
            script.resync_takes(2, 1, "02:00:00"),
            Err(ScriptError::Timecode(TimecodeError::InvalidRange { .. }))
        ));

        let no_tc = parse_script("TAKE #1\n*A*\tUno\n", &options());
        let mut no_tc = no_tc;
        assert!(matches!(
            no_tc.resync_takes(1, 1, "02:00:00"),
            Err(ScriptError::TakeWithoutTimecode(1))
        ));
    }

    #[test]
    fn preserves_unknown_text() {
        let text = "nota rara\nTAKE #1\n00:00:01\n*NARRADOR*\tTexto\ncosas\n";
        let script = parse_script(text, &options());
        assert_eq!(script.to_text(), text);
        assert!(matches!(
            script.document.lines[0].kind,
            ScriptLineKind::Text
        ));
        assert_eq!(script.takes[0].characters, vec!["NARRADOR"]);
    }

    #[test]
    fn full_timecode_with_frames_and_drop_frame() {
        let text = "TAKE #1\r\n01:00:12;15\r\n*A*\tHola\r\n";
        let script = parse_script(text, &options());
        let raw = script.takes[0].timecode.as_ref().unwrap();
        assert!(raw.frames_present);
        assert!(raw.drop_frame);
        assert_eq!(raw.frames, 15);
        // 25 fps no admite drop-frame: debe avisar.
        assert!(script
            .warnings
            .iter()
            .any(|w| w.kind == WarningKind::InvalidTimecode));
    }

    #[test]
    fn take_header_accepts_leading_zeros_and_inline_timecodes() {
        let text = "TAKE 001\r\n01:00:01\r\n*ANA*\tUno.\r\n\
                    Take 2 01:00:02\r\n*ANA*\tDos.\r\n\
                    TAKE #3 - 01:00:03:12\r\n*LUIS*\tTres.\r\n\
                    TAKE 4 (01:00:04)\r\n*LUIS*\tCuatro.\r\n\
                    TAKE 5 TC 01:00:05\r\n*ANA*\tCinco.\r\n";
        let script = parse_script(text, &options());
        assert_eq!(script.take_count(), 5);
        assert_eq!(
            script.takes.iter().map(Take::key).collect::<Vec<_>>(),
            vec!["1", "2", "3", "4", "5"]
        );
        assert_eq!(
            script
                .takes
                .iter()
                .map(|take| take.timecode.as_ref().map(|tc| tc.text.as_str()))
                .collect::<Vec<_>>(),
            vec![
                Some("01:00:01"),
                Some("01:00:02"),
                Some("01:00:03:12"),
                Some("01:00:04"),
                Some("01:00:05"),
            ]
        );
        assert_eq!(script.takes[1].timecode_line, Some(3));
        assert_eq!(script.takes[2].timecode_line, Some(5));
        assert_eq!(script.to_text(), text);
        assert!(script.warnings.is_empty(), "{:?}", script.warnings);
    }

    #[test]
    fn load_complete_document_without_asterisks_tabs_or_truncation() {
        let mut text = String::new();
        for number in 1..=400u32 {
            text.push_str(&format!("TAKE {number:03}\r\n"));
            text.push_str(&format!("01:{:02}:{:02}\r\n", (number / 60) % 60, number % 60));
            text.push_str("Línea de acción sin asteriscos ni tabuladores.\r\n");
            text.push_str("*JORGE*\t\tDiálogo con varios tabuladores.\r\n");
            text.push_str("*LUCÍA*\t(ON) ¿Seguimos hasta el final?\r\n");
            text.push_str("\r\n");
        }
        text.push_str("TAKE #401\r\n01:59:59\r\n*NARRADOR*\tÚltima línea del documento.\r\n");

        let script = parse_script(&text, &options());
        assert_eq!(script.take_count(), 401);
        assert_eq!(script.to_text(), text);
        assert_eq!(
            script.document.lines.len(),
            text.matches('\n').count(),
            "todas las líneas del archivo deben cargarse"
        );
        let last = script.document.lines.last().expect("última línea");
        assert!(last.raw.contains("Última línea del documento"));
        assert_eq!(script.takes[0].characters, vec!["JORGE", "LUCÍA"]);
        assert_eq!(script.takes[399].characters, vec!["JORGE", "LUCÍA"]);
    }

    #[test]
    fn header_with_invalid_inline_timecode_is_not_lost() {
        let text = "TAKE 7 99:99:99\r\n*ANA*\tHola.\r\n";
        let script = parse_script(text, &options());
        assert_eq!(script.take_count(), 1);
        assert!(matches!(
            script.document.lines[0].kind,
            ScriptLineKind::TakeHeader(_)
        ));
        assert_eq!(script.to_text(), text);
    }

    #[test]
    fn sanitizes_control_characters_and_keeps_visible_text() {
        let dirty = "TAKE #1\r\n01:00:00\r\n*A*\tHola\u{0000}\u{000B}\u{000C} mundo\r*B*\t<Hola> & adiós\r\n";
        let script = parse_script(dirty, &options());
        let clean = script.to_text();
        assert_eq!(
            clean,
            "TAKE #1\r\n01:00:00\r\n*A*\tHola mundo\n*B*\t<Hola> & adiós\r\n"
        );
        assert!(!clean.contains('\u{0000}'));
        assert!(!clean.contains('\u{000C}'));
        assert!(clean.contains("<Hola> & adiós"));
        assert_eq!(script.take_count(), 1);
        assert_eq!(script.takes[0].characters, vec!["A", "B"]);
    }

    #[test]
    fn sanitize_preserves_crlf_and_tabs() {
        let text = "TAKE #1\r\n01:00:00\r\n*ANA*\tHola\r\n";
        assert_eq!(sanitize_script_text(text), text);
        assert_eq!(sanitize_script_text("A\rB\u{feff}C"), "A\nBC");
    }

    #[test]
    fn revision_suffix_parses_and_round_trips() {
        let text = "TAKE #14\n01:12:30\n*MARTA*\tOriginal.\nTAKE #14A\n01:18:05\n*MARTA*\tCorregido.\nTAKE #14B\n01:20:00\n*MARTA*\tDefinitivo.\nTAKE #15\n01:21:00\n*JACK*\tSiguiente.\n";
        let script = parse_script(text, &options());
        assert_eq!(script.take_count(), 4);
        assert_eq!(script.takes[0].number, 14);
        assert_eq!(script.takes[1].number, 14);
        assert_eq!(script.takes[1].revision.as_deref(), Some("A"));
        assert_eq!(script.takes[2].revision.as_deref(), Some("B"));
        assert_eq!(
            script.takes.iter().map(Take::key).collect::<Vec<_>>(),
            vec!["14", "14A", "14B", "15"]
        );
        assert_eq!(script.to_text(), text);
        assert!(script.warnings.is_empty(), "{:?}", script.warnings);
        assert!(matches!(
            script.document.lines[0].kind,
            ScriptLineKind::TakeHeader(TakeHeader { number: 14, .. })
        ));
        assert_eq!(script.document.lines[0].kind, ScriptLineKind::TakeHeader(TakeHeader {
            number: 14,
            revision: None,
        }));
    }

    #[test]
    fn revision_duplicate_warns_but_base_is_distinct() {
        let text = "TAKE #14\n00:00:01\n*A*\tUno\nTAKE #14A\n00:00:02\n*A*\tDos\nTAKE #14A\n00:00:03\n*A*\tTres\n";
        let script = parse_script(text, &options());
        assert!(script
            .warnings
            .iter()
            .any(|warning| warning.kind == WarningKind::DuplicateTakeNumber));
        assert_eq!(script.takes.len(), 3);
    }

    #[test]
    fn renumber_keeps_revision_suffix_attached_to_base() {
        let text = "TAKE #7\n00:00:01\n*A*\tHola\nTAKE #7A\n00:00:02\n*A*\tRevisión\nTAKE #3\n00:00:03\n*B*\tAdiós\n";
        let mut script = parse_script(text, &options());
        script.renumber_takes();
        assert_eq!(
            script.takes.iter().map(Take::key).collect::<Vec<_>>(),
            vec!["1", "1A", "2"]
        );
        let output = script.to_text();
        assert!(output.contains("TAKE #1\n"));
        assert!(output.contains("TAKE #1A\n"));
        assert!(output.contains("TAKE #2\n"));
    }

    #[test]
    fn rejects_invalid_revision_suffixes_as_headers() {
        for text in ["TAKE #14ABCD\n", "TAKE #14A2\n"] {
            let script = parse_script(text, &options());
            assert!(script.takes.is_empty(), "{text:?} no debe ser cabecera");
        }
    }

    #[test]
    fn creates_revision_with_next_suffix_and_duplicated_text() {
        let text = "TAKE #14\n01:12:30\n*MARTA*\tOriginal.\nTAKE #15\n01:13:00\n*JACK*\tSiguiente.\n";
        let mut script = parse_script(text, &options());
        let key = script.create_revision("14", true).expect("revision");
        assert_eq!(key, "14A");
        assert_eq!(script.take_count(), 3);
        assert_eq!(script.takes[1].key(), "14A");
        assert!(script.takes[1].timecode.is_none());
        assert_eq!(script.takes[1].characters, vec!["MARTA"]);
        let output = script.to_text();
        assert!(output.contains("TAKE #14A"));
        assert!(output.contains("*MARTA*\tOriginal."));
        assert!(output.contains("TAKE #15"));
    }

    #[test]
    fn creates_blank_revision_after_existing_suffixes() {
        let text = "TAKE #14\n00:00:01\n*A*\tUno\nTAKE #14A\n00:00:02\n*A*\tDos\n";
        let mut script = parse_script(text, &options());
        let key = script.create_revision("14A", false).expect("revision");
        assert_eq!(key, "14B");
        assert_eq!(script.take_count(), 3);
        assert!(script.takes[2].timecode.is_none());
        assert!(script.takes[2].characters.is_empty());
    }

    #[test]
    fn removes_revision_but_not_base() {
        let text = "TAKE #14\n00:00:01\n*A*\tUno\nTAKE #14A\n00:00:02\n*A*\tDos\n";
        let mut script = parse_script(text, &options());
        script.remove_revision("14A").expect("remove");
        assert_eq!(script.take_count(), 1);
        assert_eq!(script.takes[0].key(), "14");
        assert!(matches!(
            script.remove_revision("14"),
            Err(ScriptError::NotRevision(_))
        ));
    }

    #[test]
    fn lists_revision_pairs() {
        let text = "TAKE #14\n00:00:01\n*A*\tUno\nTAKE #14A\n00:00:02\n*A*\tDos\nTAKE #15\n00:00:03\n*B*\tTres\n";
        let script = parse_script(text, &options());
        let pairs = script.revision_pairs();
        assert_eq!(pairs.len(), 1);
        assert_eq!(pairs[0].0, "14");
        assert_eq!(pairs[0].1, vec!["14A".to_owned()]);
    }

    #[test]
    fn project_drop_frame_applies_to_tc_without_semicolon() {
        let mut opts = options();
        opts.fps = Fps::FPS_29_97;
        opts.drop_frame = true;
        // 00:01:00 sin frames se interpreta como 00:01:00;02, no como un
        // frame inexistente de drop-frame.
        let script = parse_script("TAKE #1\n00:01:00\n*A*\tHola\n", &opts);
        assert!(!script
            .warnings
            .iter()
            .any(|w| w.kind == WarningKind::InvalidTimecode));

        let mut script = parse_script(
            "TAKE #1\n00:01:00\n*A*\tHola\nTAKE #2\n00:01:10\n*B*\tDos\n",
            &opts,
        );
        script
            .resync_takes(1, 2, "00:10:00")
            .expect("resincroniza en drop-frame");
        assert!(script.to_text().contains("00:10:00\n"));
        assert!(script.to_text().contains("00:10:09;28\n"));
    }
}
