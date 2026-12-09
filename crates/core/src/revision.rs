//! Claves de take y revisiones (`14`, `14A`, `14B`).
//!
//! MR2 no documenta takes de revisión; PAU·TA los añade como extensión
//! retrocompatible (SPEC.md §9.10). Este módulo es deliberadamente puro: no
//! conoce el parser ni la base de datos, solo resuelve qué takes cuentan.

use std::fmt;
use std::str::FromStr;

use thiserror::Error;

/// Error al interpretar o generar una clave de take.
#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum RevisionError {
    /// La cadena no contiene una base numérica válida.
    #[error("clave de take inválida: {0}")]
    InvalidKey(String),
    /// El número base debe ser mayor que cero.
    #[error("el número base del take debe ser mayor que cero")]
    ZeroBase,
    /// El sufijo debe ser de 1 a 3 letras mayúsculas ASCII.
    #[error("sufijo de revisión inválido: {0}")]
    InvalidSuffix(String),
    /// Se agotaron las combinaciones de sufijo.
    #[error("no hay más revisiones disponibles para el take {0}")]
    Exhausted(u32),
}

/// Clave de un take: base numérica y sufijo de revisión opcional.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct TakeKey {
    base: u32,
    suffix: Option<String>,
}

impl TakeKey {
    /// Crea la clave de un take base (`14`).
    pub fn new(base: u32) -> Result<Self, RevisionError> {
        if base == 0 {
            return Err(RevisionError::ZeroBase);
        }
        Ok(Self { base, suffix: None })
    }

    /// Crea una revisión explícita (`14A`).
    pub fn revision(base: u32, suffix: &str) -> Result<Self, RevisionError> {
        let mut key = Self::new(base)?;
        key.suffix = Some(validate_suffix(suffix)?);
        Ok(key)
    }

    /// Interpreta `14`, `14A`, `14B` o `14AA`.
    pub fn parse(value: &str) -> Result<Self, RevisionError> {
        let value = value.trim();
        let split = value
            .char_indices()
            .find(|(_, character)| !character.is_ascii_digit())
            .map(|(index, _)| index)
            .unwrap_or(value.len());

        let (digits, suffix) = value.split_at(split);
        if digits.is_empty() {
            return Err(RevisionError::InvalidKey(value.to_owned()));
        }
        let base = digits
            .parse::<u32>()
            .map_err(|_| RevisionError::InvalidKey(value.to_owned()))?;
        let mut key = Self::new(base)?;
        if !suffix.is_empty() {
            key.suffix = Some(validate_suffix(suffix)?);
        }
        Ok(key)
    }

    /// Número base (`14` en `14A`).
    pub fn base(&self) -> u32 {
        self.base
    }

    /// Sufijo de revisión, si existe.
    pub fn suffix(&self) -> Option<&str> {
        self.suffix.as_deref()
    }

    /// `true` si la clave representa una revisión.
    pub fn is_revision(&self) -> bool {
        self.suffix.is_some()
    }

    /// Siguiente sufijo libre: `14` → `14A`, `14A` → `14B`, `14Z` → `14AA`.
    pub fn next_revision(&self) -> Result<Self, RevisionError> {
        let next = match self.suffix.as_deref() {
            None => "A".to_owned(),
            Some(current) => increment_suffix(current)?,
        };
        Self::revision(self.base, &next)
    }

    /// Representación canónica (`14A`).
    pub fn as_key(&self) -> String {
        match &self.suffix {
            Some(suffix) => format!("{}{suffix}", self.base),
            None => self.base.to_string(),
        }
    }
}

impl fmt::Display for TakeKey {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str(&self.as_key())
    }
}

impl FromStr for TakeKey {
    type Err = RevisionError;

    fn from_str(value: &str) -> Result<Self, Self::Err> {
        Self::parse(value)
    }
}

/// Política de cómputo cuando existen revisiones.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum RevisionPolicy {
    /// Solo la última revisión vigente (o el base si no hay revisión).
    #[default]
    Latest,
    /// Cada take base y cada revisión cuentan por separado.
    All,
    /// Solo el take base; las revisiones son metadatos.
    Base,
}

