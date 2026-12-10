//! Lectura del `Start TC` embebido en el contenedor del vídeo.
//!
//! Se usa `ffprobe` cuando está disponible (cubre MOV/MP4/MXF y la etiqueta
//! `timecode` de la mayoría de contenedores). Si no existe o no devuelve TC,
//! se lee la pista QuickTime `tmcd` directamente del MP4/MOV, sin depender de
//! herramientas externas.
//!
//! El resultado no se interpreta con el framerate del proyecto: se devuelve el
//! número de fotograma (cuando se conoce) y el TC textual para que la UI
//! calcule el offset con la misma aritmética de timecode que usa el resto de la
//! aplicación.

use std::collections::BTreeMap;
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::Path;
use std::process::Command;

use pauta_core::{Fps, Timecode};
use serde::{Deserialize, Serialize};

/// Pista de timecode inicial detectada.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StartTimecodeDto {
    /// TC textual normalizado (`HH:MM:SS:FF`), si el contenedor lo expone.
    pub timecode: Option<String>,
    /// Número de fotograma inicial, si la pista `tmcd` permite leerlo.
    pub frames: Option<i64>,
    /// La pista está marcada como drop-frame.
    pub drop_frame: bool,
    /// Framerate nominal de la pista de timecode (24, 25, 30…).
    pub frame_rate: Option<f64>,
    /// Origen: `ffprobe`, `mp4-tmcd` o `none`.
    pub source: &'static str,
}

impl StartTimecodeDto {
    fn none() -> Self {
        Self {
            timecode: None,
            frames: None,
            drop_frame: false,
            frame_rate: None,
            source: "none",
        }
    }
}

/// Metadatos técnicos detectados en el contenedor del vídeo.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaMetadataDto {
    /// FPS real detectado (p. ej. `24000/1001` = `23.976…`).
    pub fps: Option<f64>,
    /// Origen del FPS: `ffprobe`, `mp4-stts` o `none`.
    pub fps_source: &'static str,
    /// Start TC embebido, si existe.
    pub start_timecode: StartTimecodeDto,
}

impl MediaMetadataDto {
    fn none() -> Self {
        Self {
            fps: None,
            fps_source: "none",
            start_timecode: StartTimecodeDto::none(),
        }
    }
}

#[derive(Debug)]
struct Probe {
    fps: Option<f64>,
    start: Option<StartTimecodeDto>,
}

/// Detecta FPS y Start TC combinando `ffprobe` con el lector nativo MP4/MOV.
pub fn detect_metadata(path: &Path) -> MediaMetadataDto {
    let ffprobe = probe_ffprobe(path);
    let native = probe_mp4(path);

    let ffprobe_fps = ffprobe.as_ref().and_then(|probe| probe.fps);
    let native_fps = native.as_ref().and_then(|probe| probe.fps);
    let fps = ffprobe_fps.or(native_fps);
    let fps_source = if ffprobe_fps.is_some() {
        "ffprobe"
    } else if native_fps.is_some() {
        "mp4-stts"
    } else {
        "none"
    };

    let start = ffprobe
        .and_then(|probe| probe.start)
        .or_else(|| native.and_then(|probe| probe.start))
        .unwrap_or_else(StartTimecodeDto::none);

    if fps.is_none() && start.source == "none" {
        return MediaMetadataDto::none();
    }
    MediaMetadataDto {
        fps,
        fps_source,
        start_timecode: start,
    }
}

// ---------------------------------------------------------------------------
// ffprobe
// ---------------------------------------------------------------------------

#[derive(Debug, Deserialize)]
struct FfprobeOutput {
    #[serde(default)]
    format: Option<FfprobeContainer>,
    #[serde(default)]
    streams: Vec<FfprobeStream>,
}

#[derive(Debug, Deserialize)]
struct FfprobeContainer {
    #[serde(default)]
    tags: Option<BTreeMap<String, String>>,
}

#[derive(Debug, Deserialize)]
struct FfprobeStream {
    #[serde(default)]
    codec_type: Option<String>,
    #[serde(default)]
    avg_frame_rate: Option<String>,
    #[serde(default)]
    r_frame_rate: Option<String>,
    #[serde(default)]
    tags: Option<BTreeMap<String, String>>,
}

