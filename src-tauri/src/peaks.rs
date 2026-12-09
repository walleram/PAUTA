//! Cálculo y caché de peaks de audio para el waveform del motor nativo.
//!
//! Usa Symphonia (Rust puro) para decodificar la banda sonora de MP4/MKV/Ogg/
//! WAV/MP3… y, si el contenedor no está soportado, cae a `ffmpeg` cuando está
//! instalado. El resultado se guarda en la caché de la app indexado por ruta,
//! tamaño y fecha de modificación.

use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use serde::{Deserialize, Serialize};
use symphonia::core::audio::SampleBuffer;
use symphonia::core::codecs::{Decoder, DecoderOptions};
use symphonia::core::errors::Error as SymphoniaError;
use symphonia::core::formats::FormatOptions;
use symphonia::core::io::MediaSourceStream;
use symphonia::core::meta::MetadataOptions;
use symphonia::core::probe::Hint;
use tauri::Manager;

const CACHE_VERSION: u32 = 1;
const DEFAULT_BARS: usize = 220;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PeaksDto {
    pub path: String,
    pub peaks: Vec<f32>,
    pub cached: bool,
}

#[derive(Debug, Serialize, Deserialize)]
struct PeakCache {
    version: u32,
    mtime: i64,
    size: u64,
    bars: usize,
    peaks: Vec<f32>,
}

#[tauri::command]
pub async fn media_peaks(
    app: tauri::AppHandle,
    path: String,
    bars: Option<usize>,
) -> Result<Option<PeaksDto>, String> {
    let bars = bars.unwrap_or(DEFAULT_BARS).clamp(40, 800);
    let source = PathBuf::from(&path);
    if !source.is_file() {
        return Err("el archivo de vídeo no existe".to_owned());
    }
    let metadata = fs::metadata(&source).map_err(|error| error.to_string())?;
    let mtime = metadata
        .modified()
        .ok()
        .and_then(|time| time.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|duration| duration.as_secs() as i64)
        .unwrap_or(0);
    let size = metadata.len();
    let cache_dir = app
        .path()
        .app_cache_dir()
        .map_err(|error| error.to_string())?
        .join("peaks");
    fs::create_dir_all(&cache_dir).map_err(|error| error.to_string())?;
    let key = cache_key(&source, mtime, size, bars);
    let cache_path = cache_dir.join(format!("{key}.json"));

    if let Ok(bytes) = fs::read(&cache_path) {
        if let Ok(cache) = serde_json::from_slice::<PeakCache>(&bytes) {
            if cache.version == CACHE_VERSION
                && cache.bars == bars
                && cache.mtime == mtime
                && cache.size == size
                && !cache.peaks.is_empty()
            {
                return Ok(Some(PeaksDto {
                    path,
                    peaks: cache.peaks,
                    cached: true,
                }));
            }
        }
    }

    let source_for_job = source.clone();
    let peaks = tauri::async_runtime::spawn_blocking(move || compute_peaks(&source_for_job, bars))
        .await
        .map_err(|error| error.to_string())?
        .map_err(|error| error.to_string())?;
    let cache = PeakCache {
        version: CACHE_VERSION,
        mtime,
        size,
        bars,
        peaks: peaks.clone(),
    };
    if let Ok(bytes) = serde_json::to_vec(&cache) {
        let _ = fs::write(&cache_path, bytes);
    }
    Ok(Some(PeaksDto {
        path,
        peaks,
        cached: false,
    }))
}

fn compute_peaks(path: &Path, bars: usize) -> Result<Vec<f32>, String> {
    match decode_symphonia(path) {
        Ok(chunks) => Ok(normalize(&chunks, bars)),
        Err(error) => match decode_ffmpeg(path) {
            Ok(chunks) => Ok(normalize(&chunks, bars)),
            Err(_) => Err(error),
        },
    }
}

fn decode_symphonia(path: &Path) -> Result<Vec<f32>, String> {
    let file = fs::File::open(path).map_err(|error| error.to_string())?;
    let stream = MediaSourceStream::new(Box::new(file), Default::default());
    let mut hint = Hint::new();
    if let Some(extension) = path.extension().and_then(|value| value.to_str()) {
        hint.with_extension(extension);
    }
    let probed = symphonia::default::get_probe()
        .format(
            &hint,
            stream,
            &FormatOptions::default(),
            &MetadataOptions::default(),
        )
        .map_err(|error| error.to_string())?;
    let mut format = probed.format;
    let mut decoder: Option<(u32, Box<dyn Decoder>, usize)> = None;
    for track in format.tracks() {
        let options = DecoderOptions::default();
        if let Ok(audio_decoder) =
            symphonia::default::get_codecs().make(&track.codec_params, &options)
        {
            let rate = track
                .codec_params
                .sample_rate
                .map(|value| value as usize)
                .unwrap_or(48_000);
            decoder = Some((track.id, audio_decoder, rate));
            break;
        }
    }
    let Some((track_id, mut decoder, rate)) = decoder else {
        return Err("Symphonia no encontró una pista de audio compatible".to_owned());
    };
    let mut chunks: Vec<f32> = Vec::new();
    let samples_per_chunk = (rate / 100).max(1);
    let mut chunk_max = 0.0f32;
    let mut chunk_count = 0usize;

    loop {
        let packet = match format.next_packet() {
            Ok(packet) => packet,
            Err(SymphoniaError::IoError(error))
                if error.kind() == std::io::ErrorKind::UnexpectedEof =>
            {
                break;
            }
            Err(SymphoniaError::ResetRequired) => break,
            Err(error) => return Err(error.to_string()),
        };
        if packet.track_id() != track_id {
            continue;
        }
        let decoded = match decoder.decode(&packet) {
            Ok(decoded) => decoded,
            Err(SymphoniaError::DecodeError(_)) => continue,
            Err(error) => return Err(error.to_string()),
        };
        let spec = *decoded.spec();
        let channels = spec.channels.count().max(1);
        let mut samples = SampleBuffer::<f32>::new(decoded.capacity() as u64, spec);
        samples.copy_interleaved_ref(decoded);
        for frame in samples.samples().chunks(channels) {
            let mut value = 0.0f32;
            for sample in frame {
                let absolute = sample.abs();
                if absolute > value {
                    value = absolute;
                }
            }
            if value > chunk_max {
                chunk_max = value;
            }
            chunk_count += 1;
            if chunk_count >= samples_per_chunk {
                chunks.push(chunk_max);
                chunk_max = 0.0;
                chunk_count = 0;
            }
        }
    }
    if chunk_count > 0 {
        chunks.push(chunk_max);
    }
    if chunks.is_empty() {
        return Err("no se pudo decodificar audio".to_owned());
    }
    Ok(chunks)
}

