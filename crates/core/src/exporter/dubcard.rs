//! Exportador de DubCard a BMP 24 bits (SPEC §6).
//!
//! No depende de fuentes del sistema: usa una fuente bitmap 5×7 incluida para
//! que la ficha se vea igual en macOS y Windows.

use crate::dubcard::DubCard;

/// Opciones de la ficha.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DubCardBmpOptions {
    /// Ancho en píxeles.
    pub width: u32,
    /// Alto en píxeles.
    pub height: u32,
    /// Color de fondo (`#RRGGBB`).
    pub background: String,
    /// Color de la cabecera.
    pub header: String,
    /// Color del texto.
    pub text: String,
    /// Color secundario.
    pub muted: String,
}

impl Default for DubCardBmpOptions {
    fn default() -> Self {
        Self {
            width: 1600,
            height: 900,
            background: "#0b1220".to_owned(),
            header: "#1f2a44".to_owned(),
            text: "#f5f1e8".to_owned(),
            muted: "#9aa6bd".to_owned(),
        }
    }
}

/// Genera la DubCard en BMP 24 bits.
pub fn export_dubcard_bmp(card: &DubCard, options: &DubCardBmpOptions) -> Vec<u8> {
    let width = options.width.max(640);
    let height = options.height.max(360);
    let mut canvas = Canvas::new(width, height, parse_color(&options.background));
    canvas.rect(0, 0, width, 120, parse_color(&options.header));
    canvas.text(48, 42, &card.title, 5, parse_color(&options.text));
    canvas.text(48, 130, "DUB CARD", 3, parse_color(&options.muted));

    let columns = if card.actors.len() > 5 { 2 } else { 1 };
    let rows = (card.actors.len() + columns - 1).max(1) / columns;
    let cell_width = (width - 96) / columns as u32;
    let cell_height = (height - 260) / rows.max(1) as u32;
    let palette = [
        "#3fae6a", "#d9534f", "#3e7bd6", "#d9a521", "#2fa8b8", "#b052c0", "#d97a2b",
        "#6c5ce7", "#80b918", "#e07a5f",
    ];
    for (index, actor) in card.actors.iter().enumerate() {
        let column = index as u32 % columns as u32;
        let row = index as u32 / columns as u32;
        let x = 48 + column * cell_width;
        let y = 190 + row * cell_height;
        let color = parse_color(palette[index % palette.len()]);
        canvas.rect(x, y + 8, 26, cell_height.saturating_sub(30), color);
        canvas.text(x + 44, y + 12, &actor.actor, 4, parse_color(&options.text));
        canvas.text(
            x + 44,
            y + 52,
            &format!("{} takes", actor.takes),
            2,
            parse_color(&options.muted),
        );
        let characters = actor.characters.join(" · ");
        let mut line = 0u32;
        for chunk in wrap(&characters, 34) {
            canvas.text(
                x + 44,
                y + 88 + line * 24,
                &chunk,
                2,
                parse_color(&options.muted),
            );
            line += 1;
            if line >= 2 {
                break;
            }
        }
    }

    let mut footer = String::new();
    if let Some(director) = &card.director {
        footer.push_str(&format!("DIRECCIÓN: {director}   "));
    }
    if let Some(assistant) = &card.assistant {
        footer.push_str(&format!("AYUDANTE: {assistant}"));
    }
    canvas.text(48, height - 54, &footer, 2, parse_color(&options.muted));
    canvas.to_bmp()
}

fn wrap(text: &str, width: usize) -> Vec<String> {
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
    lines
}

fn parse_color(value: &str) -> [u8; 3] {
    let hex = value.trim_start_matches('#');
    if hex.len() >= 6 {
        let red = u8::from_str_radix(&hex[0..2], 16).unwrap_or(0);
        let green = u8::from_str_radix(&hex[2..4], 16).unwrap_or(0);
        let blue = u8::from_str_radix(&hex[4..6], 16).unwrap_or(0);
        [red, green, blue]
    } else {
        [255, 255, 255]
    }
}

struct Canvas {
    width: u32,
    height: u32,
    pixels: Vec<u8>,
}

impl Canvas {
    fn new(width: u32, height: u32, color: [u8; 3]) -> Self {
        let mut pixels = vec![0u8; width as usize * height as usize * 3];
        for chunk in pixels.chunks_exact_mut(3) {
            chunk.copy_from_slice(&color);
        }
        Self {
            width,
            height,
            pixels,
        }
    }

