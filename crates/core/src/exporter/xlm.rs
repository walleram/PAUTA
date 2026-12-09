//! Exportación XLM legacy (libro de Excel 4 para El Gráfico y subtítulos).
//!
//! MR2 generaba `.xlm` solo a petición. PAU·TA mantiene el formato como texto
//! tabulado con cabecera, de forma que Excel/LibreOffice lo abren sin macros y
//! el round-trip con las hojas modernas es explícito.

use crate::parser::Script;
use crate::production::CastIndex;

/// Cabecera común de los XLM legacy.
fn header(title: &str) -> String {
    format!("{}\t\r\n", title)
}

/// Exporta la matriz de El Gráfico en texto tabulado.
pub fn export_xlm_graph(script: &Script, cast: &CastIndex) -> String {
    let matrix = crate::graph::GraphMatrix::from_script_with_cast(script, cast);
    let mut output = header("GRAFICO");
    output.push_str("PERSONAJE\tACTOR");
    for key in &matrix.take_keys {
        output.push('\t');
        output.push_str(key);
    }
    output.push_str("\tTOTAL\r\n");
    for row in &matrix.rows {
        output.push_str(&row.character);
        output.push('\t');
        output.push_str(row.actor.as_deref().unwrap_or(""));
        for mark in &row.marks {
            output.push('\t');
            output.push_str(mark.map(|value| value.code()).unwrap_or(""));
        }
        output.push('\t');
        output.push_str(&row.total_for_actor().to_string());
        output.push_str("\r\n");
    }
    output
}

/// Exporta los subtítulos en texto tabulado.
pub fn export_xlm_subtitles(script: &Script) -> String {
    let mut output = header("SUBTITULOS");
    output.push_str("TC IN\tTC OUT\tORIGINAL\tTRADUCCION\r\n");
    for subtitle in script.subtitles() {
        output.push_str(&format!(
            "{}\t{}\t{}\t{}\r\n",
            subtitle.timecode_in, subtitle.timecode_out, subtitle.original, subtitle.translation
        ));
    }
    output
}

/// Exporta el estadillo en texto tabulado.
pub fn export_xlm_estadillo(
    script: &Script,
    cast: &CastIndex,
    settings: &crate::settings::LegacySettings,
) -> String {
    let estadillo = crate::estadillo::Estadillo::from_script(script, cast, settings);
    let mut output = header("ESTADILLO");
    output.push_str("PERSONAJE\tACTOR\tTAKES\tPENDIENTES\tLINEAS\r\n");
    for row in &estadillo.rows {
        output.push_str(&format!(
            "{}\t{}\t{}\t{}\t{}\r\n",
            row.character,
            row.actor.as_deref().unwrap_or(""),
            row.takes,
            row.pending,
            row.lines
        ));
    }
    output
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::parser::{parse_script, ParseOptions};

    #[test]
    fn graph_export_contains_characters_and_takes() {
        let script = parse_script(
            "TAKE #1\n00:00:10\n*MARTA*\tHola.\nTAKE #2\n00:00:20\n*JACK*\tAdiós.\n",
            &ParseOptions::default(),
        );
        let cast = CastIndex::new();
        let text = export_xlm_graph(&script, &cast);
        assert!(text.starts_with("GRAFICO"));
        assert!(text.contains("PERSONAJE\tACTOR\t1\t2\tTOTAL"));
        assert!(text.contains("MARTA\t\tX\t\t1"));
    }

    #[test]
    fn subtitles_export_is_tab_separated() {
        let script = parse_script(
            "*SUBTÍTULO*\t00:00:01:00 / 00:00:03:00 / Hello / Hola\n",
            &ParseOptions::default(),
        );
        let text = export_xlm_subtitles(&script);
        assert!(text.contains("TC IN\tTC OUT"));
        assert!(text.contains("00:00:01:00\t00:00:03:00\tHello\tHola"));
    }
}
