//! Motor de *timecode* de PAUTA.
//!
//! Soporta los framerates del flujo de doblaje (`23.976`, `24`, `25`, `29.97`,
//! `30`, y también `50`, `59.94` y `60`) con aritmética exacta sobre frames.
//!
//! Decisiones de diseño:
//!
//! - El framerate se guarda como fracción exacta (`24000/1001`, `30000/1001`),
//!   nunca como `f32`/`f64`, para que no haya deriva.
//! - Un [`Timecode`] almacena el número total de frames y el framerate. Los
//!   componentes `HH:MM:SS:FF` se calculan al formatear.
//! - El drop-frame se implementa con la regla estándar: se saltan los frames
//!   `00` y `01` (o `00`..`03` en 59.94) al inicio de cada minuto, excepto en
//!   los minutos múltiplos de 10.
//! - El offset y la resincronización se aplican en frames. El resultado puede
//!   envolverse en 24 h (`wrapped`) o validarse (`checked`).

use std::fmt;
use std::str::FromStr;

use thiserror::Error;

/// Error al interpretar un framerate.
#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum FpsParseError {
    /// Cadena vacía o no reconocida.
    #[error("framerates admitidos: 23.976, 24, 25, 29.97, 30, 50, 59.94, 60 o una fracción num/den")]
    Unknown,
    /// Denominador cero.
    #[error("el denominador del framerate no puede ser cero")]
    ZeroDenominator,
    /// Framerate fuera del rango razonable.
    #[error("framerates admitidos entre 1 y 240 fps")]
    OutOfRange,
}

/// Framerates soportados por PAUTA.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub struct Fps {
    num: u32,
    den: u32,
}

impl Fps {
    /// 23.976 fps (24000/1001).
    pub const FPS_23_976: Fps = Fps {
        num: 24_000,
        den: 1_001,
    };
    /// 24 fps exactos.
    pub const FPS_24: Fps = Fps { num: 24, den: 1 };
    /// 25 fps exactos (PAL).
    pub const FPS_25: Fps = Fps { num: 25, den: 1 };
    /// 29.97 fps (30000/1001).
    pub const FPS_29_97: Fps = Fps {
        num: 30_000,
        den: 1_001,
    };
    /// 30 fps exactos.
    pub const FPS_30: Fps = Fps { num: 30, den: 1 };
    /// 50 fps exactos.
    pub const FPS_50: Fps = Fps { num: 50, den: 1 };
    /// 59.94 fps (60000/1001).
    pub const FPS_59_94: Fps = Fps {
        num: 60_000,
        den: 1_001,
    };
    /// 60 fps exactos.
    pub const FPS_60: Fps = Fps { num: 60, den: 1 };

    /// Construye un framerate a partir de una fracción.
    pub fn new(num: u32, den: u32) -> Result<Self, FpsParseError> {
        if den == 0 {
            return Err(FpsParseError::ZeroDenominator);
        }
        let value = num as f64 / den as f64;
        if !(1.0..=240.0).contains(&value) {
            return Err(FpsParseError::OutOfRange);
        }
        Ok(Self { num, den })
    }

    /// Numerador de la fracción exacta.
    pub fn numerator(self) -> u32 {
        self.num
    }

    /// Denominador de la fracción exacta.
    pub fn denominator(self) -> u32 {
        self.den
    }

    /// Frames nominales por segundo (24 para 23.976; 30 para 29.97).
    pub fn nominal(self) -> u32 {
        self.num.div_ceil(self.den)
    }

    /// Valor decimal aproximado, solo para presentación.
    pub fn as_f64(self) -> f64 {
        self.num as f64 / self.den as f64
    }

    /// Indica si el framerate admite drop-frame.
    pub fn supports_drop_frame(self) -> bool {
        matches!(
            (self.num, self.den),
            (30_000, 1_001) | (60_000, 1_001)
        )
    }

    /// Frames que se saltan al inicio de cada minuto con drop-frame.
    pub fn drop_frames_per_minute(self) -> u32 {
        if self.supports_drop_frame() {
            self.nominal() / 15
        } else {
            0
        }
    }

    /// Frames nominales en un día completo (sin descontar drop-frame).
    pub fn nominal_frames_per_day(self) -> i64 {
        i64::from(self.nominal()) * 86_400
    }