fn probe_ffprobe(path: &Path) -> Option<Probe> {
    let output = Command::new("ffprobe")
        .args([
            "-v",
            "error",
            "-show_entries",
            "format_tags=timecode:stream=codec_type,avg_frame_rate,r_frame_rate:stream_tags=timecode",
            "-of",
            "json",
        ])
        .arg(path)
        .output()
        .ok()?;
    if !output.status.success() {
        return None;
    }
    let parsed: FfprobeOutput = serde_json::from_slice(&output.stdout).ok()?;

    let fps = parsed
        .streams
        .iter()
        .filter(|stream| {
            stream
                .codec_type
                .as_deref()
                .is_some_and(|kind| kind.eq_ignore_ascii_case("video"))
        })
        .find_map(|stream| {
            stream
                .avg_frame_rate
                .as_deref()
                .and_then(parse_frame_rate)
                .or_else(|| stream.r_frame_rate.as_deref().and_then(parse_frame_rate))
        });

    let mut candidates: Vec<&str> = Vec::new();
    for stream in &parsed.streams {
        if stream
            .codec_type
            .as_deref()
            .is_some_and(|kind| kind.eq_ignore_ascii_case("video"))
        {
            if let Some(value) = stream.tags.as_ref().and_then(find_timecode) {
                candidates.push(value);
            }
        }
    }
    for stream in &parsed.streams {
        if let Some(value) = stream.tags.as_ref().and_then(find_timecode) {
            candidates.push(value);
        }
    }
    if let Some(value) = parsed
        .format
        .as_ref()
        .and_then(|format| format.tags.as_ref().and_then(find_timecode))
    {
        candidates.push(value);
    }
    let start = candidates
        .into_iter()
        .find_map(|value| normalize_timecode(value))
        .map(|(timecode, drop_frame)| StartTimecodeDto {
            timecode: Some(timecode),
            frames: None,
            drop_frame,
            frame_rate: None,
            source: "ffprobe",
        });

    if fps.is_none() && start.is_none() {
        return None;
    }
    Some(Probe { fps, start })
}

/// Interpreta `24000/1001`, `30000/1001`, `25/1`… y devuelve el FPS real.
fn parse_frame_rate(value: &str) -> Option<f64> {
    let value = value.trim();
    if value.is_empty() || value.eq_ignore_ascii_case("N/A") || value == "0/0" {
        return None;
    }
    let (numerator, denominator) = value.split_once('/')?;
    let numerator = numerator.trim().parse::<u32>().ok()?;
    let denominator = denominator.trim().parse::<u32>().ok()?;
    if numerator == 0 || denominator == 0 {
        return None;
    }
    Some(canonical_fps(numerator, denominator))
}

fn canonical_fps(numerator: u32, denominator: u32) -> f64 {
    match (numerator, denominator) {
        (24_000, 1_001) => 24_000.0 / 1_001.0,
        (30_000, 1_001) => 30_000.0 / 1_001.0,
        (60_000, 1_001) => 60_000.0 / 1_001.0,
        _ => f64::from(numerator) / f64::from(denominator),
    }
}

fn fps_for_value(value: f64) -> Option<Fps> {
    for standard in ["23.976", "24", "25", "29.97", "30", "50", "59.94", "60"] {
        if let Ok(fps) = standard.parse::<Fps>() {
            if (fps.as_f64() - value).abs() < 0.01 {
                return Some(fps);
            }
        }
    }
    let rounded = value.round();
    if (value - rounded).abs() < 0.001 && (1.0..=240.0).contains(&rounded) {
        Fps::new(rounded as u32, 1).ok()
    } else {
        None
    }
}

fn find_timecode<S: AsRef<str>>(tags: &BTreeMap<String, S>) -> Option<&str> {
    tags.iter()
        .find(|(key, _)| key.eq_ignore_ascii_case("timecode"))
        .map(|(_, value)| value.as_ref())
}

