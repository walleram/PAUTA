//! Exportadores de PAU·TA (SPEC.md §9.9).
//!
//! La implementación de cada formato llega en la fase F7. El enum fija el
//! contrato de nombres y extensiones que compartirán la UI y el núcleo.

pub mod agenda;
pub mod csv;
pub mod dubcard;
pub mod pdf_atril;
pub mod rtf;
pub mod srt;
pub mod xlm;
pub mod xlsx;

pub use agenda::{convocatoria_pdf_lines, convocatoria_rows, export_convocatorias_csv};
pub use csv::{write_csv, CsvOptions};
pub use dubcard::{export_dubcard_bmp, DubCardBmpOptions};
pub use pdf_atril::{export_pdf_atril, export_pdf_lines, PdfError, PdfOptions, PdfPageSize};
pub use rtf::export_rtf;
pub use srt::{
    export_srt, export_srt_auto, export_srt_from_takes, SrtExportError, SrtExportOptions,
};
pub use xlm::{export_xlm_estadillo, export_xlm_graph, export_xlm_subtitles};
pub use xlsx::{export_xlsx, XlsxError, XlsxProjectInfo};

/// Formato de exportación soportado.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ExportFormat {
    /// Guion de atril en PDF.
    PdfAtril,
    /// Libro Excel multi-hoja.
    Xlsx,
    /// CSV para Excel/TESI.
    Csv,
    /// Subtítulos SRT.
    Srt,
    /// Texto enriquecido legacy.
    Rtf,
    /// Exportación XLM legacy.
    Xlm,
    /// DubCard BMP.
    DubCardBmp,
    /// Imagen PNG moderna.
    Png,
}

impl ExportFormat {
    /// Extensión recomendada, sin punto.
    pub fn extension(self) -> &'static str {
        match self {
            ExportFormat::PdfAtril => "pdf",
            ExportFormat::Xlsx => "xlsx",
            ExportFormat::Csv => "csv",
            ExportFormat::Srt => "srt",
            ExportFormat::Rtf => "rtf",
            ExportFormat::Xlm => "xlm",
            ExportFormat::DubCardBmp => "bmp",
            ExportFormat::Png => "png",
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn formats_have_stable_extensions() {
        assert_eq!(ExportFormat::PdfAtril.extension(), "pdf");
        assert_eq!(ExportFormat::DubCardBmp.extension(), "bmp");
        assert_eq!(ExportFormat::Xlm.extension(), "xlm");
    }
}