    /// Frames reales en un día completo, descontando el drop-frame.
    pub fn frames_per_day(self, drop_frame: bool) -> i64 {
        if drop_frame && self.supports_drop_frame() {
            let drop = i64::from(self.drop_frames_per_minute());
            // 1440 minutos/día; se conservan los 6 minutos múltiplos de 10 de
            // cada hora, es decir 144 minutos al día.
            self.nominal_frames_per_day() - drop * (1_440 - 144)
        } else {
            self.nominal_frames_per_day()
        }
    }

    /// Formatea el framerate de forma canónica.
    pub fn canonical_name(self) -> String {
        match (self.num, self.den) {
            (24_000, 1_001) => "23.976".to_owned(),
            (30_000, 1_001) => "29.97".to_owned(),
            (60_000, 1_001) => "59.94".to_owned(),
            (n, 1) => n.to_string(),
            (n, d) => format!("{n}/{d}"),
        }
    }
}

impl fmt::Display for Fps {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.canonical_name())
    }
}

impl FromStr for Fps {
    type Err = FpsParseError;

    fn from_str(raw: &str) -> Result<Self, Self::Err> {
        let value = raw.trim();
        let lower = value.to_ascii_lowercase();
        let fps = match lower.as_str() {
            "23.976" | "23.98" | "23.976p" | "23.98p" => Self::FPS_23_976,
            "24" | "24p" => Self::FPS_24,
            "25" | "25p" | "pal" => Self::FPS_25,
            "29.97" | "29.97p" | "ntsc" => Self::FPS_29_97,
            "30" | "30p" => Self::FPS_30,
            "50" | "50p" => Self::FPS_50,
            "59.94" | "59.94p" => Self::FPS_59_94,
            "60" | "60p" => Self::FPS_60,
            _ => {
                if let Some((num, den)) = lower.split_once('/') {
                    let num = num
                        .trim()
                        .parse::<u32>()
                        .map_err(|_| FpsParseError::Unknown)?;
                    let den = den
                        .trim()
                        .parse::<u32>()
                        .map_err(|_| FpsParseError::Unknown)?;
                    return Self::new(num, den);
                }
                return Err(FpsParseError::Unknown);
            }
        };
        Ok(fps)
    }
}

/// Error de aritmética o formato de timecode.
#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum TimecodeError {
    /// El framerate no admite drop-frame.
    #[error("el framerate {0} no admite drop-frame")]
    DropFrameUnsupported(String),
    /// Horas fuera de 0..=23.
    #[error("horas fuera de rango: {0}")]
    InvalidHours(u32),
    /// Minutos fuera de 0..=59.
    #[error("minutos fuera de rango: {0}")]
    InvalidMinutes(u32),
    /// Segundos fuera de 0..=59.
    #[error("segundos fuera de rango: {0}")]
    InvalidSeconds(u32),
    /// Frame fuera del rango nominal.
    #[error("frame {frame} fuera de rango para {fps} fps (máximo {max})")]
    InvalidFrame {
        /// Frame recibido.
        frame: u32,
        /// Framerate.
        fps: String,
        /// Frame máximo válido.
        max: u32,
    },
    /// Se ha intentado usar un frame que el drop-frame se salta.
    #[error("el frame {0} no existe en drop-frame")]
    DroppedFrame(String),
    /// Formato textual no reconocido.
    #[error("timecode inválido: {0}")]
    InvalidFormat(String),
    /// El resultado sería anterior a cero.
    #[error("el offset produciría un timecode negativo ({0} frames)")]
    NegativeResult(i64),
    /// El resultado supera las 24 h.
    #[error("el timecode supera las 24 horas")]
    Overflow,
    /// Se mezclan framerates incompatibles.
    #[error("no se pueden operar timecodes de framerates distintos")]
    FpsMismatch,
    /// Se mezclan modos drop-frame y no-drop-frame.
    #[error("no se pueden operar timecodes con distinto modo drop-frame")]
    DropFrameMismatch,
    /// Rango de takes inválido.
    #[error("rango de takes inválido: {first}..={last} (total {total})")]
    InvalidRange {
        /// Primer take (1-based).
        first: usize,
        /// Último take (1-based).
        last: usize,
        /// Total de takes disponibles.
        total: usize,
    },
}

