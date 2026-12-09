//! Exportador RTF legacy (`.rtf`) para abrir el guion en Word/WordPad.

use crate::parser::{Script, ScriptLineKind};

/// Convierte el guion completo a RTF.
///
/// Las líneas de personaje se escriben con el nombre en negrita y el texto
/// normal; los tabuladores se conservan como `\tab` y los acentos se emiten
/// como escapes Unicode para no depender de la página de códigos.
pub fn export_rtf(script: &Script) -> String {
    let mut body = String::new();
    for line in &script.document.lines {
        match &line.kind {
            ScriptLineKind::Character(character) => {
                body.push_str(&format!(
                    "{{\\b {}}}\\tab {}\\par\n",
                    escape_rtf(&character.name),
                    escape_rtf(&character.text)
                ));
            }
            ScriptLineKind::TakeHeader(header) => {
                body.push_str(&format!("\\pard\\b TAKE #{}\\b0\\par\n", header.key()));
            }
            ScriptLineKind::Timecode(timecode) => {
                body.push_str(&format!("{}\\par\n", escape_rtf(&timecode.raw.text)));
            }
            _ => {
                if line.raw.is_empty() {
                    body.push_str("\\par\n");
                } else {
                    body.push_str(&format!("{}\\par\n", escape_rtf(&line.raw)));
                }
            }
        }
    }
    format!(
        "{{\\rtf1\\ansi\\ansicpg1252\\deff0{{\\fonttbl{{\\f0\\fmodern Courier New;}}}}\\f0\\fs24 {}}}",
        body
    )
}

fn escape_rtf(text: &str) -> String {
    let mut output = String::with_capacity(text.len() + 16);
    for character in text.chars() {
        match character {
            '\\' => output.push_str("\\\\"),
            '{' => output.push_str("\\{"),
            '}' => output.push_str("\\}"),
            '\t' => output.push_str("\\tab "),
            '\n' => output.push_str("\\line "),
            character if (character as u32) < 0x80 => output.push(character),
            character => {
                let value = character as i32;
                let signed = if value > 32_767 { value - 65_536 } else { value };
                output.push_str(&format!("\\u{signed}?"));
            }
        }
    }
    output
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::parser::{parse_script, ParseOptions};

    #[test]
    fn exports_header_character_and_accents() {
        let script = parse_script(
            "TAKE #1\r\n00:00:10\r\n*MARTA*\tHola, ¿qué tal?\r\n",
            &ParseOptions::default(),
        );
        let rtf = export_rtf(&script);
        assert!(rtf.starts_with("{\\rtf1"));
        assert!(rtf.contains("TAKE #1"));
        assert!(rtf.contains("{\\b MARTA}\\tab "));
        assert!(rtf.contains("\\u191?"));
        assert!(rtf.contains("\\u233?"));
    }
}
