//! Importador Word OOXML (`.docx`) (SPEC.md §9.8.2).
//!
//! Lee `word/document.xml` y `word/styles.xml` directamente del ZIP, sin Word
//! instalado. Las protecciones básicas son:
//! - límite de tamaño descomprimido (anti zip-bomb),
//! - XML sin entidades externas (quick-xml no resuelve DTD/XXE),
//! - nunca se interpreta una imagen ni un objeto incrustado.

use std::collections::BTreeMap;
use std::io::{Cursor, Read};

use quick_xml::events::Event;
use quick_xml::Reader;
use thiserror::Error;
use zip::ZipArchive;

/// Error del importador DOCX.
#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum DocxImportError {
    /// ZIP ilegible o corrupto.
    #[error("DOCX ilegible: {0}")]
    Zip(String),
    /// XML inválido.
    #[error("XML inválido: {0}")]
    Xml(String),
    /// Falta `word/document.xml`.
    #[error("el DOCX no contiene word/document.xml")]
    MissingDocument,
    /// Archivo demasiado grande.
    #[error("el DOCX supera el límite de tamaño permitido")]
    TooLarge,
    /// No hay párrafos de texto.
    #[error("el DOCX no contiene texto importable")]
    Empty,
}

/// Opciones de detección de personajes.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DocxImportOptions {
    /// Nombres de estilo que marcan personaje (comparación sin mayúsculas).
    pub character_styles: Vec<String>,
    /// Detecta personajes por negrita/mayúsculas y párrafo siguiente.
    pub detect_bold_uppercase: bool,
    /// Nombres conocidos de personajes (Actores.txt o reparto actual).
    pub known_characters: Vec<String>,
    /// Descarta párrafos vacíos.
    pub drop_empty: bool,
    /// Repara `PERSONAJE<TAB>Texto` sin asteriscos.
    pub repair_asterisks: bool,
    /// Tamaño máximo descomprimido en bytes.
    pub max_uncompressed_bytes: usize,
}

impl Default for DocxImportOptions {
    fn default() -> Self {
        Self {
            character_styles: vec![
                "personaje".to_owned(),
                "character".to_owned(),
                "speaker".to_owned(),
                "diálogo".to_owned(),
                "dialogo".to_owned(),
                "dialogue".to_owned(),
            ],
            detect_bold_uppercase: true,
            known_characters: Vec::new(),
            drop_empty: true,
            repair_asterisks: true,
            max_uncompressed_bytes: 250 * 1024 * 1024,
        }
    }
}

/// Párrafo intermedio del documento.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct DocxParagraph {
    /// Texto plano.
    pub text: String,
    /// Id/nombre de estilo.
    pub style: Option<String>,
    /// `true` si todo el párrafo iba en negrita.
    pub bold: bool,
    /// Celdas si el párrafo venía de una fila de tabla.
    pub table_cells: Vec<String>,
}

/// Resultado de importar un DOCX.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DocxImportResult {
    /// Texto MR2 resultante (CRLF).
    pub text: String,
    /// Párrafos leídos, para previsualización.
    pub paragraphs: Vec<DocxParagraph>,
    /// Personajes detectados con recuento de intervenciones.
    pub characters: BTreeMap<String, usize>,
    /// Avisos.
    pub warnings: Vec<String>,
}

/// Importa un DOCX desde bytes.
pub fn import_docx_bytes(
    bytes: &[u8],
    options: &DocxImportOptions,
) -> Result<DocxImportResult, DocxImportError> {
    let mut archive = ZipArchive::new(Cursor::new(bytes))
        .map_err(|error| DocxImportError::Zip(error.to_string()))?;
    let mut total = 0usize;
    for index in 0..archive.len() {
        let file = archive
            .by_index(index)
            .map_err(|error| DocxImportError::Zip(error.to_string()))?;
        total = total.saturating_add(file.size() as usize);
        if total > options.max_uncompressed_bytes {
            return Err(DocxImportError::TooLarge);
        }
    }

    let document_xml = read_entry(&mut archive, "word/document.xml")?
        .ok_or(DocxImportError::MissingDocument)?;
    let styles_xml = read_entry(&mut archive, "word/styles.xml")?;
    let style_names = styles_xml
        .as_deref()
        .map(parse_style_names)
        .unwrap_or_default();
    let paragraphs = parse_document(&document_xml, &style_names)?;
    if paragraphs.is_empty() {
        return Err(DocxImportError::Empty);
    }
    Ok(build_result(paragraphs, options))
}

