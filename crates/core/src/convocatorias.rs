//! Agenda y convocatorias (SPEC.md §5).
//!
//! Reglas conservadas de MR2: los takes restantes del proyecto disminuyen al
//! asignar actores; un actor no puede estar en dos convocatorias activas; la
//! hora de fin se estima con los takes por hora.

use std::collections::BTreeMap;

use thiserror::Error;

/// Turno de la convocatoria.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Shift {
    /// Mañana.
    Morning,
    /// Tarde.
    Afternoon,
}

impl Shift {
    /// Etiqueta legacy.
    pub fn label(self) -> &'static str {
        match self {
            Shift::Morning => "Mañana",
            Shift::Afternoon => "Tarde",
        }
    }
}

/// Asignación de un actor a una convocatoria.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Assignment {
    /// Actor.
    pub actor: String,
    /// Personajes del actor incluidos en la asignación.
    pub characters: Vec<String>,
    /// Takes asignados.
    pub takes: u32,
    /// Hora de inicio en minutos desde medianoche.
    pub start_minute: u32,
    /// Rendimiento estimado (takes por hora).
    pub takes_per_hour: u32,
}

impl Assignment {
    /// Hora de fin estimada en minutos, o `None` si el rendimiento es 0.
    pub fn end_minute(&self) -> Option<u32> {
        estimated_end_minutes(self.start_minute, self.takes, self.takes_per_hour)
    }
}

/// Convocatoria de sala.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Convocatoria {
    /// Fecha ISO (`AAAA-MM-DD`).
    pub date: String,
    /// Turno.
    pub shift: Shift,
    /// Sala.
    pub room: String,
    /// Técnico.
    pub technician: String,
    /// Asignaciones.
    pub assignments: Vec<Assignment>,
}

impl Convocatoria {
    /// Total de takes asignados.
    pub fn total_takes(&self) -> u32 {
        self.assignments.iter().map(|item| item.takes).sum()
    }

    /// Takes que quedan del proyecto tras esta convocatoria.
    pub fn remaining_takes(&self, project_total: u32) -> u32 {
        project_total.saturating_sub(self.total_takes())
    }

    /// `true` si el actor ya está asignado en esta convocatoria.
    pub fn contains_actor(&self, actor: &str) -> bool {
        self.assignments.iter().any(|item| item.actor == actor)
    }

    /// Hora de fin de la última asignación, si todas tienen rendimiento válido.
    pub fn end_minute(&self) -> Option<u32> {
        self.assignments.iter().filter_map(Assignment::end_minute).max()
    }
}

/// Calcula la hora de fin sumando la duración estimada en minutos.
pub fn estimated_end_minutes(start_minute: u32, takes: u32, takes_per_hour: u32) -> Option<u32> {
    if takes_per_hour == 0 {
        return None;
    }
    let minutes = (u64::from(takes) * 60 + u64::from(takes_per_hour) - 1) / u64::from(takes_per_hour);
    let end = u64::from(start_minute).saturating_add(minutes);
    Some(end.min(u64::from(u32::MAX)) as u32)
}

/// Error de la agenda.
#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum AgendaError {
    /// La convocatoria no existe.
    #[error("la convocatoria {index} no existe")]
    InvalidIndex {
        /// Índice solicitado.
        index: usize,
    },
    /// El actor ya está asignado en otra convocatoria.
    #[error("el actor {actor} ya está asignado en {date} · {room}")]
    ActorAlreadyAssigned {
        /// Actor.
        actor: String,
        /// Índice de la otra convocatoria.
        other: usize,
        /// Fecha de la otra convocatoria.
        date: String,
        /// Sala de la otra convocatoria.
        room: String,
    },
}

/// Conflicto detectado entre dos convocatorias.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AgendaConflict {
    /// Actor duplicado.
    pub actor: String,
    /// Primera convocatoria.
    pub first: usize,
    /// Segunda convocatoria.
    pub second: usize,
}

/// Agenda completa de convocatorias.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct Agenda {
    /// Convocatorias en orden de creación.
    pub convocatorias: Vec<Convocatoria>,
}

impl Agenda {
    /// Añade una convocatoria y devuelve su índice.
    pub fn add(&mut self, convocatoria: Convocatoria) -> usize {
        self.convocatorias.push(convocatoria);
        self.convocatorias.len() - 1
    }

    /// Número de convocatorias.
    pub fn len(&self) -> usize {
        self.convocatorias.len()
    }

    /// `true` si no hay convocatorias.
    pub fn is_empty(&self) -> bool {
        self.convocatorias.is_empty()
    }

    /// Obtiene una convocatoria por índice.
    pub fn get(&self, index: usize) -> Option<&Convocatoria> {
        self.convocatorias.get(index)
    }

    /// Asigna un actor a una convocatoria validando conflictos.
    pub fn assign(&mut self, index: usize, assignment: Assignment) -> Result<(), AgendaError> {
        let actor = assignment.actor.clone();
        let current = self
            .convocatorias
            .get(index)
            .ok_or(AgendaError::InvalidIndex { index })?;

        if current.contains_actor(&actor) {
            return Err(AgendaError::ActorAlreadyAssigned {
                actor,
                other: index,
                date: current.date.clone(),
                room: current.room.clone(),
            });
        }
        for (other, convocatoria) in self.convocatorias.iter().enumerate() {
            if other != index && convocatoria.contains_actor(&actor) {
                return Err(AgendaError::ActorAlreadyAssigned {
                    actor,
                    other,
                    date: convocatoria.date.clone(),
                    room: convocatoria.room.clone(),
                });
            }
        }

        let current = self
            .convocatorias
            .get_mut(index)
            .ok_or(AgendaError::InvalidIndex { index })?;
        current.assignments.push(assignment);
        Ok(())
    }

