//! Entidades de producción: proyecto, reparto y totales por personaje.
//!
//! Es un modelo de lectura para el gráfico, el estadillo y las convocatorias.
//! El parser sigue siendo la fuente del texto; estas estructuras agregan el
//! estado de producción sin duplicar el documento.

use std::collections::BTreeMap;
use std::path::PathBuf;

use crate::timecode::Fps;

/// Cabecera y metadatos de un proyecto de doblaje.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Project {
    /// Título comercial o nombre del proyecto.
    pub title: String,
    /// Ayudante de dirección.
    pub assistant: Option<String>,
    /// Director de doblaje.
    pub director: Option<String>,
    /// Ajustador.
    pub adjuster: Option<String>,
    /// Traductor.
    pub translator: Option<String>,
    /// Mezclador.
    pub mixer: Option<String>,
    /// Framerate de trabajo.
    pub fps: Fps,
    /// `true` si el proyecto usa drop-frame.
    pub drop_frame: bool,
    /// Texto asociado.
    pub text_path: Option<PathBuf>,
    /// Vídeo asociado.
    pub video_path: Option<PathBuf>,
}

impl Project {
    /// Proyecto vacío con los valores por defecto de MR2 (25 fps, no drop).
    pub fn new(title: impl Into<String>) -> Self {
        Self {
            title: title.into(),
            assistant: None,
            director: None,
            adjuster: None,
            translator: None,
            mixer: None,
            fps: Fps::FPS_25,
            drop_frame: false,
            text_path: None,
            video_path: None,
        }
    }
}

/// Fila de reparto para un personaje.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CastMember {
    /// Nombre exacto del personaje.
    pub character: String,
    /// Actor asignado, si lo hay.
    pub actor: Option<String>,
    /// Takes totales del personaje.
    pub takes: u32,
    /// Takes pendientes de grabar.
    pub pending: u32,
    /// Color del gráfico.
    pub color: Option<String>,
    /// `true` si el personaje se trata como subtítulo.
    pub is_subtitle: bool,
}

impl CastMember {
    /// Takes ya grabados (nunca negativo).
    pub fn recorded(&self) -> u32 {
        self.takes.saturating_sub(self.pending)
    }

    /// `true` si el personaje tiene trabajo pendiente.
    pub fn has_pending(&self) -> bool {
        self.pending > 0
    }
}

/// Resumen agregado del proyecto para la barra de estado y el dashboard.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct ProductionSummary {
    /// Takes totales de todas las cabeceras.
    pub takes: u32,
    /// Takes efectivos según la política de revisión.
    pub effective: u32,
    /// Número de revisiones.
    pub revisions: u32,
    /// Takes sin TC.
    pub missing_timecode: u32,
    /// Personajes distintos.
    pub characters: u32,
}

/// Índice de reparto: personaje → actor, color y estado de takes.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct CastIndex {
    members: BTreeMap<String, CastMember>,
}

impl CastIndex {
    /// Índice vacío.
    pub fn new() -> Self {
        Self::default()
    }

    /// Construye el índice a partir de una lista de reparto.
    pub fn from_members(members: impl IntoIterator<Item = CastMember>) -> Self {
        let mut index = Self::new();
        for member in members {
            index.insert(member);
        }
        index
    }

    /// Inserta o reemplaza un personaje.
    pub fn insert(&mut self, member: CastMember) -> Option<CastMember> {
        self.members.insert(member.character.clone(), member)
    }

    /// Devuelve la fila de un personaje.
    pub fn get(&self, character: &str) -> Option<&CastMember> {
        self.members.get(character)
    }

    /// Actor asignado a un personaje.
    pub fn actor_for(&self, character: &str) -> Option<&str> {
        self.get(character).and_then(|member| member.actor.as_deref())
    }

    /// Color asignado a un personaje.
    pub fn color_for(&self, character: &str) -> Option<&str> {
        self.get(character).and_then(|member| member.color.as_deref())
    }

    /// Número de personajes.
    pub fn len(&self) -> usize {
        self.members.len()
    }

    /// `true` si no hay personajes.
    pub fn is_empty(&self) -> bool {
        self.members.is_empty()
    }

    /// Itera las filas en orden de personaje.
    pub fn values(&self) -> impl Iterator<Item = &CastMember> {
        self.members.values()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn new_project_uses_mr2_defaults() {
        let project = Project::new("DEMO");
        assert_eq!(project.fps, Fps::FPS_25);
        assert!(!project.drop_frame);
        assert_eq!(project.title, "DEMO");
    }

    #[test]
    fn cast_member_tracks_recorded_and_pending() {
        let member = CastMember {
            character: "MARTA".into(),
            actor: Some("Eva".into()),
            takes: 24,
            pending: 2,
            color: None,
            is_subtitle: false,
        };
        assert_eq!(member.recorded(), 22);
        assert!(member.has_pending());
    }

    #[test]
    fn recorded_saturates_at_zero() {
        let member = CastMember {
            character: "MARTA".into(),
            actor: None,
            takes: 1,
            pending: 5,
            color: None,
            is_subtitle: false,
        };
        assert_eq!(member.recorded(), 0);
    }

    #[test]
    fn cast_index_resolves_actor_and_color() {
        let index = CastIndex::from_members([CastMember {
            character: "MARTA".into(),
            actor: Some("Eva".into()),
            takes: 10,
            pending: 1,
            color: Some("#ff0000".into()),
            is_subtitle: false,
        }]);
        assert_eq!(index.len(), 1);
        assert_eq!(index.actor_for("MARTA"), Some("Eva"));
        assert_eq!(index.color_for("MARTA"), Some("#ff0000"));
        assert_eq!(index.actor_for("JACK"), None);
        assert!(!index.is_empty());
    }
}