/// Componentes visibles de un timecode.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct TimecodeComponents {
    /// Horas (0..=23).
    pub hours: u32,
    /// Minutos (0..=59).
    pub minutes: u32,
    /// Segundos (0..=59).
    pub seconds: u32,
    /// Frames (0..nominal-1).
    pub frames: u32,
    /// Si el timecode es drop-frame.
    pub drop_frame: bool,
}

/// Código de tiempo inmutable, almacenado como número total de frames.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub struct Timecode {
    total_frames: i64,
    fps: Fps,
    drop_frame: bool,
}

impl Timecode {
    /// Crea `00:00:00:00`.
    pub fn zero(fps: Fps, drop_frame: bool) -> Self {
        Self {
            total_frames: 0,
            fps,
            drop_frame,
        }
    }

    /// Crea un timecode desde componentes. Valida rangos y drop-frame.
    pub fn from_hmsf(
        hours: u32,
        minutes: u32,
        seconds: u32,
        frames: u32,
        fps: Fps,
        drop_frame: bool,
    ) -> Result<Self, TimecodeError> {
        if hours > 23 {
            return Err(TimecodeError::InvalidHours(hours));
        }
        if minutes > 59 {
            return Err(TimecodeError::InvalidMinutes(minutes));
        }
        if seconds > 59 {
            return Err(TimecodeError::InvalidSeconds(seconds));
        }
        let nominal = fps.nominal();
        if frames >= nominal {
            return Err(TimecodeError::InvalidFrame {
                frame: frames,
                fps: fps.canonical_name(),
                max: nominal - 1,
            });
        }
        if drop_frame {
            if !fps.supports_drop_frame() {
                return Err(TimecodeError::DropFrameUnsupported(fps.canonical_name()));
            }
            let drop = fps.drop_frames_per_minute();
            if seconds == 0 && minutes % 10 != 0 && frames < drop {
                return Err(TimecodeError::DroppedFrame(format!(
                    "{hours:02}:{minutes:02}:{seconds:02};{frames:02}"
                )));
            }
        }

        let nominal_i = i64::from(nominal);
        let total_minutes = i64::from(hours) * 60 + i64::from(minutes);
        let raw_frames = (total_minutes * 60 + i64::from(seconds)) * nominal_i + i64::from(frames);
        let dropped = if drop_frame {
            let drop = i64::from(fps.drop_frames_per_minute());
            drop * (total_minutes - total_minutes / 10)
        } else {
            0
        };
        Ok(Self {
            total_frames: raw_frames - dropped,
            fps,
            drop_frame,
        })
    }

    /// Crea un timecode desde un número total de frames dentro de un día.
    pub fn from_total_frames(
        total_frames: i64,
        fps: Fps,
        drop_frame: bool,
    ) -> Result<Self, TimecodeError> {
        if total_frames < 0 {
            return Err(TimecodeError::NegativeResult(total_frames));
        }
        let per_day = fps.frames_per_day(drop_frame);
        if total_frames >= per_day {
            return Err(TimecodeError::Overflow);
        }
        Ok(Self {
            total_frames,
            fps,
            drop_frame,
        })
    }

    /// Número total de frames desde `00:00:00:00`.
    pub fn total_frames(self) -> i64 {
        self.total_frames
    }

    /// Framerate del timecode.
    pub fn fps(self) -> Fps {
        self.fps
    }

    /// Indica si el timecode es drop-frame.
    pub fn is_drop_frame(self) -> bool {
        self.drop_frame
    }

    /// Componentes `HH:MM:SS:FF`.
    pub fn components(self) -> TimecodeComponents {
        let nominal = i64::from(self.fps.nominal());
        let mut non_drop = self.total_frames;
        if self.drop_frame {
            let drop = i64::from(self.fps.drop_frames_per_minute());
            let frames_per_minute = nominal * 60 - drop;
            let frames_per_10_minutes = nominal * 600 - drop * 9;
            let ten_minute_blocks = self.total_frames / frames_per_10_minutes;
            let rest = self.total_frames % frames_per_10_minutes;
            non_drop = if rest > drop {
                self.total_frames
                    + drop * 9 * ten_minute_blocks
                    + drop * ((rest - drop) / frames_per_minute)
            } else {
                self.total_frames + drop * 9 * ten_minute_blocks
            };
        }
        let total_seconds = non_drop / nominal;
        let frames = (non_drop % nominal) as u32;
        TimecodeComponents {
            hours: (total_seconds / 3_600) as u32,
            minutes: ((total_seconds % 3_600) / 60) as u32,
            seconds: (total_seconds % 60) as u32,
            frames,
            drop_frame: self.drop_frame,
        }
    }

