//! Error agregado del núcleo.
//!
//! Cada módulo conserva su error específico; este enum existe para la capa de
//! aplicación, que necesita un único tipo al cruzar fronteras IPC.

use thiserror::Error;

use crate::breakdown::BreakdownError;
use crate::convocatorias::AgendaError;
use crate::dubcard::DubCardError;
use crate::legacy_files::LegacyFileError;
use crate::parser::ScriptError;
use crate::revision::RevisionError;
use crate::settings::SettingsError;
use crate::timecode::TimecodeError;

/// Error de dominio de PAU·TA.
#[derive(Debug, Error)]
pub enum CoreError {
    /// Error de timecode.
    #[error(transparent)]
    Timecode(#[from] TimecodeError),
    /// Error de guion.
    #[error(transparent)]
    Script(#[from] ScriptError),
    /// Error de configuración.
    #[error(transparent)]
    Settings(#[from] SettingsError),
    /// Error de archivo legacy.
    #[error(transparent)]
    Legacy(#[from] LegacyFileError),
    /// Error de revisión.
    #[error(transparent)]
    Revision(#[from] RevisionError),
    /// Error de pautado.
    #[error(transparent)]
    Breakdown(#[from] BreakdownError),
    /// Error de DubCard.
    #[error(transparent)]
    DubCard(#[from] DubCardError),
    /// Error de agenda.
    #[error(transparent)]
    Agenda(#[from] AgendaError),
}
