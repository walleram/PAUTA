//! Reglas de selección de la DubCard (SPEC.md §6).
//!
//! La ficha muestra entre 4 y 10 actores, ordenados de mayor a menor por número
//! de takes. El logo y la composición visual viven en `exporter`.

use thiserror::Error;

use crate::production::Project;

/// Mínimo de actores de una DubCard.
pub const MIN_ACTORS: usize = 4;
/// Máximo de actores de una DubCard.
pub const MAX_ACTORS: usize = 10;

/// Error de selección de actores.
#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum DubCardError {
    /// No hay actores suficientes para una ficha válida.
    #[error("la DubCard necesita al menos 4 actores; hay {found}")]
    NotEnoughActors {
        /// Actores disponibles.
        found: usize,
    },
}

/// Actor resumido para la ficha.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DubCardActor {
    /// Nombre del actor.
    pub actor: String,
    /// Takes totales del actor.
    pub takes: u32,
    /// Personajes que interpreta.
    pub characters: Vec<String>,
}

/// Ordena por takes descendente y recorta a los actores visibles.
pub fn select_actors(mut actors: Vec<DubCardActor>) -> Result<Vec<DubCardActor>, DubCardError> {
    if actors.len() < MIN_ACTORS {
        return Err(DubCardError::NotEnoughActors { found: actors.len() });
    }
    actors.sort_by(|left, right| {
        right
            .takes
            .cmp(&left.takes)
            .then_with(|| left.actor.cmp(&right.actor))
    });
    actors.truncate(MAX_ACTORS);
    Ok(actors)
}

/// Ficha completa lista para el exportador.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DubCard {
    /// Título de la obra.
    pub title: String,
    /// Actores visibles (4-10, ordenados por takes).
    pub actors: Vec<DubCardActor>,
    /// Director de doblaje.
    pub director: Option<String>,
    /// Traductor.
    pub translator: Option<String>,
    /// Mezclador.
    pub mixer: Option<String>,
    /// Ayudante.
    pub assistant: Option<String>,
    /// Ruta o nombre del logo (560×160).
    pub logo: Option<String>,
}

impl DubCard {
    /// Crea una ficha con título y actores, sin equipo técnico.
    pub fn new(title: impl Into<String>, actors: Vec<DubCardActor>) -> Result<Self, DubCardError> {
        Ok(Self {
            title: title.into(),
            actors: select_actors(actors)?,
            director: None,
            translator: None,
            mixer: None,
            assistant: None,
            logo: None,
        })
    }

    /// Crea una ficha tomando el título y el equipo del proyecto.
    pub fn from_project(project: &Project, actors: Vec<DubCardActor>) -> Result<Self, DubCardError> {
        Ok(Self {
            title: project.title.clone(),
            actors: select_actors(actors)?,
            director: project.director.clone(),
            translator: project.translator.clone(),
            mixer: project.mixer.clone(),
            assistant: project.assistant.clone(),
            logo: None,
        })
    }

    /// Número de actores de la ficha.
    pub fn actor_count(&self) -> usize {
        self.actors.len()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn actor(name: &str, takes: u32) -> DubCardActor {
        DubCardActor {
            actor: name.to_owned(),
            takes,
            characters: Vec::new(),
        }
    }

    #[test]
    fn requires_four_actors() {
        assert_eq!(
            select_actors(vec![actor("A", 1), actor("B", 2), actor("C", 3)]),
            Err(DubCardError::NotEnoughActors { found: 3 })
        );
    }

    #[test]
    fn sorts_by_takes_descending_and_caps_at_ten() {
        let actors: Vec<DubCardActor> = (0..12).map(|index| actor(&format!("A{index}"), index)).collect();
        let selected = select_actors(actors);
        assert!(selected.is_ok());
        if let Ok(selected) = selected {
            assert_eq!(selected.len(), MAX_ACTORS);
            assert_eq!(selected.first().map(|item| item.takes), Some(11));
            assert_eq!(selected.last().map(|item| item.takes), Some(2));
        }
    }

    #[test]
    fn breaks_ties_by_name() {
        let selected = select_actors(vec![actor("Zoe", 10), actor("Ana", 10), actor("Luis", 10), actor("Eva", 10)]);
        assert!(selected.is_ok());
        if let Ok(selected) = selected {
            let names: Vec<&str> = selected.iter().map(|item| item.actor.as_str()).collect();
            assert_eq!(names, vec!["Ana", "Eva", "Luis", "Zoe"]);
        }
    }

    #[test]
    fn builds_card_from_project_and_actors() {
        let mut project = Project::new("ASESINATO EN MANHATTAN");
        project.director = Some("Nico".into());
        project.translator = Some("Elena".into());
        project.mixer = Some("Jorge".into());
        project.assistant = Some("Marta".into());

        let card = DubCard::from_project(
            &project,
            vec![actor("Ana", 24), actor("Jorge", 18), actor("Pedro", 16), actor("Eva", 14)],
        );
        assert!(card.is_ok());
        if let Ok(card) = card {
            assert_eq!(card.title, "ASESINATO EN MANHATTAN");
            assert_eq!(card.actor_count(), 4);
            assert_eq!(card.actors[0].actor, "Ana");
            assert_eq!(card.director.as_deref(), Some("Nico"));
            assert_eq!(card.logo, None);
        }
    }

    #[test]
    fn new_card_requires_minimum_actors() {
        assert!(DubCard::new("DEMO", vec![actor("A", 1), actor("B", 2)]).is_err());
    }
}
