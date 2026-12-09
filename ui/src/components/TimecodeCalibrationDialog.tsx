import { useEffect, useMemo, useRef, useState } from "react";
import { normalizeTimecodeInput, timecodeToFrames } from "../lib/timecode";
import type { TcOffsetSource } from "../types";

interface TimecodeCalibrationDialogProps {
  open: boolean;
  currentTc: string;
  /** Fotograma relativo al inicio del archivo (MediaTime), sin offset. */
  videoFrame: number;
  fps: string;
  dropFrame: boolean;
  offsetFrames: number;
  source: TcOffsetSource;
  onConfirm: (targetTc: string) => void;
  onClose: () => void;
}

const sourceLabel: Record<TcOffsetSource, string> = {
  none: "Sin TC embebido",
  embedded: "Start TC embebido",
  manual: "Calibración manual",
};

/**
 * Diálogo rápido de calibración de TC estilo MR2.
 *
 * El operador escribe el TC que aparece quemado en la imagen para el
 * fotograma actual; el reproductor calcula
 * `tcOffsetFrames = targetFrames - currentVideoFrame` sin mover el vídeo.
 */
export function TimecodeCalibrationDialog({
  open,
  currentTc,
  videoFrame,
  fps,
  dropFrame,
  offsetFrames,
  source,
  onConfirm,
  onClose,
}: TimecodeCalibrationDialogProps) {
  const [draft, setDraft] = useState(currentTc);
  const inputRef = useRef<HTMLInputElement>(null);

  const options = useMemo(
    () => ({ fps: Number.parseFloat(fps) || 25, dropFrame }),
    [fps, dropFrame],
  );

  useEffect(() => {
    if (!open) return;
    setDraft(currentTc);
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 30);
    return () => window.clearTimeout(timer);
  }, [currentTc, open]);

  const normalized = useMemo(() => normalizeTimecodeInput(draft, options), [draft, options]);
  const targetFrames = useMemo(
    () => (normalized ? timecodeToFrames(normalized, options) : null),
    [normalized, options],
  );
  const nextOffset = targetFrames === null ? null : targetFrames - videoFrame;

  if (!open) return null;

  const submit = () => {
    if (!normalized) return;
    onConfirm(normalized);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/60 px-4 backdrop-blur-[4px]"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-label="Calibrar timecode"
        className="w-full max-w-[420px] rounded-xl border border-line-strong bg-surface-2 p-5 shadow-dialog"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            onClose();
          }
        }}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="pt-label text-brass">Syncro / TC</div>
            <h2 className="mt-1 text-[16px] font-semibold text-ink">Calibrar timecode</h2>
          </div>
          <span className="rounded border border-line bg-surface-3 px-1.5 py-0.5 font-mono text-[10px] text-ink-3">
            {fps} fps{dropFrame ? " · DF" : ""}
          </span>
        </div>

        <p className="mt-2 text-[11px] leading-relaxed text-ink-3">
          Escribe el TC quemado en la imagen para el fotograma actual. El vídeo no se mueve y
          todos los takes usarán este nuevo offset.
        </p>

        <label className="mt-4 block">
          <span className="pt-label">TC de destino</span>
          <input
            ref={inputRef}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="01043715 o 01:04:37:15"
            inputMode="numeric"
            autoComplete="off"
            spellCheck={false}
            aria-label="Timecode de destino"
            className="mt-1 w-full rounded-md border border-line-strong bg-surface-1 px-3 py-2 font-mono text-[22px] tabular-nums tracking-[0.08em] text-ink focus:border-brass focus:outline-none"
          />
        </label>

        <div className="mt-2 grid gap-1 rounded-md border border-line bg-surface-1 px-3 py-2 font-mono text-[10px] text-ink-3">
          <div className="flex justify-between gap-3">
            <span>TC actual</span>
            <span className="text-ink-2">{currentTc}</span>
          </div>
          <div className="flex justify-between gap-3">
            <span>Frame de vídeo</span>
            <span className="text-ink-2">{videoFrame.toLocaleString("es-ES")}</span>
          </div>
          <div className="flex justify-between gap-3">
            <span>Offset resultante</span>
            <span className={nextOffset === null ? "text-danger" : "text-brass"}>
              {nextOffset === null
                ? normalized
                  ? "inválido"
                  : "—"
                : `${nextOffset >= 0 ? "+" : ""}${nextOffset.toLocaleString("es-ES")} frames`}
            </span>
          </div>
          <div className="flex justify-between gap-3">
            <span>Origen</span>
            <span className="text-ink-2">
              {sourceLabel[source]}
              {source !== "none" ? ` · ${offsetFrames >= 0 ? "+" : ""}${offsetFrames} f` : ""}
            </span>
          </div>
        </div>

        {draft.trim() && !normalized ? (
          <p className="mt-2 font-mono text-[10px] text-danger">
            TC no válido. Usa `01043715` o `01:04:37:15`.
          </p>
        ) : null}

        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className="pt-button h-8 px-3" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="submit"
            disabled={!normalized}
            className="pt-button-primary h-8 px-4 disabled:cursor-not-allowed disabled:opacity-40"
            title="Aplicar TC al fotograma actual (Enter)"
          >
            Calibrar
          </button>
        </div>
      </form>
    </div>
  );
}