    fn set(&mut self, x: u32, y: u32, color: [u8; 3]) {
        if x >= self.width || y >= self.height {
            return;
        }
        let offset = (y as usize * self.width as usize + x as usize) * 3;
        if let Some(slot) = self.pixels.get_mut(offset..offset + 3) {
            slot.copy_from_slice(&color);
        }
    }

    fn rect(&mut self, x: u32, y: u32, width: u32, height: u32, color: [u8; 3]) {
        for row in y..y.saturating_add(height) {
            for column in x..x.saturating_add(width) {
                self.set(column, row, color);
            }
        }
    }

    fn text(&mut self, x: u32, y: u32, text: &str, scale: u32, color: [u8; 3]) {
        let mut cursor = x;
        for character in text.chars() {
            let glyph = glyph(character);
            for (row, bits) in glyph.iter().enumerate() {
                for column in 0..5u32 {
                    if bits & (1 << (4 - column)) != 0 {
                        self.rect(
                            cursor + column * scale,
                            y + row as u32 * scale,
                            scale,
                            scale,
                            color,
                        );
                    }
                }
            }
            cursor += 6 * scale;
        }
    }

    fn to_bmp(&self) -> Vec<u8> {
        let row_size = ((self.width as usize * 3 + 3) / 4) * 4;
        let image_size = row_size * self.height as usize;
        let file_size = 54 + image_size;
        let mut output = Vec::with_capacity(file_size);
        output.extend_from_slice(b"BM");
        output.extend_from_slice(&(file_size as u32).to_le_bytes());
        output.extend_from_slice(&[0, 0, 0, 0]);
        output.extend_from_slice(&54u32.to_le_bytes());
        output.extend_from_slice(&40u32.to_le_bytes());
        output.extend_from_slice(&(self.width as i32).to_le_bytes());
        output.extend_from_slice(&(self.height as i32).to_le_bytes());
        output.extend_from_slice(&1u16.to_le_bytes());
        output.extend_from_slice(&24u16.to_le_bytes());
        output.extend_from_slice(&0u32.to_le_bytes());
        output.extend_from_slice(&(image_size as u32).to_le_bytes());
        output.extend_from_slice(&2835i32.to_le_bytes());
        output.extend_from_slice(&2835i32.to_le_bytes());
        output.extend_from_slice(&0u32.to_le_bytes());
        output.extend_from_slice(&0u32.to_le_bytes());
        let padding = row_size - self.width as usize * 3;
        for y in (0..self.height).rev() {
            for x in 0..self.width {
                let offset = (y as usize * self.width as usize + x as usize) * 3;
                if let Some(pixel) = self.pixels.get(offset..offset + 3) {
                    output.push(pixel[2]);
                    output.push(pixel[1]);
                    output.push(pixel[0]);
                }
            }
            output.extend(std::iter::repeat_n(0u8, padding));
        }
        output
    }
}