fn decode_ffmpeg(path: &Path) -> Result<Vec<f32>, String> {
    let mut child = Command::new("ffmpeg")
        .args(["-v", "error", "-i"])
        .arg(path)
        .args(["-vn", "-ac", "1", "-ar", "1000", "-f", "f32le", "-"])
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|error| format!("ffmpeg no disponible: {error}"))?;
    let mut bytes = Vec::new();
    if let Some(mut stdout) = child.stdout.take() {
        stdout
            .read_to_end(&mut bytes)
            .map_err(|error| error.to_string())?;
    }
    let status = child.wait().map_err(|error| error.to_string())?;
    if !status.success() || bytes.is_empty() {
        return Err("ffmpeg no pudo decodificar el audio".to_owned());
    }
    let mut chunks = Vec::with_capacity(bytes.len() / 40 + 1);
    for chunk in bytes.chunks_exact(4 * 10) {
        let mut maximum = 0.0f32;
        for sample in chunk.chunks_exact(4) {
            let value = f32::from_le_bytes([sample[0], sample[1], sample[2], sample[3]]).abs();
            if value > maximum {
                maximum = value;
            }
        }
        chunks.push(maximum);
    }
    if chunks.is_empty() {
        return Err("ffmpeg no devolvió muestras".to_owned());
    }
    Ok(chunks)
}

fn normalize(chunks: &[f32], bars: usize) -> Vec<f32> {
    let maximum = chunks.iter().copied().fold(0.0f32, f32::max).max(0.0001);
    let bars = bars.max(1);
    (0..bars)
        .map(|index| {
            let start = index * chunks.len() / bars;
            let end = ((index + 1) * chunks.len() / bars)
                .max(start + 1)
                .min(chunks.len());
            let peak = chunks
                .get(start..end)
                .and_then(|slice| slice.iter().copied().reduce(f32::max))
                .unwrap_or(0.0);
            (peak / maximum).sqrt().clamp(0.04, 1.0)
        })
        .collect()
}

fn cache_key(path: &Path, mtime: i64, size: u64, bars: usize) -> String {
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for byte in path.to_string_lossy().as_bytes() {
        hash ^= u64::from(*byte);
        hash = hash.wrapping_mul(0x0000_0100_0000_01b3);
    }
    for value in [mtime as u64, size, bars as u64] {
        for byte in value.to_le_bytes() {
            hash ^= u64::from(byte);
            hash = hash.wrapping_mul(0x0000_0100_0000_01b3);
        }
    }
    format!("{hash:016x}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_to_requested_bars() {
        let chunks: Vec<f32> = (0..1000).map(|index| (index as f32 / 1000.0).sin().abs()).collect();
        let peaks = normalize(&chunks, 220);
        assert_eq!(peaks.len(), 220);
        assert!(peaks.iter().all(|value| (0.04..=1.0).contains(value)));
    }

    #[test]
    fn decodes_mp4_audio_with_symphonia() {
        let sample = std::env::temp_dir().join("pauta-peaks-test.mp4");
        let status = Command::new("ffmpeg")
            .args([
                "-y",
                "-f",
                "lavfi",
                "-i",
                "testsrc=duration=1:size=160x120:rate=25",
                "-f",
                "lavfi",
                "-i",
                "sine=frequency=440:duration=1",
                "-shortest",
                "-pix_fmt",
                "yuv420p",
                "-c:a",
                "aac",
            ])
            .arg(&sample)
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status();
        if !status.is_ok_and(|status| status.success()) {
            return;
        }
        let chunks = decode_symphonia(&sample).expect("symphonia mp4");
        assert!(!chunks.is_empty());
        let _ = fs::remove_file(&sample);
    }

    #[test]
    fn cache_key_changes_with_metadata() {
        let path = Path::new("/tmp/video.mkv");
        let first = cache_key(path, 1, 100, 220);
        let second = cache_key(path, 2, 100, 220);
        assert_ne!(first, second);
    }

    #[test]
    fn computes_ffmpeg_peaks_when_available() {
        let sample = std::env::temp_dir().join("pauta-peaks-test.wav");
        let status = Command::new("ffmpeg")
            .args(["-y", "-f", "lavfi", "-i", "sine=frequency=440:duration=1"])
            .arg(&sample)
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status();
        if !status.is_ok_and(|status| status.success()) {
            return;
        }
        let chunks = decode_ffmpeg(&sample).expect("ffmpeg");
        let symphonia_chunks = decode_symphonia(&sample).expect("symphonia");
        assert!(!symphonia_chunks.is_empty());
        let peaks = normalize(&chunks, 100);
        assert_eq!(peaks.len(), 100);
        assert!(peaks.iter().any(|value| *value > 0.2));
        let _ = fs::remove_file(&sample);
    }
}
