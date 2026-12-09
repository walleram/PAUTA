import { Icon } from "./Icons";
import type { ImportDto } from "../lib/ipc";

interface ImportPreviewDialogProps {
  preview: ImportDto | null;
  onClose: () => void;
  onApply: (mode: "replace" | "append") => void;
}

export function ImportPreviewDialog({ preview, onClose, onApply }: ImportPreviewDialogProps) {
  if (!preview) return null;
  const name = preview.path.split(/[\\/]/).pop() || preview.path;
  const title = preview.kind === "docx" ? "Importar documento Word" : "Importar subtítulos SRT";

  return (
    <div className="fixed inset-0 z-[96] flex items-center justify-center bg-black/60 px-4 backdrop-blur-[5px]">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex max-h-[92vh] w-full max-w-[1100px] flex-col overflow-hidden rounded-xl border border-line-strong bg-surface-2 shadow-dialog"
      >
        <header className="flex items-center gap-3 border-b border-line px-4 py-3">
          <Icon name="download" size={15} />
          <div className="min-w-0 flex-1">
            <div className="pt-label">Importación no destructiva</div>
            <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
            <div className="mt-0.5 truncate font-mono text-[9px] text-ink-3">{name}</div>
          </div>
          <button type="button" className="pt-button h-7 px-2" onClick={onClose} aria-label="Cerrar">
            ✕
          </button>
        </header>

        <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-2 text-[10px] text-ink-3">
          <span>
            <span className="text-ink-2">{preview.imported}</span>{" "}
            {preview.kind === "docx" ? "párrafos" : "cues"}
          </span>
          {preview.duplicates > 0 ? <span>{preview.duplicates} duplicados</span> : null}
          {preview.skipped > 0 ? <span>{preview.skipped} omitidos</span> : null}
          {preview.characters.length > 0 ? (
            <span>{preview.characters.length} personajes detectados</span>
          ) : null}
          {preview.warnings.length > 0 ? (
            <span className="text-warning">{preview.warnings.length} avisos</span>
          ) : null}
          <span className="ml-auto">Revisa el resultado antes de tocar el guion actual</span>
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-hidden p-3 md:grid-cols-2">
          <section className="flex min-h-0 flex-col">
            <div className="mb-1 flex items-center justify-between">
              <span className="pt-label">Original importado</span>
              <span className="font-mono text-[9px] text-ink-3">
                {preview.original.split("\n").length} líneas
              </span>
            </div>
            <pre className="min-h-[260px] flex-1 overflow-auto whitespace-pre-wrap rounded-md border border-line bg-surface-1 p-3 font-script text-[10px] leading-[1.7] text-ink-2">
              {preview.original.slice(0, 30_000)}
            </pre>
          </section>
          <section className="flex min-h-0 flex-col">
            <div className="mb-1 flex items-center justify-between">
              <span className="pt-label">Resultado para PAU·TA</span>
              <span className="font-mono text-[9px] text-ink-3">
                {preview.text.split("\n").length} líneas
              </span>
            </div>
            <pre className="min-h-[260px] flex-1 overflow-auto whitespace-pre-wrap rounded-md border border-brass/30 bg-canvas p-3 font-script text-[10px] leading-[1.7] text-ink-2">
              {preview.text.slice(0, 30_000)}
            </pre>
          </section>
        </div>

        {preview.warnings.length > 0 ? (
          <div className="mx-3 mb-2 max-h-20 overflow-y-auto rounded-md border border-warning/30 bg-warning/10 px-3 py-2 text-[9px] leading-relaxed text-warning">
            {preview.warnings.slice(0, 20).map((warning, index) => (
              <div key={index}>{warning}</div>
            ))}
          </div>
        ) : null}

        <footer className="flex items-center justify-between gap-2 border-t border-line px-4 py-3">
          <span className="text-[9px] text-ink-3">
            El archivo original no se modifica; se crea un backup al guardar.
          </span>
          <div className="flex gap-2">
            <button type="button" className="pt-button h-8 px-3" onClick={onClose}>
              Cancelar
            </button>
            <button type="button" className="pt-button h-8 px-3" onClick={() => onApply("append")}>
              Añadir al final
            </button>
            <button type="button" className="pt-button-primary h-8 px-4" onClick={() => onApply("replace")}>
              Reemplazar guion
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
