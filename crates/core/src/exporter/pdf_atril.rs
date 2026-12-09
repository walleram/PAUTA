//! Generador de PDF de atril (SPEC §9.9.1).
//!
//! Se genera en Rust sin dependencias externas: PDF 1.7, fuentes base Courier
//! (regular y negrita) con `WinAnsiEncoding`, texto real seleccionable y
//! paginación determinista. Cada take se mantiene unido mientras quepa; si no,
//! se parte y la continuación repite la cabecera con `(cont.)`.

use crate::encoding::encode_cp1252;
use crate::parser::{Script, ScriptLineKind};

/// Tamaño de página.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PdfPageSize {
    /// A4 vertical.
    A4,
    /// Carta vertical.
    Letter,
    /// A3 vertical.
    A3,
    /// Media carta.
    HalfLetter,
}

impl PdfPageSize {
    fn points(self) -> (f64, f64) {
        match self {
            PdfPageSize::A4 => (595.276, 841.890),
            PdfPageSize::Letter => (612.0, 792.0),
            PdfPageSize::A3 => (841.890, 1190.551),
            PdfPageSize::HalfLetter => (396.0, 612.0),
        }
    }
}

/// Opciones de composición del PDF de atril.
#[derive(Debug, Clone, PartialEq)]
pub struct PdfOptions {
    /// Tamaño de página.
    pub page_size: PdfPageSize,
    /// Margen en milímetros.
    pub margin_mm: f64,
    /// Cuerpo en puntos.
    pub font_size: f64,
    /// Interlineado como múltiplo del cuerpo.
    pub leading: f64,
    /// Ancho de línea en caracteres.
    pub line_width: usize,
    /// Título del proyecto.
    pub title: String,
    /// Subtítulo.
    pub subtitle: String,
    /// Fecha.
    pub date: String,
    /// Pie de página.
    pub footer: String,
    /// Filtrar por personaje.
    pub only_character: Option<String>,
    /// Rango de takes (1-based, inclusive).
    pub take_range: Option<(u32, u32)>,
}

impl Default for PdfOptions {
    fn default() -> Self {
        Self {
            page_size: PdfPageSize::A4,
            margin_mm: 18.0,
            font_size: 12.0,
            leading: 1.35,
            line_width: 60,
            title: String::new(),
            subtitle: String::new(),
            date: String::new(),
            footer: "PAU·TA".to_owned(),
            only_character: None,
            take_range: None,
        }
    }
}

/// Genera el PDF completo.
pub fn export_pdf_atril(script: &Script, options: &PdfOptions) -> Result<Vec<u8>, PdfError> {
    let (width, height) = options.page_size.points();
    let margin = options.margin_mm / 25.4 * 72.0;
    let leading = options.font_size * options.leading.max(1.0);
    let header_lines = 2usize;
    let usable_top = height - margin - leading * header_lines as f64;
    let usable_bottom = margin + leading;
    let lines_per_page =
        (((usable_top - usable_bottom) / leading).floor() as usize).max(4);

    let blocks = collect_blocks(script, options);
    if blocks.is_empty() {
        return Err(PdfError::Empty);
    }

    let mut pages: Vec<Vec<PdfLine>> = vec![Vec::new()];
    for block in blocks {
        if block.lines.len() > lines_per_page {
            let mut remaining = block.lines;
            let mut first = true;
            while !remaining.is_empty() {
                let current = pages.last_mut().ok_or(PdfError::Empty)?;
                if current.len() + lines_per_page.min(remaining.len()) > lines_per_page && !current.is_empty() {
                    pages.push(Vec::new());
                }
                let current = pages.last_mut().ok_or(PdfError::Empty)?;
                let header = if first {
                    block.header.clone()
                } else {
                    format!("{} (cont.)", block.header)
                };
                current.push(PdfLine::bold(header));
                let take = remaining
                    .drain(..remaining.len().min(lines_per_page.saturating_sub(1)))
                    .collect::<Vec<_>>();
                current.extend(take);
                first = false;
                if !remaining.is_empty() {
                    pages.push(Vec::new());
                }
            }
            continue;
        }
        let current = pages.last_mut().ok_or(PdfError::Empty)?;
        if !current.is_empty() && current.len() + block.lines.len() + 1 > lines_per_page {
            pages.push(Vec::new());
        }
        let current = pages.last_mut().ok_or(PdfError::Empty)?;
        current.push(PdfLine::bold(block.header));
        current.extend(block.lines);
        current.push(PdfLine::blank());
    }

    render_pdf(width, height, margin, leading, &pages, options)
}