fn read_entry(
    archive: &mut ZipArchive<Cursor<&[u8]>>,
    name: &str,
) -> Result<Option<String>, DocxImportError> {
    let mut file = match archive.by_name(name) {
        Ok(file) => file,
        Err(zip::result::ZipError::FileNotFound) => return Ok(None),
        Err(error) => return Err(DocxImportError::Zip(error.to_string())),
    };
    let mut content = String::new();
    file.read_to_string(&mut content)
        .map_err(|error| DocxImportError::Zip(error.to_string()))?;
    Ok(Some(content))
}

#[derive(Debug, Clone, PartialEq, Eq, Default)]
struct ParagraphBuilder {
    text: String,
    style: Option<String>,
    bold: bool,
    in_paragraph: bool,
    in_paragraph_properties: bool,
    in_run_properties: bool,
    in_text: bool,
    style_value: Option<String>,
    sentence_bold: bool,
}

/// Parsea `word/document.xml`.
pub fn parse_document(
    xml: &str,
    style_names: &BTreeMap<String, String>,
) -> Result<Vec<DocxParagraph>, DocxImportError> {
    let mut reader = Reader::from_str(xml);
    let mut paragraphs: Vec<DocxParagraph> = Vec::new();
    let mut current = ParagraphBuilder::default();
    let mut in_table = false;
    let mut cells: Vec<String> = Vec::new();
    let mut current_cell: Option<String> = None;

    loop {
        let event = reader
            .read_event()
            .map_err(|error| DocxImportError::Xml(error.to_string()))?;
        match event {
            Event::Start(element) => {
                match local_name(element.name().as_ref()) {
                    "p" => {
                        current = ParagraphBuilder {
                            in_paragraph: true,
                            ..ParagraphBuilder::default()
                        };
                    }
                    "pPr" => current.in_paragraph_properties = true,
                    "rPr" => current.in_run_properties = true,
                    "pStyle" => {
                        if let Some(value) = attribute(&element, b"val") {
                            current.style_value = Some(value);
                        }
                    }
                    "b" if current.in_run_properties => current.sentence_bold = true,
                    "t" => current.in_text = true,
                    "tab" if current.in_paragraph => {
                        current.text.push('\t');
                    }
                    "br" if current.in_paragraph => {
                        current.text.push('\n');
                    }
                    "tbl" => {
                        in_table = true;
                        cells.clear();
                    }
                    "tr" if in_table => {
                        cells.clear();
                    }
                    "tc" if in_table => {
                        current_cell = Some(String::new());
                    }
                    _ => {}
                }
            }
            Event::Empty(element) => match local_name(element.name().as_ref()) {
                "b" if current.in_run_properties => current.sentence_bold = true,
                "tab" if current.in_paragraph => current.text.push('\t'),
                "br" if current.in_paragraph => current.text.push('\n'),
                _ => {}
            },
            Event::Text(text) => {
                if current.in_text {
                    let value = text
                        .unescape()
                        .map_err(|error| DocxImportError::Xml(error.to_string()))?;
                    current.text.push_str(value.as_ref());
                }
            }
            Event::CData(text) => {
                if current.in_text {
                    current
                        .text
                        .push_str(&String::from_utf8_lossy(text.as_ref()));
                }
            }
            Event::End(element) => match local_name(element.name().as_ref()) {
                "t" => current.in_text = false,
                "pPr" => current.in_paragraph_properties = false,
                "rPr" => current.in_run_properties = false,
                "b" => {}
                "p" => {
                    if current.in_paragraph {
                        let text = current.text.trim().to_owned();
                        let style = current
                            .style_value
                            .as_ref()
                            .and_then(|id| style_names.get(id).cloned())
                            .or_else(|| current.style_value.clone());
                        if let Some(cell) = current_cell.as_mut() {
                            if !text.is_empty() {
                                if !cell.is_empty() {
                                    cell.push(' ');
                                }
                                cell.push_str(&text);
                            }
                        } else if !text.is_empty() {
                            paragraphs.push(DocxParagraph {
                                text,
                                style,
                                bold: current.sentence_bold,
                                table_cells: Vec::new(),
                            });
                        }
                        current = ParagraphBuilder::default();
                    }
                }
                "tc" if in_table => {
                    if let Some(cell) = current_cell.take() {
                        cells.push(cell);
                    }
                }
                "tr" if in_table => {
                    let row = std::mem::take(&mut cells);
                    if !row.is_empty() {
                        paragraphs.push(DocxParagraph {
                            text: String::new(),
                            style: None,
                            bold: false,
                            table_cells: row,
                        });
                    }
                }
                "tbl" => in_table = false,
                _ => {}
            },
            Event::Eof => break,
            _ => {}
        }
    }

    paragraphs.retain(|paragraph| !paragraph.text.is_empty() || !paragraph.table_cells.is_empty());
    Ok(paragraphs)
}