/// Devuelve los índices de `keys` que cuentan según la política.
///
/// El resultado conserva el orden del documento. En `Latest`, si hay varias
/// revisiones de una base, se elige la de mayor sufijo.
pub fn effective_indices(keys: &[TakeKey], policy: RevisionPolicy) -> Vec<usize> {
    match policy {
        RevisionPolicy::All => (0..keys.len()).collect(),
        RevisionPolicy::Base => keys
            .iter()
            .enumerate()
            .filter(|(_, key)| !key.is_revision())
            .map(|(index, _)| index)
            .collect(),
        RevisionPolicy::Latest => {
            let mut chosen: std::collections::BTreeMap<u32, (usize, usize, String)> =
                std::collections::BTreeMap::new();
            for (index, key) in keys.iter().enumerate() {
                let suffix = key.suffix().unwrap_or("").to_owned();
                let rank = (suffix.len(), suffix.clone());
                match chosen.get(&key.base()) {
                    Some((_, current_len, current_suffix))
                        if (rank.0, &rank.1) <= (*current_len, current_suffix) => {}
                    _ => {
                        chosen.insert(key.base(), (index, rank.0, rank.1));
                    }
                }
            }
            let mut indices: Vec<usize> = chosen.into_values().map(|(index, _, _)| index).collect();
            indices.sort_unstable();
            indices
        }
    }
}

fn validate_suffix(suffix: &str) -> Result<String, RevisionError> {
    if suffix.is_empty() || suffix.len() > 3 || !suffix.bytes().all(|byte| byte.is_ascii_uppercase()) {
        return Err(RevisionError::InvalidSuffix(suffix.to_owned()));
    }
    Ok(suffix.to_owned())
}

fn increment_suffix(suffix: &str) -> Result<String, RevisionError> {
    let mut bytes = suffix.as_bytes().to_vec();
    for index in (0..bytes.len()).rev() {
        if bytes[index] < b'Z' {
            bytes[index] += 1;
            return String::from_utf8(bytes).map_err(|_| RevisionError::InvalidSuffix(suffix.to_owned()));
        }
        bytes[index] = b'A';
    }
    if bytes.len() >= 3 {
        return Err(RevisionError::Exhausted(0));
    }
    bytes.insert(0, b'A');
    String::from_utf8(bytes).map_err(|_| RevisionError::InvalidSuffix(suffix.to_owned()))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn key(value: &str) -> Option<TakeKey> {
        TakeKey::parse(value).ok()
    }

    #[test]
    fn parses_base_and_revision_keys() {
        assert_eq!(key("14").map(|value| value.as_key()), Some("14".to_owned()));
        assert_eq!(key("14A").map(|value| value.as_key()), Some("14A".to_owned()));
        assert_eq!(key("14AA").map(|value| value.as_key()), Some("14AA".to_owned()));
    }

    #[test]
    fn rejects_invalid_keys() {
        assert!(TakeKey::parse("").is_err());
        assert!(TakeKey::parse("0").is_err());
        assert!(TakeKey::parse("14a").is_err());
        assert!(TakeKey::parse("14ABCD").is_err());
        assert!(TakeKey::parse("A14").is_err());
    }

    #[test]
    fn advances_revision_suffixes() {
        let base = TakeKey::new(14);
        assert!(base.is_ok());
        let base = match base {
            Ok(value) => value,
            Err(_) => return,
        };
        assert_eq!(base.next_revision().map(|value| value.as_key()), Ok("14A".to_owned()));
        let a = TakeKey::revision(14, "A");
        assert!(a.is_ok());
        if let Ok(a) = a {
            assert_eq!(a.next_revision().map(|value| value.as_key()), Ok("14B".to_owned()));
        }
        if let Ok(z) = TakeKey::revision(14, "Z") {
            assert_eq!(z.next_revision().map(|value| value.as_key()), Ok("14AA".to_owned()));
        }
    }

    #[test]
    fn resolves_latest_revision_per_base() {
        let keys: Vec<TakeKey> = ["14", "14A", "14B", "15", "15A"]
            .iter()
            .filter_map(|value| TakeKey::parse(value).ok())
            .collect();
        assert_eq!(effective_indices(&keys, RevisionPolicy::Latest), vec![2, 4]);
        assert_eq!(effective_indices(&keys, RevisionPolicy::Base), vec![0, 3]);
        assert_eq!(effective_indices(&keys, RevisionPolicy::All), vec![0, 1, 2, 3, 4]);
    }

    #[test]
    fn latest_without_revisions_keeps_base() {
        let keys: Vec<TakeKey> = ["1", "2", "3"]
            .iter()
            .filter_map(|value| TakeKey::parse(value).ok())
            .collect();
        assert_eq!(effective_indices(&keys, RevisionPolicy::Latest), vec![0, 1, 2]);
    }
}