/// Genera un PDF genérico a partir de líneas de texto (convocatorias, hojas de
/// sala, informes). Reutiliza la misma paginación y cabecera del PDF de atril.
pub fn export_pdf_lines(lines: &[String], options: &PdfOptions) -> Result<Vec<u8>, PdfError> {
    if lines.iter().all(|line| line.trim().is_empty()) {
        return Err(PdfError::Empty);
    }
    let (width, height) = options.page_size.points();
    let margin = options.margin_mm / 25.4 * 72.0;
    let leading = options.font_size * options.leading.max(1.0);
    let usable_top = height - margin - leading * 2.0;
    let usable_bottom = margin + leading;
    let lines_per_page = (((usable_top - usable_bottom) / leading).floor() as usize).max(4);
    let mut pages: Vec<Vec<PdfLine>> = vec![Vec::new()];
    for line in lines {
        let wrapped = if line.trim().is_empty() {
            vec![String::new()]
        } else {
            wrap(line, options.line_width)
        };
        for text in wrapped {
            let current = pages.last_mut().ok_or(PdfError::Empty)?;
            if current.len() >= lines_per_page {
                pages.push(Vec::new());
            }
            let current = pages.last_mut().ok_or(PdfError::Empty)?;
            current.push(PdfLine::Text(text));
        }
    }
    while pages.len() > 1 && pages.last().is_some_and(|page| page.is_empty()) {
        pages.pop();
    }
    render_pdf(width, height, margin, leading, &pages, options)
}

/// Error del PDF.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PdfError {
    /// No hay texto para exportar.
    Empty,
}

impl std::fmt::Display for PdfError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter.write_str("el guion no contiene texto para el PDF")
    }
}

impl std::error::Error for PdfError {}

#[derive(Debug, Clone, PartialEq, Eq)]
enum PdfLine {
    Text(String),
    Bold(String),
    Blank,
}

impl PdfLine {
    fn bold(text: String) -> Self {
        Self::Bold(text)
    }

    fn blank() -> Self {
        Self::Blank
    }
}

struct Block {
    header: String,
    lines: Vec<PdfLine>,
}

fn collect_blocks(script: &Script, options: &PdfOptions) -> Vec<Block> {
    let mut blocks = Vec::new();
    let mut fallback: Vec<PdfLine> = Vec::new();
    for take in &script.takes {
        let key = take.key();
        if let Some((first, last)) = options.take_range {
            if take.number < first || take.number > last {
                continue;
            }
        }
        if let Some(character) = &options.only_character {
            if !take.has_character(character) {
                continue;
            }
        }
        let tc = take
            .timecode
            .as_ref()
            .map(|raw| raw.text.clone())
            .unwrap_or_else(|| "sin TC".to_owned());
        let mut lines: Vec<PdfLine> = Vec::new();
        for index in take.header_line + 1..take.end_line {
            let Some(line) = script.document.lines.get(index) else {
                continue;
            };
            match &line.kind {
                ScriptLineKind::Timecode(_) | ScriptLineKind::Separator | ScriptLineKind::Blank => {}
                ScriptLineKind::TakeHeader(_) => {}
                ScriptLineKind::Character(character) => {
                    if let Some(only) = &options.only_character {
                        if &character.name != only {
                            continue;
                        }
                    }
                    let text = format!("{}: {}", character.name, character.text);
                    lines.extend(wrap(&text, options.line_width).into_iter().map(PdfLine::Text));
                }
                _ => {
                    if !line.raw.trim().is_empty() {
                        lines.extend(
                            wrap(line.raw.trim(), options.line_width)
                                .into_iter()
                                .map(PdfLine::Text),
                        );
                    }
                }
            }
        }
        if lines.is_empty() {
            continue;
        }
        blocks.push(Block {
            header: format!("TAKE #{}    {}", key, tc),
            lines,
        });
    }

    if blocks.is_empty() {
        for line in &script.document.lines {
            if line.raw.trim().is_empty() {
                continue;
            }
            let text = match &line.kind {
                ScriptLineKind::Character(character) => {
                    format!("{}: {}", character.name, character.text)
                }
                _ => line.raw.trim().to_owned(),
            };
            fallback.extend(wrap(&text, options.line_width).into_iter().map(PdfLine::Text));
        }
        if !fallback.is_empty() {
            blocks.push(Block {
                header: options.title.clone(),
                lines: fallback,
            });
        }
    }
    blocks
}