    /// Formatea como `HH:MM:SS:FF` (o `HH:MM:SS;FF` en drop-frame).
    pub fn format(self) -> String {
        let c = self.components();
        let separator = if self.drop_frame { ';' } else { ':' };
        format!(
            "{:02}:{:02}:{:02}{separator}{:02}",
            c.hours, c.minutes, c.seconds, c.frames
        )
    }

    /// Formatea solo hasta segundos, como las cabeceras legacy de MR2.
    pub fn format_seconds(self) -> String {
        let c = self.components();
        format!("{:02}:{:02}:{:02}", c.hours, c.minutes, c.seconds)
    }

    /// Formatea incluyendo frames solo si se pide.
    pub fn format_with_frames(self, include_frames: bool) -> String {
        if include_frames {
            self.format()
        } else {
            self.format_seconds()
        }
    }

    /// Duración aproximada en segundos reales (para informes).
    pub fn real_seconds(self) -> f64 {
        self.total_frames as f64 * f64::from(self.fps.denominator())
            / f64::from(self.fps.numerator())
    }

    /// Suma frames con validación de 24 h.
    pub fn checked_add_frames(self, frames: i64) -> Result<Self, TimecodeError> {
        let result = self
            .total_frames
            .checked_add(frames)
            .ok_or(TimecodeError::Overflow)?;
        Self::from_total_frames(result, self.fps, self.drop_frame)
    }

    /// Resta frames con validación de 24 h.
    pub fn checked_sub_frames(self, frames: i64) -> Result<Self, TimecodeError> {
        self.checked_add_frames(-frames)
    }

    /// Desplaza frames envolviendo en 24 h.
    pub fn wrapped_shift(self, frames: i64) -> Self {
        let per_day = self.fps.frames_per_day(self.drop_frame);
        let shift = frames.rem_euclid(per_day);
        let shifted = (self.total_frames + shift) % per_day;
        Self {
            total_frames: shifted,
            fps: self.fps,
            drop_frame: self.drop_frame,
        }
    }

    /// Suma segundos con validación.
    pub fn checked_add_seconds(self, seconds: i64) -> Result<Self, TimecodeError> {
        let frames = seconds
            .checked_mul(i64::from(self.fps.nominal()))
            .ok_or(TimecodeError::Overflow)?;
        self.checked_add_frames(frames)
    }

    /// Desplaza segundos envolviendo en 24 h.
    pub fn wrapped_add_seconds(self, seconds: i64) -> Self {
        let seconds = seconds.rem_euclid(86_400);
        self.wrapped_shift(seconds * i64::from(self.fps.nominal()))
    }

    /// Diferencia en frames entre `self` y `other`.
    pub fn difference(self, other: Timecode) -> Result<i64, TimecodeError> {
        self.ensure_compatible(other)?;
        Ok(self.total_frames - other.total_frames)
    }

    fn ensure_compatible(self, other: Timecode) -> Result<(), TimecodeError> {
        if self.fps != other.fps {
            return Err(TimecodeError::FpsMismatch);
        }
        if self.drop_frame != other.drop_frame {
            return Err(TimecodeError::DropFrameMismatch);
        }
        Ok(())
    }

    /// Interpreta `HH:MM:SS`, `HH:MM:SS:FF` o `HH:MM:SS;FF`.
    ///
    /// El punto y coma implica drop-frame; los dos puntos, no-drop-frame. Si
    /// se pasa `force_drop_frame`, se aplica a las formas sin frames.
    pub fn parse(raw: &str, fps: Fps) -> Result<Self, TimecodeError> {
        Self::parse_with_mode(raw, fps, None)
    }