/// Normaliza `01043715`, `01:04:37:15`, `01:04:37;15` o `01:04:37`.
///
/// Devuelve el TC canónico y si es drop-frame (separador `;`).
pub fn normalize_timecode(value: &str) -> Option<(String, bool)> {
    let raw = value.trim();
    if raw.is_empty() {
        return None;
    }
    let drop_frame = raw.contains(';');
    let has_separator = raw.contains(':') || raw.contains(';') || raw.contains('.');
    let mut parts: Vec<String> = if has_separator {
        raw.split([':', ';', '.'])
            .filter(|part| !part.is_empty())
            .map(str::to_owned)
            .collect()
    } else {
        let digits: String = raw.chars().filter(char::is_ascii_digit).collect();
        match digits.len() {
            8 | 6 | 4 | 2 => digits
                .as_bytes()
                .chunks(2)
                .map(|chunk| String::from_utf8_lossy(chunk).into_owned())
                .collect(),
            _ => return None,
        }
    };
    let numbers: Vec<u32> = parts
        .drain(..)
        .filter_map(|part| part.parse::<u32>().ok())
        .collect();
    let (hours, minutes, seconds, frames) = match numbers.as_slice() {
        [hours, minutes, seconds, frames] => (*hours, *minutes, *seconds, *frames),
        [hours, minutes, seconds] => (*hours, *minutes, *seconds, 0),
        [minutes, seconds] => (0, *minutes, *seconds, 0),
        [seconds] => (0, 0, *seconds, 0),
        _ => return None,
    };
    if minutes > 59 || seconds > 59 || frames > 120 || hours > 99 {
        return None;
    }
    let separator = if drop_frame { ';' } else { ':' };
    Some((
        format!("{hours:02}:{minutes:02}:{seconds:02}{separator}{frames:02}"),
        drop_frame,
    ))
}

// ---------------------------------------------------------------------------
// Lector nativo de la pista `tmcd` de QuickTime/MP4
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Copy)]
struct Atom {
    kind: [u8; 4],
    data: u64,
    end: u64,
}

fn probe_mp4(path: &Path) -> Option<Probe> {
    let mut file = File::open(path).ok()?;
    let total = file.metadata().ok()?.len();
    let top = read_children(&mut file, 0, total, 0)?;
    let moov = top.iter().find(|atom| &atom.kind == b"moov")?;
    let traks = read_children(&mut file, moov.data, moov.end, 1)?;

    let mut fps = None;
    let mut start = None;
    for trak in traks.iter().filter(|atom| &atom.kind == b"trak") {
        if fps.is_none() {
            fps = read_video_track_fps(&mut file, trak);
        }
        if start.is_none() {
            start = read_timecode_track(&mut file, trak);
        }
    }
    if fps.is_none() && start.is_none() {
        return None;
    }
    Some(Probe { fps, start })
}

/// Calcula el FPS real de una pista de vídeo a partir de `mdhd.timescale` y
/// los deltas de `stts`: `fps = timescale * samples / duration`.
fn read_video_track_fps(file: &mut File, trak: &Atom) -> Option<f64> {
    let mdia = child(file, trak, b"mdia")?;
    let hdlr = child(file, &mdia, b"hdlr")?;
    let handler = read_bytes(file, hdlr.data, 12)?;
    if &handler[8..12] != b"vide" {
        return None;
    }
    let mdhd = child(file, &mdia, b"mdhd")?;
    let header = read_bytes(file, mdhd.data, 24)?;
    let timescale_offset = if header[0] == 1 { 20 } else { 12 };
    let timescale = u32::from_be_bytes(
        read_bytes(file, mdhd.data + timescale_offset, 4)?
            .as_slice()
            .try_into()
            .ok()?,
    );
    if timescale == 0 {
        return None;
    }
    let minf = child(file, &mdia, b"minf")?;
    let stbl = child(file, &minf, b"stbl")?;
    let stts = child(file, &stbl, b"stts")?;
    let (samples, duration) = read_stts_totals(file, &stts)?;
    if samples == 0 || duration == 0 {
        return None;
    }
    Some(f64::from(timescale) * samples as f64 / duration as f64)
}

fn read_stts_totals(file: &mut File, stts: &Atom) -> Option<(u64, u64)> {
    let header = read_bytes(file, stts.data, 8)?;
    let entries = u32::from_be_bytes(header[4..8].try_into().ok()?) as usize;
    if entries == 0 {
        return None;
    }
    let length = entries.checked_mul(8)?;
    let payload = read_bytes_limited(file, stts.data + 8, length, 1_048_576)?;
    let mut samples = 0u64;
    let mut duration = 0u64;
    for chunk in payload.chunks_exact(8) {
        let count = u32::from_be_bytes(chunk[0..4].try_into().ok()?) as u64;
        let delta = u32::from_be_bytes(chunk[4..8].try_into().ok()?) as u64;
        samples = samples.saturating_add(count);
        duration = duration.saturating_add(count.saturating_mul(delta));
    }
    Some((samples, duration))
}