/// Parsea `word/styles.xml` y devuelve `styleId -> nombre`.
pub fn parse_style_names(xml: &str) -> BTreeMap<String, String> {
    let mut reader = Reader::from_str(xml);
    let mut map = BTreeMap::new();
    let mut current_id: Option<String> = None;
    let mut current_name: Option<String> = None;
    let mut in_style = false;

    loop {
        match reader.read_event() {
            Ok(Event::Start(element)) => {
                let qname = element.name();
                let name = local_name(qname.as_ref());
                if name == "style" {
                    in_style = true;
                    current_id = attribute(&element, b"styleId");
                    current_name = None;
                } else if in_style && name == "name" {
                    current_name = attribute(&element, b"val");
                }
            }
            Ok(Event::Empty(element)) => {
                if in_style && local_name(element.name().as_ref()) == "name" {
                    current_name = attribute(&element, b"val");
                }
            }
            Ok(Event::End(element)) => {
                if local_name(element.name().as_ref()) == "style" {
                    if let (Some(id), Some(name)) = (current_id.take(), current_name.take()) {
                        map.insert(id, name);
                    }
                    in_style = false;
                }
            }
            Ok(Event::Eof) => break,
            Err(_) => break,
            _ => {}
        }
    }
    map
}

fn attribute(element: &quick_xml::events::BytesStart<'_>, key: &[u8]) -> Option<String> {
    for attribute in element.attributes().flatten() {
        if attribute.key.as_ref() == key {
            return attribute
                .unescape_value()
                .ok()
                .map(|value| value.into_owned());
        }
    }
    None
}

fn local_name(name: &[u8]) -> &str {
    let name = std::str::from_utf8(name).unwrap_or("");
    name.rsplit(':').next().unwrap_or(name)
}