    /// Como [`Timecode::parse`], permitiendo forzar el modo drop-frame.
    pub fn parse_with_mode(
        raw: &str,
        fps: Fps,
        force_drop_frame: Option<bool>,
    ) -> Result<Self, TimecodeError> {
        let text = raw.trim();
        if text.is_empty() {
            return Err(TimecodeError::InvalidFormat(raw.to_owned()));
        }
        let semicolon = text.contains(';');
        let drop_frame = force_drop_frame.unwrap_or(semicolon) || semicolon;
        if drop_frame && !fps.supports_drop_frame() {
            return Err(TimecodeError::DropFrameUnsupported(fps.canonical_name()));
        }
        let normalized = text.replace(';', ":");
        let parts: Vec<&str> = normalized.split(':').collect();
        if parts.len() != 3 && parts.len() != 4 {
            return Err(TimecodeError::InvalidFormat(raw.to_owned()));
        }
        let parse_part = |part: &str| -> Result<u32, TimecodeError> {
            if part.is_empty() || !part.chars().all(|c| c.is_ascii_digit()) {
                return Err(TimecodeError::InvalidFormat(raw.to_owned()));
            }
            part.parse::<u32>()
                .map_err(|_| TimecodeError::InvalidFormat(raw.to_owned()))
        };
        let hours = parse_part(parts[0])?;
        let minutes = parse_part(parts[1])?;
        let seconds = parse_part(parts[2])?;
        let frames = if parts.len() == 4 {
            parse_part(parts[3])?
        } else {
            0
        };
        Self::from_hmsf(hours, minutes, seconds, frames, fps, drop_frame)
    }
}

impl fmt::Display for Timecode {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.format())
    }
}

/// Offset expresado en frames.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct TimecodeOffset {
    frames: i64,
}

impl TimecodeOffset {
    /// Construye un offset a partir de frames.
    pub fn from_frames(frames: i64) -> Self {
        Self { frames }
    }

    /// Calcula el offset que lleva de `current` a `new`.
    pub fn between(current: Timecode, new: Timecode) -> Result<Self, TimecodeError> {
        Ok(Self {
            frames: new.difference(current)?,
        })
    }

    /// Frames del offset.
    pub fn frames(self) -> i64 {
        self.frames
    }

    /// Aplica el offset envolviendo en 24 h.
    pub fn apply(self, timecode: Timecode) -> Timecode {
        timecode.wrapped_shift(self.frames)
    }

    /// Aplica el offset exigiendo que el resultado esté dentro del día.
    pub fn apply_checked(self, timecode: Timecode) -> Result<Timecode, TimecodeError> {
        timecode.checked_add_frames(self.frames)
    }

    /// Offset en segundos nominales.
    pub fn seconds(self, fps: Fps) -> f64 {
        self.frames as f64 / f64::from(fps.nominal())
    }
}