fn read_timecode_track(file: &mut File, trak: &Atom) -> Option<StartTimecodeDto> {
    let mdia = child(file, trak, b"mdia")?;
    let hdlr = child(file, &mdia, b"hdlr")?;
    let handler = read_bytes(file, hdlr.data, 12)?;
    if &handler[8..12] != b"tmcd" {
        return None;
    }
    let minf = child(file, &mdia, b"minf")?;
    let stbl = child(file, &minf, b"stbl")?;
    let stsd = child(file, &stbl, b"stsd")?;
    let entry = read_bytes(file, stsd.data + 8, 36)?;
    if &entry[4..8] != b"tmcd" {
        return None;
    }
    let flags = u32::from_be_bytes(entry[20..24].try_into().ok()?);
    let timescale = u32::from_be_bytes(entry[24..28].try_into().ok()?);
    let frame_duration = u32::from_be_bytes(entry[28..32].try_into().ok()?);
    let declared_fps = u32::from(entry[32]);

    let chunk_offset = if let Some(stco) = child(file, &stbl, b"stco") {
        let bytes = read_bytes(file, stco.data + 8, 4)?;
        u64::from(u32::from_be_bytes(bytes.as_slice().try_into().ok()?))
    } else {
        let co64 = child(file, &stbl, b"co64")?;
        let bytes = read_bytes(file, co64.data + 8, 8)?;
        u64::from_be_bytes(bytes.as_slice().try_into().ok()?)
    };
    let sample_size = if let Some(stsz) = child(file, &stbl, b"stsz") {
        let header = read_bytes(file, stsz.data, 12)?;
        let fixed = u32::from_be_bytes(header[4..8].try_into().ok()?);
        if fixed > 0 {
            u64::from(fixed)
        } else {
            let first = read_bytes(file, stsz.data + 12, 4)?;
            u64::from(u32::from_be_bytes(first.as_slice().try_into().ok()?))
        }
    } else {
        4
    };
    let sample = read_bytes(file, chunk_offset, sample_size.clamp(4, 8) as usize)?;
    let raw = u32::from_be_bytes(sample[0..4].try_into().ok()?);

    let frame_rate = if frame_duration > 0 && timescale > 0 {
        Some(f64::from(timescale) / f64::from(frame_duration))
    } else if (1..=120).contains(&declared_fps) {
        Some(f64::from(declared_fps))
    } else {
        None
    };
    // El bit alto del sample y el bit 0 del sample description marcan
    // drop-frame. El resto de bits es el número de fotograma inicial.
    let drop_frame = raw & 0x8000_0000 != 0 || flags & 0x0000_0001 != 0;
    let frames = i64::from(raw & 0x7FFF_FFFF);

    let timecode = frame_rate
        .and_then(fps_for_value)
        .and_then(|fps| Timecode::from_total_frames(frames, fps, drop_frame).ok())
        .map(|timecode| timecode.format());

    Some(StartTimecodeDto {
        timecode,
        frames: Some(frames),
        drop_frame,
        frame_rate,
        source: "mp4-tmcd",
    })
}

fn child(file: &mut File, parent: &Atom, kind: &[u8; 4]) -> Option<Atom> {
    read_children(file, parent.data, parent.end, 2)?
        .into_iter()
        .find(|atom| &atom.kind == kind)
}

fn read_children(file: &mut File, start: u64, end: u64, depth: usize) -> Option<Vec<Atom>> {
    if depth > 8 || start >= end {
        return Some(Vec::new());
    }
    let mut atoms = Vec::new();
    let mut offset = start;
    while offset + 8 <= end {
        let header = read_bytes(file, offset, 8)?;
        let size32 = u32::from_be_bytes(header[0..4].try_into().ok()?) as u64;
        let kind: [u8; 4] = header[4..8].try_into().ok()?;
        let (size, header_len) = match size32 {
            0 => (end - offset, 8),
            1 => {
                let extended = read_bytes(file, offset + 8, 8)?;
                (u64::from_be_bytes(extended.as_slice().try_into().ok()?), 16)
            }
            value => (value, 8),
        };
        if size < header_len || offset.saturating_add(size) > end {
            break;
        }
        atoms.push(Atom {
            kind,
            data: offset + header_len,
            end: offset + size,
        });
        offset = offset.saturating_add(size);
        if offset == start {
            break;
        }
    }
    Some(atoms)
}