fn build_result(paragraphs: Vec<DocxParagraph>, options: &DocxImportOptions) -> DocxImportResult {
    let mut warnings: Vec<String> = Vec::new();
    let mut characters: BTreeMap<String, usize> = BTreeMap::new();
    let flags: Vec<bool> = paragraphs
        .iter()
        .enumerate()
        .map(|(index, paragraph)| is_character(paragraph, options, &paragraphs, index))
        .collect();

    let mut lines: Vec<String> = Vec::new();
    let mut index = 0usize;
    while index < paragraphs.len() {
        let paragraph = &paragraphs[index];
        if !paragraph.table_cells.is_empty() {
            let cells: Vec<String> = paragraph
                .table_cells
                .iter()
                .map(|cell| cell.trim().to_owned())
                .filter(|cell| !cell.is_empty())
                .collect();
            if cells.is_empty() {
                index += 1;
                continue;
            }
            if cells.len() >= 2 {
                if cells.len() > 2 {
                    warnings.push(format!(
                        "fila de tabla con {} columnas; se unen con TAB",
                        cells.len()
                    ));
                }
                let name = cells[0].trim_end_matches(':').trim().to_owned();
                lines.push(format!("*{}*\t{}", name, cells[1..].join("\t")));
                *characters.entry(name).or_insert(0) += 1;
            } else if let Some(cell) = cells.first() {
                lines.push(cell.clone());
            }
            index += 1;
            continue;
        }

        if flags.get(index).copied().unwrap_or(false) {
            let name = paragraph.text.trim_end_matches(':').trim().to_owned();
            if name.is_empty() {
                index += 1;
                continue;
            }
            let next = paragraphs.get(index + 1);
            let next_is_character = flags.get(index + 1).copied().unwrap_or(false);
            if let Some(next) = next {
                if !next_is_character && next.table_cells.is_empty() && !next.text.trim().is_empty() {
                    lines.push(format!("*{}*\t{}", name, one_line(&next.text)));
                    *characters.entry(name).or_insert(0) += 1;
                    index += 2;
                    while index < paragraphs.len()
                        && !flags.get(index).copied().unwrap_or(false)
                        && paragraphs[index].table_cells.is_empty()
                    {
                        let text = paragraphs[index].text.trim();
                        if !text.is_empty() {
                            lines.push(text.to_owned());
                        }
                        index += 1;
                    }
                    continue;
                }
            }
            lines.push(format!("*{}*\t", name));
            *characters.entry(name).or_insert(0) += 1;
            index += 1;
            continue;
        }

        let text = paragraph.text.trim();
        if !text.is_empty() {
            lines.push(text.to_owned());
        }
        index += 1;
    }

    if options.drop_empty {
        lines.retain(|line| !line.trim().is_empty());
    }
    let mut text = lines.join("\r\n");
    if !text.is_empty() {
        text.push_str("\r\n");
    }
    if options.repair_asterisks {
        text = crate::breakdown::repair_characters(&text);
    }

    DocxImportResult {
        text,
        paragraphs,
        characters,
        warnings,
    }
}

fn is_character(
    paragraph: &DocxParagraph,
    options: &DocxImportOptions,
    paragraphs: &[DocxParagraph],
    index: usize,
) -> bool {
    if !paragraph.table_cells.is_empty() {
        return false;
    }
    let text = paragraph.text.trim();
    if text.is_empty() || text.chars().count() > 35 {
        return false;
    }
    if let Some(style) = &paragraph.style {
        let style = style.to_lowercase();
        if options
            .character_styles
            .iter()
            .any(|candidate| style.contains(&candidate.to_lowercase()))
        {
            return true;
        }
    }
    if options
        .known_characters
        .iter()
        .any(|candidate| candidate.eq_ignore_ascii_case(text.trim_end_matches(':')))
    {
        return true;
    }
    if text.ends_with(':') && text.chars().count() <= 35 {
        return true;
    }
    if !options.detect_bold_uppercase {
        return false;
    }
    let meaningful = text.chars().filter(|character| character.is_alphabetic());
    let all_upper = meaningful.clone().count() > 0
        && meaningful.clone().all(|character| !character.is_lowercase());
    let has_next_text = paragraphs
        .get(index + 1)
        .is_some_and(|next| !next.text.trim().is_empty() && next.table_cells.is_empty());
    let final_character = text.chars().last();
    let no_terminal_punctuation = !matches!(final_character, Some('.') | Some('?') | Some('!') | Some(',') | Some(';'));
    has_next_text && no_terminal_punctuation && (paragraph.bold || all_upper)
}