/// Resincroniza un rango de takes (1-based) a partir de un nuevo TC para el
/// primero. Conserva las diferencias relativas y envuelve en 24 h.
pub fn resync_range(
    timecodes: &mut [Timecode],
    first: usize,
    last: usize,
    new_first: Timecode,
) -> Result<TimecodeOffset, TimecodeError> {
    let total = timecodes.len();
    if first == 0 || last == 0 || first > last || last > total {
        return Err(TimecodeError::InvalidRange { first, last, total });
    }
    let reference = timecodes[first - 1];
    if reference.fps() != new_first.fps() {
        return Err(TimecodeError::FpsMismatch);
    }
    if reference.is_drop_frame() != new_first.is_drop_frame() {
        return Err(TimecodeError::DropFrameMismatch);
    }
    let offset = TimecodeOffset::between(reference, new_first)?;
    for timecode in &mut timecodes[first - 1..last] {
        if timecode.fps() != new_first.fps() {
            return Err(TimecodeError::FpsMismatch);
        }
        if timecode.is_drop_frame() != new_first.is_drop_frame() {
            return Err(TimecodeError::DropFrameMismatch);
        }
        *timecode = offset.apply(*timecode);
    }
    Ok(offset)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tc(h: u32, m: u32, s: u32, f: u32, fps: Fps) -> Timecode {
        Timecode::from_hmsf(h, m, s, f, fps, false).expect("timecode válido")
    }

    #[test]
    fn fps_parsing_and_canonical_names() {
        assert_eq!("23.976".parse::<Fps>(), Ok(Fps::FPS_23_976));
        assert_eq!("29.97".parse::<Fps>(), Ok(Fps::FPS_29_97));
        assert_eq!("25".parse::<Fps>(), Ok(Fps::FPS_25));
        assert_eq!("24000/1001".parse::<Fps>(), Ok(Fps::FPS_23_976));
        assert_eq!(Fps::FPS_29_97.canonical_name(), "29.97");
        assert_eq!(Fps::FPS_29_97.nominal(), 30);
        assert_eq!(Fps::FPS_23_976.nominal(), 24);
        assert!(Fps::FPS_29_97.supports_drop_frame());
        assert!(!Fps::FPS_25.supports_drop_frame());
        assert!("abc".parse::<Fps>().is_err());
    }

    #[test]
    fn parse_and_format_all_supported_rates() {
        for fps in [
            Fps::FPS_23_976,
            Fps::FPS_24,
            Fps::FPS_25,
            Fps::FPS_29_97,
            Fps::FPS_30,
            Fps::FPS_50,
            Fps::FPS_59_94,
            Fps::FPS_60,
        ] {
            let value = Timecode::from_hmsf(1, 2, 3, 4, fps, false).expect("válido");
            assert_eq!(value.format(), "01:02:03:04");
            assert_eq!(Timecode::parse("01:02:03:04", fps), Ok(value));
            assert_eq!(Timecode::parse("01:02:03", fps), Ok(tc(1, 2, 3, 0, fps)));
        }
    }

    #[test]
    fn rejects_out_of_range_components() {
        assert!(matches!(
            Timecode::from_hmsf(24, 0, 0, 0, Fps::FPS_25, false),
            Err(TimecodeError::InvalidHours(24))
        ));
        assert!(matches!(
            Timecode::from_hmsf(0, 60, 0, 0, Fps::FPS_25, false),
            Err(TimecodeError::InvalidMinutes(60))
        ));
        assert!(matches!(
            Timecode::from_hmsf(0, 0, 0, 25, Fps::FPS_25, false),
            Err(TimecodeError::InvalidFrame { .. })
        ));
        assert!(Timecode::parse("1:2", Fps::FPS_25).is_err());
        assert!(Timecode::parse("aa:bb:cc", Fps::FPS_25).is_err());
    }

    #[test]
    fn drop_frame_297_known_values() {
        let fps = Fps::FPS_29_97;
        let value = Timecode::parse("00:01:00;02", fps).expect("frame DF válido");
        assert_eq!(value.total_frames(), 1_800);
        assert_eq!(value.format(), "00:01:00;02");
        assert!(value.is_drop_frame());

        // 00:01:00;00 y ;01 no existen en drop-frame.
        assert!(matches!(
            Timecode::parse("00:01:00;00", fps),
            Err(TimecodeError::DroppedFrame(_))
        ));
        assert!(matches!(
            Timecode::parse("00:01:00;01", fps),
            Err(TimecodeError::DroppedFrame(_))
        ));

        // En el minuto 10 no se saltan frames.
        let ten = Timecode::parse("00:10:00;00", fps).expect("minuto 10");
        assert_eq!(ten.total_frames(), 17_982);
        assert_eq!(ten.format(), "00:10:00;00");
    }

    #[test]
    fn drop_frame_one_hour_is_exact() {
        let fps = Fps::FPS_29_97;
        let one_hour = Timecode::parse("01:00:00;00", fps).expect("una hora");
        assert_eq!(one_hour.total_frames(), 107_892);
        assert_eq!(one_hour.format(), "01:00:00;00");
    }

    #[test]
    fn drop_frame_5994_known_values() {
        let fps = Fps::FPS_59_94;
        let ten = Timecode::parse("00:10:00;00", fps).expect("minuto 10");
        assert_eq!(ten.total_frames(), 35_964);
        assert_eq!(ten.format(), "00:10:00;00");
        let one_minute = Timecode::parse("00:01:00;04", fps).expect("frame 4");
        assert_eq!(one_minute.total_frames(), 3_600);
        assert_eq!(one_minute.format(), "00:01:00;04");
    }

    #[test]
    fn drop_frame_not_supported_at_25() {
        assert!(matches!(
            Timecode::parse("00:00:00;00", Fps::FPS_25),
            Err(TimecodeError::DropFrameUnsupported(_))
        ));
    }

    #[test]
    fn round_trips_through_total_frames() {
        let fps = Fps::FPS_29_97;
        for total in [0_i64, 1, 1_798, 1_799, 1_800, 1_801, 17_982, 107_892, 2_589_407] {
            let value = Timecode::from_total_frames(total, fps, true).expect("dentro del día");
            assert_eq!(value.total_frames(), total, "total {total}");
        }
    }

    #[test]
    fn arithmetic_and_24h_wrap() {
        let fps = Fps::FPS_25;
        let value = tc(23, 59, 59, 24, fps);
        assert_eq!(value.checked_add_frames(1), Err(TimecodeError::Overflow));
        let wrapped = value.wrapped_shift(1);
        assert_eq!(wrapped.format(), "00:00:00:00");

        let negative = tc(0, 0, 0, 0, fps).wrapped_shift(-1);
        assert_eq!(negative.format(), "23:59:59:24");

        let plus = tc(1, 0, 0, 0, fps).checked_add_seconds(5).expect("suma");
        assert_eq!(plus.format(), "01:00:05:00");
        assert_eq!(
            tc(1, 0, 0, 0, fps).checked_sub_frames(1).expect("resta").format(),
            "00:59:59:24"
        );
    }

    #[test]
    fn offset_between_and_apply() {
        let fps = Fps::FPS_25;
        let old = tc(1, 0, 0, 0, fps);
        let new = tc(2, 0, 0, 0, fps);
        let offset = TimecodeOffset::between(old, new).expect("offset");
        assert_eq!(offset.frames(), 90_000);
        assert_eq!(offset.apply(tc(3, 0, 0, 0, fps)).format(), "04:00:00:00");
        assert_eq!(offset.seconds(fps), 3_600.0);
        assert!(matches!(
            TimecodeOffset::from_frames(-1).apply_checked(tc(0, 0, 0, 0, fps)),
            Err(TimecodeError::NegativeResult(_))
        ));
    }

    #[test]
    fn resync_range_preserves_relative_differences() {
        let fps = Fps::FPS_25;
        let mut values = vec![
            tc(1, 0, 0, 0, fps),
            tc(1, 0, 10, 0, fps),
            tc(1, 0, 20, 0, fps),
            tc(1, 0, 30, 0, fps),
        ];
        let offset = resync_range(&mut values, 2, 3, tc(2, 0, 0, 0, fps)).expect("resync");
        assert_eq!(offset.frames(), 89_750);
        assert_eq!(values[0].format(), "01:00:00:00");
        assert_eq!(values[1].format(), "02:00:00:00");
        assert_eq!(values[2].format(), "02:00:10:00");
        assert_eq!(values[3].format(), "01:00:30:00");
    }

    #[test]
    fn resync_negative_offset_and_range_validation() {
        let fps = Fps::FPS_25;
        let mut values = vec![tc(2, 0, 0, 0, fps), tc(2, 0, 10, 0, fps)];
        let offset = resync_range(&mut values, 1, 2, tc(1, 0, 0, 0, fps)).expect("resync");
        assert_eq!(offset.frames(), -90_000);
        assert_eq!(values[1].format(), "01:00:10:00");

        assert!(matches!(
            resync_range(&mut values, 0, 1, tc(1, 0, 0, 0, fps)),
            Err(TimecodeError::InvalidRange { .. })
        ));
        assert!(matches!(
            resync_range(&mut values, 2, 1, tc(1, 0, 0, 0, fps)),
            Err(TimecodeError::InvalidRange { .. })
        ));
        assert!(matches!(
            resync_range(&mut values, 1, 3, tc(1, 0, 0, 0, fps)),
            Err(TimecodeError::InvalidRange { .. })
        ));
    }

    #[test]
    fn resync_rejects_fps_mismatch() {
        let mut values = vec![tc(1, 0, 0, 0, Fps::FPS_25)];
        let new = tc(1, 0, 0, 0, Fps::FPS_24);
        assert_eq!(
            resync_range(&mut values, 1, 1, new),
            Err(TimecodeError::FpsMismatch)
        );
    }

    #[test]
    fn no_drift_after_one_hour_at_23976() {
        let fps = Fps::FPS_23_976;
        let start = Timecode::parse("00:00:00:00", fps).expect("inicio");
        let end = Timecode::parse("01:00:00:00", fps).expect("fin");
        assert_eq!(end.total_frames() - start.total_frames(), 24 * 3_600);
        assert_eq!(end.real_seconds(), 3_603.6);
    }
}
