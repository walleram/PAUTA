//! Contrato de búsqueda (SPEC.md §9.3).
//!
//! La indexación FTS5 vive en la capa de aplicación; este módulo define la
//! consulta tipada para que la UI no envíe cadenas ambiguas.

/// Filtro estructurado de búsqueda.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum SearchFilter {
    /// Personaje exacto o parcial.
    Character(String),
    /// Actor.
    Actor(String),
    /// Número o clave de take (`14A`).
    Take(String),
    /// Timecode (`01:12:30:12`).
    Timecode(String),
    /// Marca de sincronía (`ON`, `BESO`…).
    Mark(String),
    /// Color del gráfico.
    Color(String),
}

/// Consulta de búsqueda instantánea.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct SearchQuery {
    /// Texto libre.
    pub text: String,
    /// Filtros estructurados.
    pub filters: Vec<SearchFilter>,
    /// Si es `true`, no se ignoran acentos ni mayúsculas.
    pub exact: bool,
    /// Máximo de resultados.
    pub limit: usize,
}

impl SearchQuery {
    /// Límite efectivo, con el valor por defecto de 50.
    pub fn effective_limit(&self) -> usize {
        if self.limit == 0 {
            50
        } else {
            self.limit.min(500)
        }
    }

    /// `true` si no hay texto ni filtros.
    pub fn is_empty(&self) -> bool {
        self.text.trim().is_empty() && self.filters.is_empty()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn default_limit_and_empty_state() {
        let query = SearchQuery::default();
        assert_eq!(query.effective_limit(), 50);
        assert!(query.is_empty());
    }

    #[test]
    fn limit_is_bounded() {
        let query = SearchQuery {
            limit: 10_000,
            ..SearchQuery::default()
        };
        assert_eq!(query.effective_limit(), 500);
    }

    #[test]
    fn filters_make_query_non_empty() {
        let query = SearchQuery {
            filters: vec![SearchFilter::Character("MARTA".into())],
            ..SearchQuery::default()
        };
        assert!(!query.is_empty());
    }
}