fn one_line(text: &str) -> String {
    text.lines()
        .map(str::trim)
        .filter(|line| !line.is_empty())
        .collect::<Vec<_>>()
        .join(" ")
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::parser::{parse_script, ParseOptions};
    use std::io::Write;
    use zip::write::SimpleFileOptions;

    fn docx(document: &str, styles: &str) -> Vec<u8> {
        let mut buffer = Cursor::new(Vec::new());
        {
            let mut writer = zip::ZipWriter::new(&mut buffer);
            let options = SimpleFileOptions::default()
                .compression_method(zip::CompressionMethod::Stored);
            writer.start_file("word/document.xml", options).expect("doc");
            writer.write_all(document.as_bytes()).expect("write doc");
            writer.start_file("word/styles.xml", options).expect("styles");
            writer.write_all(styles.as_bytes()).expect("write styles");
            writer.finish().expect("finish");
        }
        buffer.into_inner()
    }

    const STYLES: &str = r#"<?xml version="1.0"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:style w:type="paragraph" w:styleId="Personaje"><w:name w:val="Personaje"/></w:style><w:style w:type="paragraph" w:styleId="Dialogo"><w:name w:val="Diálogo"/></w:style></w:styles>"#;

    const DOCUMENT: &str = r#"<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
<w:p><w:pPr><w:pStyle w:val="Personaje"/></w:pPr><w:r><w:t>MARTA</w:t></w:r></w:p>
<w:p><w:pPr><w:pStyle w:val="Dialogo"/></w:pPr><w:r><w:t>Hola, ¿qué tal?</w:t></w:r></w:p>
<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>JACK</w:t></w:r></w:p>
<w:p><w:r><w:t>Bien.</w:t></w:r></w:p>
<w:p><w:r><w:t>El avión aterriza.</w:t></w:r></w:p>
</w:body></w:document>"#;

    #[test]
    fn imports_paragraphs_and_styles() {
        let bytes = docx(DOCUMENT, STYLES);
        let result = import_docx_bytes(&bytes, &DocxImportOptions::default()).expect("docx");
        assert!(result.text.contains("*MARTA*\tHola, ¿qué tal?"));
        assert!(result.text.contains("*JACK*\tBien."));
        assert!(result.text.contains("El avión aterriza."));
        assert_eq!(result.characters.get("MARTA"), Some(&1));
        assert_eq!(result.characters.get("JACK"), Some(&1));
    }

    #[test]
    fn detects_bold_character_and_multiple_dialogue_lines() {
        let document = r#"<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>MARTA</w:t></w:r></w:p>
<w:p><w:r><w:t>Primera línea.</w:t></w:r></w:p>
<w:p><w:r><w:t>Segunda línea.</w:t></w:r></w:p>
</w:body></w:document>"#;
        let bytes = docx(document, STYLES);
        let result = import_docx_bytes(&bytes, &DocxImportOptions::default()).expect("docx");
        assert_eq!(result.text, "*MARTA*\tPrimera línea.\r\nSegunda línea.\r\n");
    }

    #[test]
    fn converts_two_column_table_rows() {
        let document = r#"<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
<w:tbl><w:tr><w:tc><w:p><w:r><w:t>SASHA</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Lo esperaremos.</w:t></w:r></w:p></w:tc></w:tr></w:tbl>
</w:body></w:document>"#;
        let bytes = docx(document, STYLES);
        let result = import_docx_bytes(&bytes, &DocxImportOptions::default()).expect("docx");
        assert!(result.text.contains("*SASHA*\tLo esperaremos."));
    }

    #[test]
    fn output_parses_as_mr2_script() {
        let bytes = docx(DOCUMENT, STYLES);
        let result = import_docx_bytes(&bytes, &DocxImportOptions::default()).expect("docx");
        let script = parse_script(&result.text, &ParseOptions::default());
        assert_eq!(script.take_count(), 0);
        assert_eq!(script.document.lines.len(), 3);
    }

    #[test]
    fn rejects_non_zip() {
        assert!(matches!(
            import_docx_bytes(b"no soy un zip", &DocxImportOptions::default()),
            Err(DocxImportError::Zip(_))
        ));
    }

    #[test]
    fn requires_document_part() {
        let mut buffer = Cursor::new(Vec::new());
        {
            let mut writer = zip::ZipWriter::new(&mut buffer);
            let options = SimpleFileOptions::default();
            writer.start_file("word/styles.xml", options).expect("styles");
            writer.write_all(b"<w:styles/>").expect("write");
            writer.finish().expect("finish");
        }
        assert_eq!(
            import_docx_bytes(&buffer.into_inner(), &DocxImportOptions::default()),
            Err(DocxImportError::MissingDocument)
        );
    }
}
