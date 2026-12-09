//! Tokenizador posicional compartido por `settings`, bancos y `macros`.
//!
//! El formato legacy no tiene claves: es una secuencia de valores separados por
//! CRLF. Un valor puede ser:
//!
//! - una cadena entre comillas dobles, que puede contener CRLF (lista de
//!   subtítulos del slot 34);
//! - un entero sin comillas;
//! - un booleano `#TRUE#` / `#FALSE#` con o sin comillas;
//! - una cadena vacía `""`.
//!
//! Se conserva el texto crudo de cada valor para que guardar sin editar
//! reproduzca el archivo original byte a byte.

use thiserror::Error;

/// Tipo observado de un valor legacy.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ValueKind {
    /// Cadena entrecomillada no vacía.
    QuotedString,
    /// Cadena vacía `""`.
    EmptyString,
    /// Valor booleano `#TRUE#` / `#FALSE#`.
    Boolean,
    /// Entero sin comillas.
    Integer,
    /// Texto sin comillas que no es entero ni booleano.
    Unquoted,
}

/// Un valor tal como aparece en el archivo.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RawValue {
    /// Texto crudo, incluidas comillas y saltos internos.
    pub raw: String,
    /// Contenido sin las comillas exteriores y sin recortar.
    pub text: String,
    /// `true` si el valor estaba entre comillas dobles.
    pub quoted: bool,
}

impl RawValue {
    /// Clasifica el valor.
    pub fn kind(&self) -> ValueKind {
        if self.quoted {
            if self.text.is_empty() {
                ValueKind::EmptyString
            } else {
                ValueKind::QuotedString
            }
        } else if self.is_boolean_text() {
            ValueKind::Boolean
        } else if self.text.is_empty() {
            ValueKind::EmptyString
        } else if self.text.parse::<i64>().is_ok() {
            ValueKind::Integer
        } else {
            ValueKind::Unquoted
        }
    }

    /// Interpreta el valor como entero.
    pub fn as_i64(&self) -> Option<i64> {
        self.text.trim().parse::<i64>().ok()
    }

    /// Interpreta el valor como booleano legacy.
    pub fn as_bool(&self) -> Option<bool> {
        match self.text.trim().to_ascii_uppercase().as_str() {
            "#TRUE#" | "TRUE" | "1" => Some(true),
            "#FALSE#" | "FALSE" | "0" => Some(false),
            _ => None,
        }
    }

    /// Texto recortado para comparaciones.
    pub fn trimmed(&self) -> &str {
        self.text.trim()
    }

    fn is_boolean_text(&self) -> bool {
        matches!(
            self.text.trim().to_ascii_uppercase().as_str(),
            "#TRUE#" | "#FALSE#" | "TRUE" | "FALSE"
        )
    }
}

/// Resultado de tokenizar un archivo posicional.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Tokenized {
    /// Valores en orden.
    pub values: Vec<RawValue>,
    /// Salto de línea dominante (`\r\n` o `\n`).
    pub newline: String,
    /// `true` si el archivo termina con salto de línea.
    pub trailing_newline: bool,
}

impl Tokenized {
    /// Reconstruye el texto original a partir de los tokens.
    ///
    /// Se conserva como utilidad pública interna y se usa en las pruebas de
    /// round-trip del tokenizador.
    #[allow(dead_code)]
    pub fn to_text(&self) -> String {
        let mut out = String::new();
        for (index, value) in self.values.iter().enumerate() {
            if index > 0 {
                out.push_str(&self.newline);
            }
            out.push_str(&value.raw);
        }
        if self.trailing_newline && !self.values.is_empty() {
            out.push_str(&self.newline);
        }
        out
    }
}

/// Error de tokenización.
#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum TokenizeError {
    /// Una cadena entrecomillada no se cerró.
    #[error("valor entrecomillado sin cerrar en la posición {index}")]
    UnterminatedString {
        /// Índice 0-based del valor.
        index: usize,
    },
}

/// Detecta el salto de línea dominante.
pub fn detect_newline(input: &str) -> String {
    match input.find('\n') {
        Some(index) if index > 0 && input.as_bytes()[index - 1] == b'\r' => "\r\n".to_owned(),
        Some(_) => "\n".to_owned(),
        None => "\r\n".to_owned(),
    }
}

/// Tokeniza un archivo de valores posicionales.
pub fn tokenize(input: &str) -> Result<Tokenized, TokenizeError> {
    let bytes = input.as_bytes();
    let newline = detect_newline(input);
    let mut values = Vec::new();
    let mut index = 0usize;

    while index < bytes.len() {
        while index < bytes.len() && matches!(bytes[index], b'\r' | b'\n') {
            index += 1;
        }
        if index >= bytes.len() {
            break;
        }
        let start = index;
        if bytes[index] == b'"' {
            index += 1;
            let content_start = index;
            while index < bytes.len() && bytes[index] != b'"' {
                index += 1;
            }
            if index >= bytes.len() {
                return Err(TokenizeError::UnterminatedString {
                    index: values.len(),
                });
            }
            let text = input[content_start..index].to_owned();
            index += 1; // comilla de cierre
            let raw = input[start..index].to_owned();
            values.push(RawValue {
                raw,
                text,
                quoted: true,
            });
        } else {
            while index < bytes.len() && !matches!(bytes[index], b'\r' | b'\n') {
                index += 1;
            }
            let raw = input[start..index].to_owned();
            let text = raw.trim().to_owned();
            values.push(RawValue {
                raw,
                text,
                quoted: false,
            });
        }
    }

    Ok(Tokenized {
        values,
        newline,
        trailing_newline: input.ends_with('\n'),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tokenizes_scalars_and_quotes() {
        let input = "\"0\"\r\n\"5\"\r\n#TRUE#\r\n\"\"\r\nfoo\r\n";
        let tokenized = tokenize(input).expect("tokeniza");
        assert_eq!(tokenized.values.len(), 5);
        assert_eq!(tokenized.values[0].text, "0");
        assert!(tokenized.values[0].quoted);
        assert_eq!(tokenized.values[1].as_i64(), Some(5));
        assert_eq!(tokenized.values[2].as_bool(), Some(true));
        assert_eq!(tokenized.values[3].kind(), ValueKind::EmptyString);
        assert_eq!(tokenized.values[4].kind(), ValueKind::Unquoted);
        assert!(tokenized.trailing_newline);
        assert_eq!(tokenized.to_text(), input);
    }

    #[test]
    fn tokenizes_multiline_quoted_value() {
        let input = "\"lista\r\nde subtítulos\"\r\n0\r\n";
        let tokenized = tokenize(input).expect("tokeniza");
        assert_eq!(tokenized.values.len(), 2);
        assert_eq!(tokenized.values[0].text, "lista\r\nde subtítulos");
        assert_eq!(tokenized.to_text(), input);
    }

    #[test]
    fn detects_lf_and_crlf() {
        assert_eq!(detect_newline("a\r\nb\n"), "\r\n");
        assert_eq!(detect_newline("a\nb\n"), "\n");
        assert_eq!(detect_newline("sin salto"), "\r\n");
    }

    #[test]
    fn rejects_unterminated_string() {
        assert_eq!(
            tokenize("\"abierto\r\n0"),
            Err(TokenizeError::UnterminatedString { index: 0 })
        );
    }
}