fn read_bytes(file: &mut File, offset: u64, length: usize) -> Option<Vec<u8>> {
    read_bytes_limited(file, offset, length, 64)
}

fn read_bytes_limited(
    file: &mut File,
    offset: u64,
    length: usize,
    max: usize,
) -> Option<Vec<u8>> {
    if length > max {
        return None;
    }
    let mut buffer = vec![0u8; length];
    file.seek(SeekFrom::Start(offset)).ok()?;
    file.read_exact(&mut buffer).ok()?;
    Some(buffer)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn atom(kind: &[u8; 4], payload: &[u8]) -> Vec<u8> {
        let mut bytes = Vec::with_capacity(8 + payload.len());
        bytes.extend_from_slice(&((8 + payload.len()) as u32).to_be_bytes());
        bytes.extend_from_slice(kind);
        bytes.extend_from_slice(payload);
        bytes
    }

    fn mp4_with_tmcd(raw: u32, flags: u32) -> Vec<u8> {
        // mdat con el sample de 4 bytes; el offset del chunk es 8.
        let mut mdat_payload = raw.to_be_bytes().to_vec();
        let mdat = atom(b"mdat", &mdat_payload);
        mdat_payload.clear();

        let mut hdlr_payload = vec![0u8; 8];
        hdlr_payload.extend_from_slice(b"tmcd");
        hdlr_payload.extend_from_slice(&[0u8; 12]);
        let hdlr = atom(b"hdlr", &hdlr_payload);

        let mut entry = Vec::new();
        entry.extend_from_slice(&36u32.to_be_bytes());
        entry.extend_from_slice(b"tmcd");
        entry.extend_from_slice(&[0u8; 6]);
        entry.extend_from_slice(&1u16.to_be_bytes());
        entry.extend_from_slice(&[0u8; 4]);
        entry.extend_from_slice(&flags.to_be_bytes());
        entry.extend_from_slice(&25u32.to_be_bytes()); // timescale
        entry.extend_from_slice(&1u32.to_be_bytes()); // frame duration
        entry.push(25); // numFrames
        entry.extend_from_slice(&[0u8; 3]);
        let mut stsd_payload = vec![0u8; 8];
        stsd_payload.extend_from_slice(&entry);
        let stsd = atom(b"stsd", &stsd_payload);

        let mut stco_payload = vec![0u8; 8];
        stco_payload.extend_from_slice(&8u32.to_be_bytes());
        let stco = atom(b"stco", &stco_payload);

        let mut stsz_payload = vec![0u8; 12];
        stsz_payload[4..8].copy_from_slice(&4u32.to_be_bytes());
        stsz_payload[8..12].copy_from_slice(&1u32.to_be_bytes());
        let stsz = atom(b"stsz", &stsz_payload);

        let mut stbl_payload = Vec::new();
        stbl_payload.extend_from_slice(&stsd);
        stbl_payload.extend_from_slice(&stco);
        stbl_payload.extend_from_slice(&stsz);
        let stbl = atom(b"stbl", &stbl_payload);

        let minf = atom(b"minf", &stbl);
        let mut mdia_payload = Vec::new();
        mdia_payload.extend_from_slice(&hdlr);
        mdia_payload.extend_from_slice(&minf);
        let mdia = atom(b"mdia", &mdia_payload);
        let trak = atom(b"trak", &mdia);
        let moov = atom(b"moov", &trak);

        let mut file = Vec::new();
        file.extend_from_slice(&mdat);
        file.extend_from_slice(&moov);
        let _ = mdat_payload;
        file
    }

    #[test]
    fn normalizes_compact_and_colon_timecodes() {
        assert_eq!(
            normalize_timecode("01043715"),
            Some(("01:04:37:15".to_owned(), false))
        );
        assert_eq!(
            normalize_timecode("01:04:37;15"),
            Some(("01:04:37;15".to_owned(), true))
        );
        assert_eq!(
            normalize_timecode("00:55:06"),
            Some(("00:55:06:00".to_owned(), false))
        );
        assert!(normalize_timecode("99:99:99:99").is_none());
    }

    #[test]
    fn reads_mp4_tmcd_track() {
        let path = std::env::temp_dir().join(format!(
            "pauta-tmcd-{}-{}.mp4",
            std::process::id(),
            82650
        ));
        std::fs::write(&path, mp4_with_tmcd(82650, 0)).expect("write");
        let probe = probe_mp4(&path).expect("tmcd");
        let detected = probe.start.expect("start tc");
        assert_eq!(detected.frames, Some(82650));
        assert_eq!(detected.frame_rate, Some(25.0));
        assert_eq!(detected.timecode.as_deref(), Some("00:55:06:00"));
        assert!(!detected.drop_frame);
        assert_eq!(detected.source, "mp4-tmcd");
        let _ = std::fs::remove_file(path);
    }

    fn mp4_with_video_fps(timescale: u32, sample_delta: u32, sample_count: u32) -> Vec<u8> {
        let mut hdlr_payload = vec![0u8; 8];
        hdlr_payload.extend_from_slice(b"vide");
        hdlr_payload.extend_from_slice(&[0u8; 12]);
        let hdlr = atom(b"hdlr", &hdlr_payload);

        let mut mdhd_payload = vec![0u8; 24];
        mdhd_payload[12..16].copy_from_slice(&timescale.to_be_bytes());
        mdhd_payload[16..20].copy_from_slice(&sample_delta.to_be_bytes());
        let mdhd = atom(b"mdhd", &mdhd_payload);

        let mut stts_payload = vec![0u8; 8];
        stts_payload[4..8].copy_from_slice(&1u32.to_be_bytes());
        stts_payload.extend_from_slice(&sample_count.to_be_bytes());
        stts_payload.extend_from_slice(&sample_delta.to_be_bytes());
        let stts = atom(b"stts", &stts_payload);
        let stbl = atom(b"stbl", &stts);
        let minf = atom(b"minf", &stbl);
        let mut mdia_payload = Vec::new();
        mdia_payload.extend_from_slice(&hdlr);
        mdia_payload.extend_from_slice(&mdhd);
        mdia_payload.extend_from_slice(&minf);
        let mdia = atom(b"mdia", &mdia_payload);
        let trak = atom(b"trak", &mdia);
        let moov = atom(b"moov", &trak);
        moov
    }

    #[test]
    fn reads_video_fps_from_mp4_stts() {
        let path = std::env::temp_dir().join(format!(
            "pauta-fps-{}-{}.mp4",
            std::process::id(),
            24000
        ));
        std::fs::write(
            &path,
            mp4_with_video_fps(24_000, 1_001, 120),
        )
        .expect("write");
        let probe = probe_mp4(&path).expect("fps");
        let fps = probe.fps.expect("fps detectado");
        assert!((fps - 24_000.0 / 1_001.0).abs() < 0.0001);
        let _ = std::fs::remove_file(path);
    }

    #[test]
    fn reads_drop_frame_flag_from_tmcd() {
        let path = std::env::temp_dir().join(format!(
            "pauta-tmcd-drop-{}-{}.mp4",
            std::process::id(),
            82650
        ));
        std::fs::write(&path, mp4_with_tmcd(82650, 1)).expect("write");
        let probe = probe_mp4(&path).expect("tmcd");
        assert!(probe.start.expect("start tc").drop_frame);
        let _ = std::fs::remove_file(path);
    }

    #[test]
    fn detects_start_tc_from_a_real_mp4_when_tools_are_available() {
        let path = std::env::temp_dir().join(format!(
            "pauta-start-tc-{}.mp4",
            std::process::id()
        ));
        let status = std::process::Command::new("ffmpeg")
            .args([
                "-y",
                "-f",
                "lavfi",
                "-i",
                "testsrc=duration=0.2:size=64x64:rate=25",
                "-timecode",
                "00:55:06:00",
                "-pix_fmt",
                "yuv420p",
            ])
            .arg(&path)
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .status();
        if !status.is_ok_and(|status| status.success()) {
            return;
        }
        let metadata = detect_metadata(&path);
        let detected = metadata.start_timecode;
        assert_ne!(detected.source, "none");
        if let Some(timecode) = detected.timecode.as_deref() {
            assert_eq!(timecode, "00:55:06:00");
        }
        if let Some(frames) = detected.frames {
            assert_eq!(frames, 82650);
        }
        if let Some(fps) = metadata.fps {
            assert!((fps - 25.0).abs() < 0.01);
        }
        let _ = std::fs::remove_file(path);
    }
}
