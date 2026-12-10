//! Motor de vídeo/audio nativo con libVLC.
//!
//! libVLC decodifica en Rust y entrega frames RV32 a memoria compartida. La UI
//! los pinta en un `<canvas>`, por lo que el vídeo queda integrado en el panel
//! de PAU·TA y se soportan los contenedores/códecs de VLC (MKV, AVI, TS…).
//!
//! La carga de libVLC es dinámica (ver `vlc.rs`); si no está disponible, la
//! interfaz conserva el reproductor HTML5.

#![allow(unsafe_code)]

use std::ffi::{c_char, c_int, c_uint, c_void, CStr, CString};
use std::path::Path;
use std::ptr;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};

use libloading::Library;
use serde::Serialize;
use tauri::State;

use crate::state::AppState;

const FRAME_WIDTH: u32 = 640;
const FRAME_HEIGHT: u32 = 360;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaStatusDto {
    pub available: bool,
    pub engine: &'static str,
    pub waveform: bool,
    pub vlc_runtime: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaStateDto {
    pub open: bool,
    pub path: String,
    pub playing: bool,
    pub time_ms: i64,
    pub length_ms: i64,
    pub position: f32,
    pub rate: f32,
    pub volume: i32,
    pub muted: bool,
    pub width: u32,
    pub height: u32,
    pub has_video: bool,
    /// FPS del vídeo según libVLC (0 si aún no está disponible).
    pub fps: f32,
    pub frames: u64,
    pub left_mute: bool,
    pub right_mute: bool,
    pub left_solo: bool,
    pub right_solo: bool,
    pub channel: i32,
}

impl Default for MediaStateDto {
    fn default() -> Self {
        Self {
            open: false,
            path: String::new(),
            playing: false,
            time_ms: 0,
            length_ms: 0,
            position: 0.0,
            rate: 1.0,
            volume: 100,
            muted: false,
            width: FRAME_WIDTH,
            height: FRAME_HEIGHT,
            has_video: false,
            fps: 0.0,
            frames: 0,
            left_mute: false,
            right_mute: false,
            left_solo: false,
            right_solo: false,
            channel: 1,
        }
    }
}

#[tauri::command]
pub fn media_status() -> MediaStatusDto {
    let runtime = crate::vlc::is_available();
    MediaStatusDto {
        available: runtime,
        engine: if runtime { "vlc-vmem" } else { "html5" },
        waveform: false,
        vlc_runtime: runtime,
    }
}

/// Lee FPS reales y `Start TC` embebido del contenedor.
///
/// La UI lo llama al abrir un vídeo para inicializar `fps` y `tcOffsetFrames`
/// sin bloquear el arranque de libVLC. `ffprobe` cubre MOV/MP4/MXF; si no está
/// disponible, el lector nativo MP4/MOV calcula el FPS desde `stts`.
#[tauri::command]
pub fn media_probe_metadata(path: String) -> crate::timecode_meta::MediaMetadataDto {
    crate::timecode_meta::detect_metadata(Path::new(&path))
}

#[tauri::command]
pub fn media_pick_file() -> Result<Option<String>, String> {
    let selected = rfd::FileDialog::new()
        .add_filter(
            "Vídeo / audio",
            &[
                "mp4", "m4v", "mov", "mkv", "avi", "ts", "m2ts", "mts", "webm", "wmv", "mpg",
                "mpeg", "vob", "wav", "aiff", "aif", "flac", "mp3", "m4a", "aac",
            ],
        )
        .pick_file();
    Ok(selected.map(|path| path.to_string_lossy().into_owned()))
}

#[tauri::command]
pub fn media_open(path: String, state: State<'_, AppState>) -> Result<MediaStateDto, String> {
    let mut slot = state
        .player
        .lock()
        .map_err(|_| "motor de vídeo bloqueado".to_owned())?;
    *slot = None;
    let player = MediaPlayer::new(Path::new(&path))?;
    let dto = player.state();
    *slot = Some(player);
    Ok(dto)
}

#[tauri::command]
pub fn media_close(state: State<'_, AppState>) -> Result<(), String> {
    let mut slot = state
        .player
        .lock()
        .map_err(|_| "motor de vídeo bloqueado".to_owned())?;
    *slot = None;
    Ok(())
}

#[tauri::command]
pub fn media_state(state: State<'_, AppState>) -> MediaStateDto {
    state
        .player
        .lock()
        .ok()
        .and_then(|slot| slot.as_ref().map(MediaPlayer::state))
        .unwrap_or_default()
}

#[tauri::command]
pub fn media_play_pause(state: State<'_, AppState>) -> MediaStateDto {
    if let Ok(slot) = state.player.lock() {
        if let Some(player) = slot.as_ref() {
            player.toggle_pause();
            return player.state();
        }
    }
    MediaStateDto::default()
}

#[tauri::command]
pub fn media_seek_time(ms: i64, state: State<'_, AppState>) -> MediaStateDto {
    if let Ok(slot) = state.player.lock() {
        if let Some(player) = slot.as_ref() {
            player.seek_time(ms);
            return player.state();
        }
    }
    MediaStateDto::default()
}

#[tauri::command]
pub fn media_seek_position(position: f32, state: State<'_, AppState>) -> MediaStateDto {
    if let Ok(slot) = state.player.lock() {
        if let Some(player) = slot.as_ref() {
            player.seek_position(position as f64);
            return player.state();
        }
    }
    MediaStateDto::default()
}

#[tauri::command]
pub fn media_set_rate(rate: f32, state: State<'_, AppState>) -> MediaStateDto {
    if let Ok(slot) = state.player.lock() {
        if let Some(player) = slot.as_ref() {
            player.set_rate(rate as f64);
            return player.state();
        }
    }
    MediaStateDto::default()
}

#[tauri::command]
pub fn media_set_volume(volume: i32, state: State<'_, AppState>) -> MediaStateDto {
    if let Ok(slot) = state.player.lock() {
        if let Some(player) = slot.as_ref() {
            player.set_volume(volume);
            return player.state();
        }
    }
    MediaStateDto::default()
}

#[tauri::command]
pub fn media_set_mute(muted: bool, state: State<'_, AppState>) -> MediaStateDto {
    if let Ok(slot) = state.player.lock() {
        if let Some(player) = slot.as_ref() {
            player.set_mute(muted);
            return player.state();
        }
    }
    MediaStateDto::default()
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioTrackDto {
    pub id: i32,
    pub name: String,
    pub selected: bool,
}

#[tauri::command]
pub fn media_audio_tracks(state: State<'_, AppState>) -> Vec<AudioTrackDto> {
    state
        .player
        .lock()
        .ok()
        .and_then(|slot| slot.as_ref().map(MediaPlayer::audio_tracks))
        .unwrap_or_default()
}

#[tauri::command]
pub fn media_set_audio_track(track: i32, state: State<'_, AppState>) -> MediaStateDto {
    if let Ok(slot) = state.player.lock() {
        if let Some(player) = slot.as_ref() {
            player.set_audio_track(track);
            return player.state();
        }
    }
    MediaStateDto::default()
}

#[tauri::command]
pub fn media_channel(state: State<'_, AppState>) -> i32 {
    state
        .player
        .lock()
        .ok()
        .and_then(|slot| slot.as_ref().map(MediaPlayer::audio_channel))
        .unwrap_or(0)
}

#[tauri::command]
pub fn media_set_channel_flags(
    left_mute: bool,
    right_mute: bool,
    left_solo: bool,
    right_solo: bool,
    state: State<'_, AppState>,
) -> MediaStateDto {
    if let Ok(slot) = state.player.lock() {
        if let Some(player) = slot.as_ref() {
            player.set_channel_flags(left_mute, right_mute, left_solo, right_solo);
            return player.state();
        }
    }
    MediaStateDto::default()
}

#[tauri::command]
pub fn media_set_channel(channel: i32, state: State<'_, AppState>) -> i32 {
    if let Ok(slot) = state.player.lock() {
        if let Some(player) = slot.as_ref() {
            player.set_audio_channel(channel);
            return player.audio_channel();
        }
    }
    0
}

#[tauri::command]
pub fn media_frame(state: State<'_, AppState>) -> tauri::ipc::Response {
    let bytes = state
        .player
        .lock()
        .ok()
        .and_then(|slot| slot.as_ref().and_then(MediaPlayer::take_frame))
        .unwrap_or_default();
    tauri::ipc::Response::new(bytes)
}

/// Un frame RV32 del callback.
struct FrameStore {
    height: u32,
    pitch: usize,
    pool: Vec<Vec<u8>>,
    pending: Option<Vec<u8>>,
    ready: Option<Vec<u8>>,
    frames: u64,
}

impl FrameStore {
    fn new(width: u32, height: u32) -> Self {
        Self {
            height,
            pitch: width as usize * 4,
            pool: Vec::new(),
            pending: None,
            ready: None,
            frames: 0,
        }
    }

    fn buffer_len(&self) -> usize {
        self.pitch.saturating_mul(self.height as usize)
    }
}

pub struct MediaPlayer {
    api: &'static Api,
    instance: *mut c_void,
    player: *mut c_void,
    media: *mut c_void,
    store: Arc<Mutex<FrameStore>>,
    path: String,
    left_mute: AtomicBool,
    right_mute: AtomicBool,
    left_solo: AtomicBool,
    right_solo: AtomicBool,
    global_mute: AtomicBool,
}

// SAFETY: libVLC protege internamente sus estructuras y el FrameStore está
// sincronizado con `Mutex`. Las llamadas se serializan desde AppState.
unsafe impl Send for MediaPlayer {}

impl std::fmt::Debug for MediaPlayer {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter
            .debug_struct("MediaPlayer")
            .field("path", &self.path)
            .field("instance", &self.instance)
            .field("player", &self.player)
            .finish()
    }
}

fn route_channels(
    left_mute: bool,
    right_mute: bool,
    left_solo: bool,
    right_solo: bool,
) -> (i32, bool) {
    let (left_off, right_off) = if left_solo && right_solo {
        (false, false)
    } else {
        (left_mute || right_solo, right_mute || left_solo)
    };
    let channel = if left_off && right_off {
        1
    } else if left_off {
        4
    } else if right_off {
        3
    } else {
        1
    };
    (channel, left_off && right_off)
}

impl MediaPlayer {
    fn new(path: &Path) -> Result<Self, String> {
        let api = api().ok_or_else(|| "libVLC no está disponible".to_owned())?;
        let path_text = path.to_string_lossy().into_owned();
        let c_path = CString::new(path_text.clone())
            .map_err(|_| "la ruta del vídeo contiene bytes nulos".to_owned())?;
        let arg = CString::new("--no-video-title-show").map_err(|_| "argumento inválido".to_owned())?;
        let args = [arg.as_ptr()];
        // SAFETY: libVLC devuelve un puntero válido o NULL; se comprueba.
        let instance = unsafe { (api.new)(1, args.as_ptr()) };
        if instance.is_null() {
            return Err("libVLC no pudo crear la instancia".to_owned());
        }
        // SAFETY: la instancia es válida.
        let media = unsafe { (api.media_new_path)(instance, c_path.as_ptr()) };
        if media.is_null() {
            unsafe { (api.release)(instance) };
            return Err("libVLC no pudo abrir el archivo".to_owned());
        }
        // SAFETY: media es válida.
        let player = unsafe { (api.media_player_new_from_media)(media) };
        if player.is_null() {
            unsafe {
                (api.media_release)(media);
                (api.release)(instance);
            }
            return Err("libVLC no pudo crear el reproductor".to_owned());
        }
        let store = Arc::new(Mutex::new(FrameStore::new(FRAME_WIDTH, FRAME_HEIGHT)));
        let opaque = Arc::as_ptr(&store) as *mut c_void;
        let chroma = CString::new("RV32").map_err(|_| "chroma inválido".to_owned())?;
        // SAFETY: los callbacks viven mientras el reproductor y el Arc se
        // conservan en esta estructura.
        unsafe {
            (api.video_set_callbacks)(
                player,
                Some(lock_callback),
                Some(unlock_callback),
                Some(display_callback),
                opaque,
            );
            (api.video_set_format)(
                player,
                chroma.as_ptr(),
                FRAME_WIDTH,
                FRAME_HEIGHT,
                FRAME_WIDTH * 4,
            );
        }
        // SAFETY: reproductor válido.
        let _ = unsafe { (api.media_player_play)(player) };
        Ok(Self {
            api,
            instance,
            player,
            media,
            store,
            path: path_text,
            left_mute: AtomicBool::new(false),
            right_mute: AtomicBool::new(false),
            left_solo: AtomicBool::new(false),
            right_solo: AtomicBool::new(false),
            global_mute: AtomicBool::new(false),
        })
    }

    fn state(&self) -> MediaStateDto {
        let store = self.store.lock().ok();
        let frames = store.as_ref().map(|store| store.frames).unwrap_or(0);
        drop(store);
        // SAFETY: el reproductor está vivo mientras existe MediaPlayer.
        unsafe {
            let time_ms = (self.api.media_player_get_time)(self.player);
            let length_ms = (self.api.media_player_get_length)(self.player);
            let position = (self.api.media_player_get_position)(self.player);
            let rate = (self.api.media_player_get_rate)(self.player);
            let playing = (self.api.media_player_is_playing)(self.player) != 0;
            let volume = (self.api.audio_get_volume)(self.player);
            let muted = (self.api.audio_get_mute)(self.player) != 0;
            let has_video = (self.api.media_player_has_vout)(self.player) != 0;
            let fps = (self.api.media_player_get_fps)(self.player);
            let channel = (self.api.audio_get_channel)(self.player);
            MediaStateDto {
                open: true,
                path: self.path.clone(),
                playing,
                time_ms,
                length_ms,
                position,
                rate,
                volume,
                muted,
                width: FRAME_WIDTH,
                height: FRAME_HEIGHT,
                has_video,
                fps,
                frames,
                left_mute: self.left_mute.load(Ordering::Relaxed),
                right_mute: self.right_mute.load(Ordering::Relaxed),
                left_solo: self.left_solo.load(Ordering::Relaxed),
                right_solo: self.right_solo.load(Ordering::Relaxed),
                channel,
            }
        }
    }

    fn toggle_pause(&self) {
        // SAFETY: reproductor válido.
        unsafe {
            let _ = (self.api.media_player_pause)(self.player);
        }
    }

    fn seek_time(&self, ms: i64) {
        // SAFETY: reproductor válido.
        unsafe {
            (self.api.media_player_set_time)(self.player, ms.max(0));
        }
    }

    fn seek_position(&self, position: f64) {
        let clamped = position.clamp(0.0, 1.0) as f32;
        // SAFETY: reproductor válido.
        unsafe {
            (self.api.media_player_set_position)(self.player, clamped);
        }
    }

    fn set_rate(&self, rate: f64) {
        let clamped = rate.clamp(0.1, 4.0) as f32;
        // SAFETY: reproductor válido.
        unsafe {
            let _ = (self.api.media_player_set_rate)(self.player, clamped);
        }
    }

    fn set_volume(&self, volume: i32) {
        // SAFETY: reproductor válido.
        unsafe {
            let _ = (self.api.audio_set_volume)(self.player, volume.clamp(0, 150));
        }
    }

    fn set_mute(&self, muted: bool) {
        self.global_mute.store(muted, Ordering::Relaxed);
        self.apply_audio_routing();
    }

    fn set_channel_flags(
        &self,
        left_mute: bool,
        right_mute: bool,
        left_solo: bool,
        right_solo: bool,
    ) {
        self.left_mute.store(left_mute, Ordering::Relaxed);
        self.right_mute.store(right_mute, Ordering::Relaxed);
        self.left_solo.store(left_solo, Ordering::Relaxed);
        self.right_solo.store(right_solo, Ordering::Relaxed);
        self.apply_audio_routing();
    }

    fn apply_audio_routing(&self) {
        let left_mute = self.left_mute.load(Ordering::Relaxed);
        let right_mute = self.right_mute.load(Ordering::Relaxed);
        let left_solo = self.left_solo.load(Ordering::Relaxed);
        let right_solo = self.right_solo.load(Ordering::Relaxed);
        let global_mute = self.global_mute.load(Ordering::Relaxed);
        let (channel, channel_mute) =
            route_channels(left_mute, right_mute, left_solo, right_solo);
        let mute = global_mute || channel_mute;
        // SAFETY: reproductor válido.
        unsafe {
            let _ = (self.api.audio_set_channel)(self.player, channel);
            let _ = (self.api.audio_set_mute)(self.player, i32::from(mute));
        }
    }

    fn audio_tracks(&self) -> Vec<AudioTrackDto> {
        // SAFETY: el reproductor está vivo mientras existe MediaPlayer.
        unsafe {
            let current = (self.api.audio_get_track)(self.player);
            let list = (self.api.audio_get_track_description)(self.player);
            if list.is_null() {
                return Vec::new();
            }
            let mut tracks = Vec::new();
            let mut node = list;
            let mut guard = 0;
            while !node.is_null() && guard < 64 {
                let description = &*node;
                let name = if description.name.is_null() {
                    String::new()
                } else {
                    CStr::from_ptr(description.name).to_string_lossy().into_owned()
                };
                tracks.push(AudioTrackDto {
                    id: description.id,
                    name,
                    selected: description.id == current,
                });
                node = description.next;
                guard += 1;
            }
            (self.api.track_description_list_release)(list);
            tracks
        }
    }

    fn set_audio_track(&self, track: i32) {
        // SAFETY: reproductor válido.
        unsafe {
            let _ = (self.api.audio_set_track)(self.player, track);
        }
        self.apply_audio_routing();
    }

    fn audio_channel(&self) -> i32 {
        // SAFETY: reproductor válido.
        unsafe { (self.api.audio_get_channel)(self.player) }
    }

    fn set_audio_channel(&self, channel: i32) {
        // SAFETY: reproductor válido.
        unsafe {
            let _ = (self.api.audio_set_channel)(self.player, channel);
        }
    }

    fn take_frame(&self) -> Option<Vec<u8>> {
        let mut store = self.store.lock().ok()?;
        let buffer = store.ready.take()?;
        drop(store);
        let mut output = buffer.clone();
        for pixel in output.chunks_exact_mut(4) {
            pixel.swap(0, 2);
        }
        if let Ok(mut store) = self.store.lock() {
            store.pool.push(buffer);
        }
        Some(output)
    }
}

impl Drop for MediaPlayer {
    fn drop(&mut self) {
        // SAFETY: los punteros pertenecen a esta instancia y se liberan una vez.
        unsafe {
            (self.api.media_player_stop)(self.player);
            (self.api.media_player_release)(self.player);
            (self.api.media_release)(self.media);
            (self.api.release)(self.instance);
        }
    }
}

// ---------------------------------------------------------------------------
// Callbacks de libVLC (vmem)
// ---------------------------------------------------------------------------

unsafe extern "C" fn lock_callback(opaque: *mut c_void, planes: *mut *mut c_void) -> *mut c_void {
    if opaque.is_null() {
        return ptr::null_mut();
    }
    // SAFETY: opaque apunta al Arc<Mutex<FrameStore>> vivo del reproductor.
    let store = &*(opaque as *const Mutex<FrameStore>);
    let Ok(mut guard) = store.lock() else {
        return ptr::null_mut();
    };
    let len = guard.buffer_len();
    if len == 0 {
        return ptr::null_mut();
    }
    let mut buffer = guard.pool.pop().unwrap_or_else(|| vec![0u8; len]);
    if buffer.len() != len {
        buffer.resize(len, 0);
    }
    let pointer = buffer.as_mut_ptr();
    guard.pending = Some(buffer);
    if !planes.is_null() {
        // SAFETY: libVLC pasa un array de al menos un plano.
        *planes = pointer as *mut c_void;
    }
    pointer as *mut c_void
}

unsafe extern "C" fn unlock_callback(
    _opaque: *mut c_void,
    _picture: *mut c_void,
    _planes: *const *mut c_void,
) {
}

unsafe extern "C" fn display_callback(opaque: *mut c_void, _picture: *mut c_void) {
    if opaque.is_null() {
        return;
    }
    // SAFETY: opaque apunta al Arc<Mutex<FrameStore>> vivo del reproductor.
    let store = &*(opaque as *const Mutex<FrameStore>);
    if let Ok(mut guard) = store.lock() {
        if let Some(buffer) = guard.pending.take() {
            if let Some(previous) = guard.ready.take() {
                guard.pool.push(previous);
            }
            guard.ready = Some(buffer);
            guard.frames = guard.frames.wrapping_add(1);
        }
    }
}

#[repr(C)]
struct TrackDescription {
    id: c_int,
    name: *mut c_char,
    next: *mut TrackDescription,
}

// ---------------------------------------------------------------------------
// Carga dinámica de la API de libVLC
// ---------------------------------------------------------------------------

struct Api {
    new: unsafe extern "C" fn(c_int, *const *const c_char) -> *mut c_void,
    release: unsafe extern "C" fn(*mut c_void),
    media_new_path: unsafe extern "C" fn(*mut c_void, *const c_char) -> *mut c_void,
    media_release: unsafe extern "C" fn(*mut c_void),
    media_player_new_from_media: unsafe extern "C" fn(*mut c_void) -> *mut c_void,
    media_player_release: unsafe extern "C" fn(*mut c_void),
    media_player_play: unsafe extern "C" fn(*mut c_void) -> c_int,
    media_player_pause: unsafe extern "C" fn(*mut c_void),
    media_player_stop: unsafe extern "C" fn(*mut c_void),
    media_player_is_playing: unsafe extern "C" fn(*mut c_void) -> c_int,
    media_player_has_vout: unsafe extern "C" fn(*mut c_void) -> c_int,
    media_player_get_time: unsafe extern "C" fn(*mut c_void) -> i64,
    media_player_set_time: unsafe extern "C" fn(*mut c_void, i64),
    media_player_get_length: unsafe extern "C" fn(*mut c_void) -> i64,
    media_player_get_position: unsafe extern "C" fn(*mut c_void) -> f32,
    media_player_set_position: unsafe extern "C" fn(*mut c_void, f32),
    media_player_get_rate: unsafe extern "C" fn(*mut c_void) -> f32,
    media_player_set_rate: unsafe extern "C" fn(*mut c_void, f32) -> c_int,
    media_player_get_fps: unsafe extern "C" fn(*mut c_void) -> f32,
    audio_get_volume: unsafe extern "C" fn(*mut c_void) -> c_int,
    audio_set_volume: unsafe extern "C" fn(*mut c_void, c_int) -> c_int,
    audio_get_mute: unsafe extern "C" fn(*mut c_void) -> c_int,
    audio_set_mute: unsafe extern "C" fn(*mut c_void, c_int) -> c_int,
    audio_get_track: unsafe extern "C" fn(*mut c_void) -> c_int,
    audio_set_track: unsafe extern "C" fn(*mut c_void, c_int) -> c_int,
    audio_get_track_description: unsafe extern "C" fn(*mut c_void) -> *mut TrackDescription,
    audio_get_channel: unsafe extern "C" fn(*mut c_void) -> c_int,
    audio_set_channel: unsafe extern "C" fn(*mut c_void, c_int) -> c_int,
    track_description_list_release: unsafe extern "C" fn(*mut TrackDescription),
    video_set_callbacks: unsafe extern "C" fn(
        *mut c_void,
        Option<unsafe extern "C" fn(*mut c_void, *mut *mut c_void) -> *mut c_void>,
        Option<unsafe extern "C" fn(*mut c_void, *mut c_void, *const *mut c_void)>,
        Option<unsafe extern "C" fn(*mut c_void, *mut c_void)>,
        *mut c_void,
    ),
    video_set_format:
        unsafe extern "C" fn(*mut c_void, *const c_char, c_uint, c_uint, c_uint),
}

fn api() -> Option<&'static Api> {
    static API: OnceLock<Option<Api>> = OnceLock::new();
    API.get_or_init(load_api).as_ref()
}