fn wrap(text: &str, width: usize) -> Vec<String> {
    let width = width.max(10);
    let mut lines = Vec::new();
    let mut current = String::new();
    for word in text.split_whitespace() {
        if current.is_empty() {
            current.push_str(word);
        } else if current.chars().count() + 1 + word.chars().count() <= width {
            current.push(' ');
            current.push_str(word);
        } else {
            lines.push(current);
            current = word.to_owned();
        }
    }
    if !current.is_empty() {
        lines.push(current);
    }
    if lines.is_empty() {
        lines.push(String::new());
    }
    lines
}

fn render_pdf(
    width: f64,
    height: f64,
    margin: f64,
    leading: f64,
    pages: &[Vec<PdfLine>],
    options: &PdfOptions,
) -> Result<Vec<u8>, PdfError> {
    let page_count = pages.len();
    let mut contents: Vec<String> = Vec::new();
    for (page_index, page) in pages.iter().enumerate() {
        let mut stream = String::new();
        let top = height - margin;
        stream.push_str(&format!(
            "BT /F1 {size} Tf 1 0 0 1 {x:.2} {y:.2} Tm ({text}) Tj ET\n",
            size = options.font_size,
            x = margin,
            y = top - options.font_size,
            text = pdf_string(&options.title),
        ));
        if !options.subtitle.is_empty() {
            stream.push_str(&format!(
                "BT /F1 {size} Tf 1 0 0 1 {x:.2} {y:.2} Tm ({text}) Tj ET\n",
                size = options.font_size * 0.8,
                x = margin,
                y = top - options.font_size * 1.9,
                text = pdf_string(&options.subtitle),
            ));
        }
        let mut y = top - leading * 3.0;
        for line in page {
            if y < margin + leading {
                break;
            }
            match line {
                PdfLine::Blank => {}
                PdfLine::Text(text) => {
                    stream.push_str(&format!(
                        "BT /F1 {size} Tf 1 0 0 1 {x:.2} {y:.2} Tm ({text}) Tj ET\n",
                        size = options.font_size,
                        x = margin,
                        y = y,
                        text = pdf_string(text),
                    ));
                }
                PdfLine::Bold(text) => {
                    stream.push_str(&format!(
                        "BT /F2 {size} Tf 1 0 0 1 {x:.2} {y:.2} Tm ({text}) Tj ET\n",
                        size = options.font_size,
                        x = margin,
                        y = y,
                        text = pdf_string(text),
                    ));
                }
            }
            y -= leading;
        }
        let footer = format!(
            "{} · {} · pág. {}/{}",
            options.footer,
            options.title,
            page_index + 1,
            page_count
        );
        stream.push_str(&format!(
            "BT /F1 {size} Tf 1 0 0 1 {x:.2} {y:.2} Tm ({text}) Tj ET\n",
            size = options.font_size * 0.7,
            x = margin,
            y = margin * 0.5,
            text = pdf_string(&footer),
        ));
        contents.push(stream);
    }

    build_pdf(width, height, &contents)
}

fn build_pdf(width: f64, height: f64, contents: &[String]) -> Result<Vec<u8>, PdfError> {
    let page_count = contents.len();
    let mut objects: Vec<String> = Vec::new();
    objects.push("<< /Type /Catalog /Pages 2 0 R >>".to_owned());
    let kids: Vec<String> = (0..page_count)
        .map(|index| format!("{} 0 R", 5 + index * 2))
        .collect();
    objects.push(format!(
        "<< /Type /Pages /Kids [{}] /Count {} >>",
        kids.join(" "),
        page_count
    ));
    objects.push(
        "<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>"
            .to_owned(),
    );
    objects.push(
        "<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold /Encoding /WinAnsiEncoding >>"
            .to_owned(),
    );
    for (index, content) in contents.iter().enumerate() {
        let page_object = 5 + index * 2;
        let content_object = page_object + 1;
        objects.push(format!(
            "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {width:.3} {height:.3}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents {content_object} 0 R >>"
        ));
        objects.push(format!(
            "<< /Length {} >>\nstream\n{}\nendstream",
            content.len(),
            content
        ));
    }

    let mut pdf = String::new();
    pdf.push_str("%PDF-1.7\n");
    let mut offsets: Vec<usize> = Vec::with_capacity(objects.len());
    for (index, object) in objects.iter().enumerate() {
        offsets.push(pdf.len());
        pdf.push_str(&format!("{} 0 obj\n{}\nendobj\n", index + 1, object));
    }
    let xref_offset = pdf.len();
    pdf.push_str(&format!("xref\n0 {}\n", objects.len() + 1));
    pdf.push_str("0000000000 65535 f \n");
    for offset in &offsets {
        pdf.push_str(&format!("{offset:010} 00000 n \n"));
    }
    pdf.push_str(&format!(
        "trailer\n<< /Size {} /Root 1 0 R >>\nstartxref\n{}\n%%EOF\n",
        objects.len() + 1,
        xref_offset
    ));
    Ok(pdf.into_bytes())
}

