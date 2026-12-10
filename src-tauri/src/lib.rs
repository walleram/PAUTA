//! Capa IPC de PAU◉TA (Tauri v2).
//!
//! Los comandos son finos: validan la entrada, llaman a `pauta-core` y
//! serializan el resultado. No contienen lógica de dominio.

#![deny(unsafe_code)]

mod commands;
mod media;
mod peaks;
mod state;
mod timecode_meta;
mod vlc;

#[cfg(any(target_os = "macos", target_os = "ios"))]
use tauri::Emitter;
use tauri::Manager;

use state::AppState;

/// Arranca la aplicación Tauri.
pub fn run() -> Result<(), Box<dyn std::error::Error>> {
    let app = tauri::Builder::default()
        .manage(AppState::default())
        .setup(|app| {
            if let Err(error) = vlc::initialize(app.handle()) {
                eprintln!("[PAU◉TA] no se pudo inicializar libVLC: {error}");
            }
            // Windows/Linux: abrir un archivo por doble clic llega como
            // argumento de línea de comandos. En macOS el evento `Opened`
            // completa la misma ruta más abajo.
            if let Some(path) = startup_file() {
                if let Ok(mut pending) = app.state::<AppState>().pending_open.lock() {
                    *pending = Some(path);
                }
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::system::app_info,
            commands::system::project_info,
            commands::timecode::timecode_parse,
            commands::timecode::timecode_format,
            commands::timecode::timecode_apply_offset,
            commands::timecode::timecode_resync,
            commands::script::script_parse,
            commands::script::script_resync,
            commands::script::script_revision_create,
            commands::script::script_revision_remove,
            commands::script::script_revision_pairs,
            commands::settings::settings_parse,
            commands::production::project_analyze,
            commands::production::agenda_plan,
            commands::production::dubcard_build,
            commands::project::project_save_dialog,
            commands::project::project_open_dialog,
            commands::project::script_open_dialog,
            commands::project::script_load_path,
            commands::project::project_write,
            commands::project::project_read,
            commands::tools::breakdown_preview,
            commands::tools::text_tool,
            commands::tools::import_srt_dialog,
            commands::tools::import_docx_dialog,
            commands::tools::export_save,
            commands::series::series_cast_load,
            commands::series::series_cast_remember,
            commands::series::series_cast_list,
            commands::mr2x::mr2x_save_dialog,
            commands::mr2x::mr2x_open_dialog,
            commands::mr2x::mr2x_save,
            commands::mr2x::mr2x_load,
            commands::mr2x::mr2x_is_project,
            commands::legacy::legacy_open_dialog,
            commands::legacy::legacy_open_path,
            commands::legacy::legacy_save_dialog,
            commands::legacy::legacy_save_path,
            commands::legacy::legacy_project_save,
            commands::cnv::cnv_import_dialog,
            media::media_status,
            media::media_pick_file,
            media::media_probe_metadata,
            media::media_open,
            media::media_close,
            media::media_state,
            media::media_play_pause,
            media::media_seek_time,
            media::media_seek_position,
            media::media_set_rate,
            media::media_set_volume,
            media::media_set_mute,
            media::media_audio_tracks,
            media::media_set_audio_track,
            media::media_channel,
            media::media_set_channel,
            media::media_set_channel_flags,
            media::media_frame,
            commands::system::take_pending_open,
            peaks::media_peaks,
        ])
        .build(tauri::generate_context!())?;
    app.run(|_app_handle, _event| {
        // `RunEvent::Opened` solo existe en macOS/iOS. En Windows y Linux la
        // apertura por doble clic se resuelve con `startup_file()`.
        #[cfg(any(target_os = "macos", target_os = "ios"))]
        {
            if let tauri::RunEvent::Opened { urls } = _event {
                for url in urls {
                    if let Ok(path) = url.to_file_path() {
                        if let Ok(mut pending) =
                            _app_handle.state::<AppState>().pending_open.lock()
                        {
                            *pending = Some(path.clone());
                        }
                        let _ = _app_handle
                            .emit("pauta:open-path", path.to_string_lossy().into_owned());
                    }
                }
            }
        }
    });
    Ok(())
}

fn startup_file() -> Option<std::path::PathBuf> {
    std::env::args().skip(1).find_map(|argument| {
        let path = std::path::PathBuf::from(&argument);
        let extension = path
            .extension()
            .and_then(|value| value.to_str())
            .unwrap_or_default()
            .to_ascii_lowercase();
        matches!(extension.as_str(), "pta" | "mr2x" | "mr2" | "rtf" | "txt" | "srt")
            .then_some(path)
            .filter(|path| path.is_file())
    })
}
