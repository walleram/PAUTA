//! Importadores modernos (SPEC.md §9.8).
//!
//! La implementación llega en F8; el enum fija los formatos que la UI puede
//! ofrecer sin acoplarse a los detalles de OOXML o SRT.

pub mod docx;
pub mod srt;

pub use docx::{import_docx_bytes, DocxImportError, DocxImportOptions, DocxImportResult};
pub use srt::{
    import_srt, import_srt_bytes, ms_to_timecode, parse_srt, SrtCue, SrtDocument, SrtImportError,
    SrtImportOptions, SrtImportReport, SrtImportResult, SrtLanguage, SrtWarning,
};

/// Formato de importación.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ImportFormat {
    /// Subtítulos SubRip.
    Srt,
    /// Documento Word OOXML.
    Docx,
}

impl ImportFormat {
    /// Extensión esperada, sin punto.
    pub fn extension(self) -> &'static str {
        match self {
            ImportFormat::Srt => "srt",
            ImportFormat::Docx => "docx",
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn formats_have_stable_extensions() {
        assert_eq!(ImportFormat::Srt.extension(), "srt");
        assert_eq!(ImportFormat::Docx.extension(), "docx");
    }
}
