import { useEffect, useRef } from "react";

interface ConfirmUnsavedDialogProps {
  open: boolean;
  /** Título del proyecto, para que el aviso sea inequívoco. */
  projectTitle: string;
  /** `true` mientras se está escribiendo el proyecto en disco. */
  busy?: boolean;
  onSave: () => void;
  onDiscard: () => void;
  onCancel: () => void;
}

/**
 * Diálogo reutilizable de "cambios sin guardar".
 *
 * Accesibilidad:
 * - `role="dialog"` + `aria-modal` + `aria-labelledby`/`aria-describedby`.
 * - Foco inicial en el botón primario ("Guardar").
 * - `Enter` = Guardar, `Esc` = Cancelar (capturados en fase de captura para
 *   que no los consuman los atajos globales de la app).
 * - Foco atrapado entre los tres botones mientras el diálogo está abierto.
 */
export function ConfirmUnsavedDialog({
  open,
  projectTitle,
  busy = false,
  onSave,
  onDiscard,
  onCancel,
}: ConfirmUnsavedDialogProps) {
  const saveRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const discardRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    // Espera al siguiente frame para que el diálogo ya esté montado.
    const frame = window.requestAnimationFrame(() => saveRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        if (!busy) onCancel();
        return;
      }
      if (event.key === "Enter") {
        event.preventDefault();
        event.stopPropagation();
        if (!busy) onSave();
        return;
      }
      if (event.key === "Tab") {
        // Atrapa el foco dentro del diálogo.
        const focusable = [cancelRef.current, discardRef.current, saveRef.current].filter(
          (element): element is HTMLButtonElement => Boolean(element),
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const active = document.activeElement;
        if (event.shiftKey && active === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && active === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open, busy, onCancel, onSave]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/55 px-4 backdrop-blur-[6px]">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-unsaved-title"
        aria-describedby="confirm-unsaved-description"
        aria-busy={busy}
        className="w-full max-w-[440px] rounded-xl border border-line-strong bg-surface-2 p-5 shadow-dialog"
      >
        <div className="pt-label">Proyecto sin guardar</div>
        <h2 id="confirm-unsaved-title" className="mt-1 text-[16px] font-semibold text-ink">
          ¿Guardar los cambios antes de continuar?
        </h2>
        <p id="confirm-unsaved-description" className="mt-2 text-[11px] leading-relaxed text-ink-3">
          Hay cambios sin guardar en <span className="font-medium text-ink-2">{projectTitle}</span>.
          Guarda el proyecto, descarta los cambios o cancela la operación.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            ref={cancelRef}
            type="button"
            className="pt-button h-8 px-3"
            disabled={busy}
            onClick={onCancel}
          >
            Cancelar
          </button>
          <button
            ref={discardRef}
            type="button"
            className="pt-button h-8 px-3 text-danger"
            disabled={busy}
            onClick={onDiscard}
          >
            No guardar
          </button>
          <button
            ref={saveRef}
            type="button"
            className="pt-button-primary h-8 px-4"
            disabled={busy}
            onClick={onSave}
          >
            {busy ? "Guardando…" : "Guardar"}
          </button>
        </div>
      </div>
    </div>
  );
}