    /// Takes asignados en toda la agenda.
    pub fn total_takes(&self) -> u32 {
        self.convocatorias
            .iter()
            .map(Convocatoria::total_takes)
            .sum()
    }

    /// Takes que quedan del proyecto.
    pub fn remaining_takes(&self, project_total: u32) -> u32 {
        project_total.saturating_sub(self.total_takes())
    }

    /// Detecta actores presentes en más de una convocatoria.
    pub fn conflicts(&self) -> Vec<AgendaConflict> {
        let mut seen: BTreeMap<String, usize> = BTreeMap::new();
        let mut conflicts = Vec::new();
        for (index, convocatoria) in self.convocatorias.iter().enumerate() {
            for assignment in &convocatoria.assignments {
                match seen.get(&assignment.actor) {
                    Some(first) => conflicts.push(AgendaConflict {
                        actor: assignment.actor.clone(),
                        first: *first,
                        second: index,
                    }),
                    None => {
                        seen.insert(assignment.actor.clone(), index);
                    }
                }
            }
        }
        conflicts
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn estimates_end_rounding_up() {
        assert_eq!(estimated_end_minutes(8 * 60 + 30, 24, 15), Some(10 * 60 + 6));
        assert_eq!(estimated_end_minutes(0, 1, 60), Some(1));
        assert_eq!(estimated_end_minutes(0, 1, 0), None);
    }

    #[test]
    fn computes_remaining_takes_without_underflow() {
        let convocatoria = Convocatoria {
            date: "2026-08-06".into(),
            shift: Shift::Morning,
            room: "Sala 1".into(),
            technician: "Nico".into(),
            assignments: vec![Assignment {
                actor: "Ana".into(),
                characters: vec!["NATALIE".into()],
                takes: 24,
                start_minute: 8 * 60 + 30,
                takes_per_hour: 15,
            }],
        };
        assert_eq!(convocatoria.total_takes(), 24);
        assert_eq!(convocatoria.remaining_takes(100), 76);
        assert_eq!(convocatoria.remaining_takes(10), 0);
        assert!(convocatoria.contains_actor("Ana"));
        assert!(!convocatoria.contains_actor("Eva"));
    }

    #[test]
    fn shift_labels_match_legacy_ui() {
        assert_eq!(Shift::Morning.label(), "Mañana");
        assert_eq!(Shift::Afternoon.label(), "Tarde");
    }

    fn convocatoria(date: &str, room: &str) -> Convocatoria {
        Convocatoria {
            date: date.to_owned(),
            shift: Shift::Morning,
            room: room.to_owned(),
            technician: "Nico".into(),
            assignments: Vec::new(),
        }
    }

    fn assignment(actor: &str, takes: u32) -> Assignment {
        Assignment {
            actor: actor.to_owned(),
            characters: vec!["PERSONAJE".into()],
            takes,
            start_minute: 8 * 60,
            takes_per_hour: 15,
        }
    }

    #[test]
    fn agenda_rejects_actor_in_another_convocation() {
        let mut agenda = Agenda::default();
        let first = agenda.add(convocatoria("2026-08-06", "Sala 1"));
        let second = agenda.add(convocatoria("2026-08-07", "Sala 2"));

        assert!(agenda.assign(first, assignment("Ana", 24)).is_ok());
        let error = agenda.assign(second, assignment("Ana", 10));
        assert!(matches!(
            error,
            Err(AgendaError::ActorAlreadyAssigned { other, .. }) if other == first
        ));
        assert!(agenda.assign(second, assignment("Luis", 10)).is_ok());
        assert_eq!(agenda.total_takes(), 34);
        assert_eq!(agenda.remaining_takes(100), 66);
        assert_eq!(agenda.remaining_takes(10), 0);
        assert!(agenda.conflicts().is_empty());
    }

    #[test]
    fn agenda_detects_manual_duplicate_assignments() {
        let mut agenda = Agenda::default();
        let first = agenda.add(convocatoria("2026-08-06", "Sala 1"));
        let second = agenda.add(convocatoria("2026-08-07", "Sala 2"));
        agenda.convocatorias[first].assignments.push(assignment("Ana", 24));
        agenda.convocatorias[second].assignments.push(assignment("Ana", 10));

        let conflicts = agenda.conflicts();
        assert_eq!(conflicts.len(), 1);
        assert_eq!(conflicts[0].actor, "Ana");
        assert_eq!(conflicts[0].first, first);
        assert_eq!(conflicts[0].second, second);
    }

    #[test]
    fn agenda_rejects_invalid_index() {
        let mut agenda = Agenda::default();
        assert!(matches!(
            agenda.assign(0, assignment("Ana", 1)),
            Err(AgendaError::InvalidIndex { index: 0 })
        ));
    }
}
