//! Estado compartido de la aplicación.
//!
//! El documento y el proyecto autoritativos vivirán en Rust. Por ahora se
//! expone la ruta del proyecto abierto para que la UI pueda consultarla.

use std::path::PathBuf;
use std::sync::Mutex;

#[derive(Debug, Default)]
pub struct AppState {
    pub project_path: Mutex<Option<PathBuf>>,
    pub player: Mutex<Option<crate::media::MediaPlayer>>,
    pub pending_open: Mutex<Option<PathBuf>>,
}