fn load_api() -> Option<Api> {
    let library: &'static Library = match crate::vlc::library() {
        Some(library) => library,
        None => {
            // Fallback de desarrollo/pruebas: runtime empaquetado o VLC local.
            let mut candidates: Vec<std::path::PathBuf> = Vec::new();
            #[cfg(target_os = "macos")]
            {
                candidates.push(
                    Path::new(env!("CARGO_MANIFEST_DIR"))
                        .join("resources/vlc/lib/libvlc.dylib"),
                );
                candidates.push(Path::new("/Applications/VLC.app/Contents/MacOS/lib/libvlc.dylib").into());
            }
            #[cfg(target_os = "windows")]
            {
                candidates.push(
                    Path::new(env!("CARGO_MANIFEST_DIR")).join("resources/vlc/lib/libvlc.dll"),
                );
                candidates.push(Path::new(r"C:\Program Files\VideoLAN\VLC\libvlc.dll").into());
            }
            #[cfg(not(any(target_os = "macos", target_os = "windows")))]
            {
                candidates.push(Path::new("/usr/lib/libvlc.so").into());
            }
            let mut loaded = None;
            for path in candidates {
                if !path.is_file() {
                    continue;
                }
                if let Some(directory) = path.parent() {
                    let root = if directory.file_name().is_some_and(|name| name == "lib") {
                        directory.parent().unwrap_or(directory)
                    } else {
                        directory
                    };
                    std::env::set_var("VLC_PLUGIN_PATH", root.join("plugins"));
                    #[cfg(target_os = "macos")]
                    std::env::set_var("DYLD_LIBRARY_PATH", directory);
                }
                // SAFETY: la ruta se comprueba y la biblioteca queda viva (leak).
                match unsafe { Library::new(&path) } {
                    Ok(library) => {
                        loaded = Some(Box::leak(Box::new(library)));
                        break;
                    }
                    Err(error) => {
                        eprintln!(
                            "[PAU◉TA] no se pudo cargar libVLC desde {}: {error}",
                            path.display()
                        );
                    }
                }
            }
            loaded?
        }
    };
    macro_rules! symbol {
        ($name:literal, $ty:ty) => {{
            // SAFETY: el símbolo se copia y la biblioteca queda viva en vlc.rs.
            let symbol: libloading::Symbol<'_, $ty> =
                unsafe { library.get(concat!($name, "\0").as_bytes()) }.ok()?;
            *symbol
        }};
    }
    Some(Api {
        new: symbol!("libvlc_new", unsafe extern "C" fn(c_int, *const *const c_char) -> *mut c_void),
        release: symbol!("libvlc_release", unsafe extern "C" fn(*mut c_void)),
        media_new_path: symbol!(
            "libvlc_media_new_path",
            unsafe extern "C" fn(*mut c_void, *const c_char) -> *mut c_void
        ),
        media_release: symbol!("libvlc_media_release", unsafe extern "C" fn(*mut c_void)),
        media_player_new_from_media: symbol!(
            "libvlc_media_player_new_from_media",
            unsafe extern "C" fn(*mut c_void) -> *mut c_void
        ),
        media_player_release: symbol!(
            "libvlc_media_player_release",
            unsafe extern "C" fn(*mut c_void)
        ),
        media_player_play: symbol!(
            "libvlc_media_player_play",
            unsafe extern "C" fn(*mut c_void) -> c_int
        ),
        media_player_pause: symbol!(
            "libvlc_media_player_pause",
            unsafe extern "C" fn(*mut c_void)
        ),
        media_player_stop: symbol!(
            "libvlc_media_player_stop",
            unsafe extern "C" fn(*mut c_void)
        ),
        media_player_is_playing: symbol!(
            "libvlc_media_player_is_playing",
            unsafe extern "C" fn(*mut c_void) -> c_int
        ),
        media_player_has_vout: symbol!(
            "libvlc_media_player_has_vout",
            unsafe extern "C" fn(*mut c_void) -> c_int
        ),
        media_player_get_time: symbol!(
            "libvlc_media_player_get_time",
            unsafe extern "C" fn(*mut c_void) -> i64
        ),
        media_player_set_time: symbol!(
            "libvlc_media_player_set_time",
            unsafe extern "C" fn(*mut c_void, i64)
        ),
        media_player_get_length: symbol!(
            "libvlc_media_player_get_length",
            unsafe extern "C" fn(*mut c_void) -> i64
        ),
        media_player_get_position: symbol!(
            "libvlc_media_player_get_position",
            unsafe extern "C" fn(*mut c_void) -> f32
        ),
        media_player_set_position: symbol!(
            "libvlc_media_player_set_position",
            unsafe extern "C" fn(*mut c_void, f32)
        ),
        media_player_get_rate: symbol!(
            "libvlc_media_player_get_rate",
            unsafe extern "C" fn(*mut c_void) -> f32
        ),
        media_player_set_rate: symbol!(
            "libvlc_media_player_set_rate",
            unsafe extern "C" fn(*mut c_void, f32) -> c_int
        ),
        media_player_get_fps: symbol!(
            "libvlc_media_player_get_fps",
            unsafe extern "C" fn(*mut c_void) -> f32
        ),
        audio_get_volume: symbol!(
            "libvlc_audio_get_volume",
            unsafe extern "C" fn(*mut c_void) -> c_int
        ),
        audio_set_volume: symbol!(
            "libvlc_audio_set_volume",
            unsafe extern "C" fn(*mut c_void, c_int) -> c_int
        ),
        audio_get_mute: symbol!(
            "libvlc_audio_get_mute",
            unsafe extern "C" fn(*mut c_void) -> c_int
        ),
        audio_set_mute: symbol!(
            "libvlc_audio_set_mute",
            unsafe extern "C" fn(*mut c_void, c_int) -> c_int
        ),
        audio_get_track: symbol!(
            "libvlc_audio_get_track",
            unsafe extern "C" fn(*mut c_void) -> c_int
        ),
        audio_set_track: symbol!(
            "libvlc_audio_set_track",
            unsafe extern "C" fn(*mut c_void, c_int) -> c_int
        ),
        audio_get_track_description: symbol!(
            "libvlc_audio_get_track_description",
            unsafe extern "C" fn(*mut c_void) -> *mut TrackDescription
        ),
        audio_get_channel: symbol!(
            "libvlc_audio_get_channel",
            unsafe extern "C" fn(*mut c_void) -> c_int
        ),
        audio_set_channel: symbol!(
            "libvlc_audio_set_channel",
            unsafe extern "C" fn(*mut c_void, c_int) -> c_int
        ),
        track_description_list_release: symbol!(
            "libvlc_track_description_list_release",
            unsafe extern "C" fn(*mut TrackDescription)
        ),
        video_set_callbacks: symbol!(
            "libvlc_video_set_callbacks",
            unsafe extern "C" fn(
                *mut c_void,
                Option<unsafe extern "C" fn(*mut c_void, *mut *mut c_void) -> *mut c_void>,
                Option<unsafe extern "C" fn(*mut c_void, *mut c_void, *const *mut c_void)>,
                Option<unsafe extern "C" fn(*mut c_void, *mut c_void)>,
                *mut c_void,
            )
        ),
        video_set_format: symbol!(
            "libvlc_video_set_format",
            unsafe extern "C" fn(*mut c_void, *const c_char, c_uint, c_uint, c_uint)
        ),
    })
}


