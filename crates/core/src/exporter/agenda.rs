//! Exportación de convocatorias a CSV (SPEC §5.5).

use crate::convocatorias::Convocatoria;
use crate::exporter::csv::{write_csv, CsvError, CsvOptions};

/// Filas de convocatorias con una fila por asignación.
pub fn convocatoria_rows(convocatorias: &[Convocatoria]) -> Vec<Vec<String>> {
    let mut rows = vec![vec![
        "Fecha".to_owned(),
        "Turno".to_owned(),
        "Sala".to_owned(),
        "Técnico".to_owned(),
        "Actor".to_owned(),
        "Personajes".to_owned(),
        "Takes".to_owned(),
        "Inicio".to_owned(),
        "Fin".to_owned(),
    ]];
    for convocatoria in convocatorias {
        for assignment in &convocatoria.assignments {
            rows.push(vec![
                convocatoria.date.clone(),
                convocatoria.shift.label().to_owned(),
                convocatoria.room.clone(),
                convocatoria.technician.clone(),
                assignment.actor.clone(),
                assignment.characters.join(", "),
                assignment.takes.to_string(),
                minutes_to_clock(assignment.start_minute),
                assignment
                    .end_minute()
                    .map(minutes_to_clock)
                    .unwrap_or_default(),
            ]);
        }
    }
    rows
}

/// Exporta las convocatorias a CSV.
pub fn export_convocatorias_csv(
    convocatorias: &[Convocatoria],
    options: &CsvOptions,
) -> Result<Vec<u8>, CsvError> {
    write_csv(&convocatoria_rows(convocatorias), options)
}

/// Líneas de texto para el PDF de convocatorias.
pub fn convocatoria_pdf_lines(convocatorias: &[Convocatoria]) -> Vec<String> {
    let mut lines = Vec::new();
    for convocatoria in convocatorias {
        lines.push(format!(
            "CONVOCATORIA {} · {} · {} · {}",
            convocatoria.date,
            convocatoria.shift.label(),
            convocatoria.room,
            convocatoria.technician
        ));
        lines.push("ACTOR | PERSONAJES | TAKES | INICIO | FIN".to_owned());
        for assignment in &convocatoria.assignments {
            lines.push(format!(
                "{} | {} | {} | {} | {}",
                assignment.actor,
                assignment.characters.join(", "),
                assignment.takes,
                minutes_to_clock(assignment.start_minute),
                assignment
                    .end_minute()
                    .map(minutes_to_clock)
                    .unwrap_or_else(|| "—".to_owned())
            ));
        }
        lines.push(String::new());
    }
    lines
}

fn minutes_to_clock(minutes: u32) -> String {
    format!("{:02}:{:02}", (minutes / 60) % 24, minutes % 60)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::convocatorias::{Assignment, Shift};

    fn sample() -> Vec<Convocatoria> {
        vec![Convocatoria {
            date: "2026-01-02".into(),
            shift: Shift::Morning,
            room: "Sala 1".into(),
            technician: "Nico".into(),
            assignments: vec![Assignment {
                actor: "Eva".into(),
                characters: vec!["MARTA".into()],
                takes: 10,
                start_minute: 9 * 60,
                takes_per_hour: 20,
            }],
        }]
    }

    #[test]
    fn csv_has_one_row_per_assignment() {
        let rows = convocatoria_rows(&sample());
        assert_eq!(rows.len(), 2);
        assert_eq!(rows[1][4], "Eva");
        assert_eq!(rows[1][7], "09:00");
        assert_eq!(rows[1][8], "09:30");
    }

    #[test]
    fn pdf_lines_include_header_and_totals() {
        let lines = convocatoria_pdf_lines(&sample());
        assert!(lines[0].contains("CONVOCATORIA"));
        assert!(lines.iter().any(|line| line.contains("Eva | MARTA | 10")));
    }
}