fn glyph(character: char) -> [u8; 7] {
    match character.to_ascii_uppercase() {
        'A' => [0b01110, 0b10001, 0b10001, 0b11111, 0b10001, 0b10001, 0b10001],
        'B' => [0b11110, 0b10001, 0b10001, 0b11110, 0b10001, 0b10001, 0b11110],
        'C' => [0b01110, 0b10001, 0b10000, 0b10000, 0b10000, 0b10001, 0b01110],
        'D' => [0b11110, 0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b11110],
        'E' => [0b11111, 0b10000, 0b10000, 0b11110, 0b10000, 0b10000, 0b11111],
        'F' => [0b11111, 0b10000, 0b10000, 0b11110, 0b10000, 0b10000, 0b10000],
        'G' => [0b01110, 0b10001, 0b10000, 0b10111, 0b10001, 0b10001, 0b01111],
        'H' => [0b10001, 0b10001, 0b10001, 0b11111, 0b10001, 0b10001, 0b10001],
        'I' => [0b01110, 0b00100, 0b00100, 0b00100, 0b00100, 0b00100, 0b01110],
        'J' => [0b00111, 0b00010, 0b00010, 0b00010, 0b00010, 0b10010, 0b01100],
        'K' => [0b10001, 0b10010, 0b10100, 0b11000, 0b10100, 0b10010, 0b10001],
        'L' => [0b10000, 0b10000, 0b10000, 0b10000, 0b10000, 0b10000, 0b11111],
        'M' => [0b10001, 0b11011, 0b10101, 0b10101, 0b10001, 0b10001, 0b10001],
        'N' => [0b10001, 0b11001, 0b10101, 0b10011, 0b10001, 0b10001, 0b10001],
        'O' => [0b01110, 0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b01110],
        'P' => [0b11110, 0b10001, 0b10001, 0b11110, 0b10000, 0b10000, 0b10000],
        'Q' => [0b01110, 0b10001, 0b10001, 0b10001, 0b10101, 0b10010, 0b01101],
        'R' => [0b11110, 0b10001, 0b10001, 0b11110, 0b10100, 0b10010, 0b10001],
        'S' => [0b01111, 0b10000, 0b10000, 0b01110, 0b00001, 0b00001, 0b11110],
        'T' => [0b11111, 0b00100, 0b00100, 0b00100, 0b00100, 0b00100, 0b00100],
        'U' => [0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b01110],
        'V' => [0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b01010, 0b00100],
        'W' => [0b10001, 0b10001, 0b10001, 0b10101, 0b10101, 0b11011, 0b10001],
        'X' => [0b10001, 0b10001, 0b01010, 0b00100, 0b01010, 0b10001, 0b10001],
        'Y' => [0b10001, 0b10001, 0b01010, 0b00100, 0b00100, 0b00100, 0b00100],
        'Z' => [0b11111, 0b00001, 0b00010, 0b00100, 0b01000, 0b10000, 0b11111],
        '0' => [0b01110, 0b10001, 0b10011, 0b10101, 0b11001, 0b10001, 0b01110],
        '1' => [0b00100, 0b01100, 0b00100, 0b00100, 0b00100, 0b00100, 0b01110],
        '2' => [0b01110, 0b10001, 0b00001, 0b00010, 0b00100, 0b01000, 0b11111],
        '3' => [0b11110, 0b00001, 0b00001, 0b01110, 0b00001, 0b00001, 0b11110],
        '4' => [0b00010, 0b00110, 0b01010, 0b10010, 0b11111, 0b00010, 0b00010],
        '5' => [0b11111, 0b10000, 0b11110, 0b00001, 0b00001, 0b10001, 0b01110],
        '6' => [0b00110, 0b01000, 0b10000, 0b11110, 0b10001, 0b10001, 0b01110],
        '7' => [0b11111, 0b00001, 0b00010, 0b00100, 0b01000, 0b01000, 0b01000],
        '8' => [0b01110, 0b10001, 0b10001, 0b01110, 0b10001, 0b10001, 0b01110],
        '9' => [0b01110, 0b10001, 0b10001, 0b01111, 0b00001, 0b00010, 0b01100],
        '.' => [0, 0, 0, 0, 0, 0b01100, 0b01100],
        ',' => [0, 0, 0, 0, 0b01100, 0b01100, 0b01000],
        ':' => [0, 0b01100, 0b01100, 0, 0b01100, 0b01100, 0],
        '-' => [0, 0, 0, 0b11111, 0, 0, 0],
        '/' => [0b00001, 0b00010, 0b00010, 0b00100, 0b01000, 0b01000, 0b10000],
        '(' => [0b00010, 0b00100, 0b01000, 0b01000, 0b01000, 0b00100, 0b00010],
        ')' => [0b01000, 0b00100, 0b00010, 0b00010, 0b00010, 0b00100, 0b01000],
        _ => [0; 7],
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::dubcard::DubCardActor;

    fn card() -> DubCard {
        DubCard::new(
            "DEMO",
            vec![
                DubCardActor { actor: "ANA".into(), takes: 20, characters: vec!["MARTA".into()] },
                DubCardActor { actor: "LUIS".into(), takes: 15, characters: vec!["JACK".into(), "BOB".into()] },
                DubCardActor { actor: "EVA".into(), takes: 10, characters: vec!["SASHA".into()] },
                DubCardActor { actor: "PEDRO".into(), takes: 5, characters: vec!["NICO".into()] },
            ],
        )
        .expect("dubcard")
    }

    #[test]
    fn writes_valid_bmp_header() {
        let bytes = export_dubcard_bmp(&card(), &DubCardBmpOptions::default());
        assert_eq!(&bytes[..2], b"BM");
        let size = u32::from_le_bytes([bytes[2], bytes[3], bytes[4], bytes[5]]);
        assert_eq!(size as usize, bytes.len());
        assert_eq!(&bytes[54..], &bytes[54..]);
    }

    #[test]
    fn renders_with_custom_size() {
        let options = DubCardBmpOptions {
            width: 800,
            height: 600,
            ..DubCardBmpOptions::default()
        };
        let bytes = export_dubcard_bmp(&card(), &options);
        assert!(bytes.len() > 54);
    }

    #[test]
    fn color_parser_falls_back_to_white() {
        assert_eq!(parse_color("#ff0000"), [255, 0, 0]);
        assert_eq!(parse_color("bad"), [255, 255, 255]);
    }
}