fn pdf_string(text: &str) -> String {
    let bytes = encode_cp1252(text).unwrap_or_else(|_| {
        let relaxed: String = text
            .chars()
            .map(|character| match encode_cp1252(&character.to_string()) {
                Ok(_) => character,
                Err(_) => '?',
            })
            .collect();
        encode_cp1252(&relaxed).unwrap_or_default()
    });
    let mut output = String::with_capacity(bytes.len());
    for byte in bytes {
        match byte {
            b'(' => output.push_str("\\("),
            b')' => output.push_str("\\)"),
            b'\\' => output.push_str("\\\\"),
            b'\n' => output.push_str("\\n"),
            b'\r' => output.push_str("\\r"),
            0x20..=0x7E => output.push(byte as char),
            other => output.push_str(&format!("\\{other:03o}")),
        }
    }
    output
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::parser::{parse_script, ParseOptions};

    const SCRIPT: &str = "TAKE #1\r\n00:00:10\r\n*MARTA*\tHola, ¿qué tal?\r\n*JACK*\tBien.\r\nTAKE #2\r\n00:00:20\r\n*MARTA*\tOtra vez.\r\n";

    fn options() -> PdfOptions {
        PdfOptions {
            title: "DEMO".into(),
            subtitle: "Episodio 1".into(),
            date: "2026-01-01".into(),
            ..PdfOptions::default()
        }
    }

    #[test]
    fn generates_valid_pdf_header_and_trailer() {
        let script = parse_script(SCRIPT, &ParseOptions::default());
        let bytes = export_pdf_atril(&script, &options()).expect("pdf");
        let text = String::from_utf8_lossy(&bytes);
        assert!(text.starts_with("%PDF-1.7"));
        assert!(text.trim_end().ends_with("%%EOF"));
        assert!(text.contains("/Type /Catalog"));
        assert!(text.contains("TAKE #1"));
        assert!(text.contains("p\\341g. 1/1"));
    }

    #[test]
    fn paginates_and_keeps_header_on_continuation() {
        let mut body = String::new();
        for index in 0..120 {
            body.push_str(&format!("*A*\tLínea número {index} del take largo.\r\n"));
        }
        let script = parse_script(
            &format!("TAKE #1\r\n00:00:10\r\n{body}"),
            &ParseOptions::default(),
        );
        let bytes = export_pdf_atril(&script, &options()).expect("pdf");
        let text = String::from_utf8_lossy(&bytes);
        assert!(text.contains("/Count "));
        assert!(text.contains("cont."));
        assert!(text.contains("p\\341g. 2/"));
    }

    #[test]
    fn filters_by_character() {
        let script = parse_script(SCRIPT, &ParseOptions::default());
        let options = PdfOptions {
            only_character: Some("JACK".into()),
            ..options()
        };
        let bytes = export_pdf_atril(&script, &options).expect("pdf");
        let text = String::from_utf8_lossy(&bytes);
        assert!(text.contains("JACK"));
        assert!(!text.contains("MARTA"));
    }

    #[test]
    fn escapes_parentheses_and_accents() {
        let script = parse_script(
            "TAKE #1\r\n00:00:01\r\n*A*\tHola (amigo) ¿qué?\r\n",
            &ParseOptions::default(),
        );
        let bytes = export_pdf_atril(&script, &options()).expect("pdf");
        let text = String::from_utf8_lossy(&bytes);
        assert!(text.contains("\\(amigo\\)"));
        assert!(text.contains("\\277"));
    }

    #[test]
    fn rejects_empty_script() {
        let script = parse_script("", &ParseOptions::default());
        assert_eq!(export_pdf_atril(&script, &options()), Err(PdfError::Empty));
    }
}