#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    #[ignore = "requiere VLC instalado y ffmpeg para generar el vídeo de prueba"]
    fn decodes_a_video_into_frames() {
        let sample = std::env::temp_dir().join("pauta-vlc-test.mp4");
        let status = std::process::Command::new("ffmpeg")
            .args([
                "-y",
                "-f",
                "lavfi",
                "-i",
                "testsrc=duration=2:size=320x240:rate=25",
                "-pix_fmt",
                "yuv420p",
            ])
            .arg(&sample)
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .status();
        if !status.is_ok_and(|status| status.success()) {
            return;
        }
        let player = MediaPlayer::new(&sample).expect("player");
        let mut frames = 0;
        for _ in 0..40 {
            std::thread::sleep(std::time::Duration::from_millis(50));
            if player.take_frame().is_some() {
                frames += 1;
            }
            if frames >= 3 {
                break;
            }
        }
        let state = player.state();
        assert!(state.open);
        assert!(state.length_ms > 0 || state.time_ms > 0);
        assert!(frames > 0, "no llegaron frames del callback de VLC");
        let _ = std::fs::remove_file(&sample);
    }
}


#[cfg(test)]
mod routing_tests {
    use super::route_channels;

    #[test]
    fn stereo_when_nothing_is_muted_or_soloed() {
        assert_eq!(route_channels(false, false, false, false), (1, false));
    }

    #[test]
    fn mute_left_plays_right_only() {
        assert_eq!(route_channels(true, false, false, false), (4, false));
    }

    #[test]
    fn mute_right_plays_left_only() {
        assert_eq!(route_channels(false, true, false, false), (3, false));
    }

    #[test]
    fn solo_left_plays_left_only() {
        assert_eq!(route_channels(false, false, true, false), (3, false));
    }

    #[test]
    fn solo_right_plays_right_only() {
        assert_eq!(route_channels(false, false, false, true), (4, false));
    }

    #[test]
    fn both_muted_is_silence() {
        assert_eq!(route_channels(true, true, false, false), (1, true));
    }

    #[test]
    fn both_solo_is_stereo() {
        assert_eq!(route_channels(false, false, true, true), (1, false));
    }
}
