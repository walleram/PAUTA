import { useEffect, useRef, useState } from "react";
import { cx } from "../lib/format";
import { formatFpsLabel, fpsValue, normalizeFpsInput, STANDARD_FPS } from "../lib/timecode";
import { Icon } from "./Icons";

type FpsVariant = "titlebar" | "panel" | "classic" | "classic-chip";

interface FpsSelectorProps {
  fps: string;
  dropFrame?: boolean;
  onChange: (fps: string) => void;
  variant?: FpsVariant;
  placement?: "up" | "down";
  align?: "left" | "right";
  className?: string;
}

/**
 * Selector de FPS del proyecto.
 *
 * Muestra los estándares de doblaje y permite entrada manual. El cambio lo
 * procesa `StudioContext.setFps`, que recalcula el offset de TC con la última
 * referencia calibrada.
 */
export function FpsSelector({
  fps,
  dropFrame = false,
  onChange,
  variant = "panel",
  placement = "down",
  align = "right",
  className,
}: FpsSelectorProps) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(fps);
  const rootRef = useRef<HTMLDivElement>(null);
  const display = formatFpsLabel(fps);
  const value = fpsValue(fps);
  const classic = variant === "classic" || variant === "classic-chip";

  useEffect(() => {
    if (open) setDraft(fps);
  }, [fps, open]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
      }
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const commit = (next: string) => {
    const normalized = normalizeFpsInput(next);
    if (!normalized) return;
    onChange(normalized);
    setOpen(false);
  };

  const trigger =
    variant === "classic" ? (
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-haspopup="listbox"
        aria-expanded={open}
        title={`${display} fps${dropFrame ? " · DF" : ""} · cambiar FPS`}
        className="mr2-tech-readout h-full w-full cursor-pointer text-left transition-colors hover:border-[#94A3B8]"
      >
        <span
          className="mr2-tech-value"
          style={{ fontSize: display.length > 4 ? 10 : 15 }}
        >
          {display}
        </span>
        <span className="mr2-tech-meter">
          <span style={{ width: "18%" }} />
        </span>
        <span className="mr2-tech-label">FPS ▾</span>
      </button>
    ) : variant === "classic-chip" ? (
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-haspopup="listbox"
        aria-expanded={open}
        title={`${display} fps${dropFrame ? " · DF" : ""} · cambiar FPS`}
        className="mr2-fps-chip cursor-pointer transition-colors hover:border-[#94A3B8] hover:text-[#F1F5F9]"
      >
        {display} FPS ▾
      </button>
    ) : (
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-haspopup="listbox"
        aria-expanded={open}
        title={`${display} fps${dropFrame ? " · DF" : ""} · cambiar FPS`}
        className={cx(
          "flex items-center gap-1 rounded font-mono text-[9px] tabular-nums transition-colors",
          variant === "titlebar"
            ? "px-1 py-0.5 text-ink-2 hover:bg-surface-3 hover:text-ink"
            : "border border-line bg-surface-3 px-1.5 py-0.5 text-ink-2 hover:border-line-strong hover:text-ink",
          className,
        )}
      >
        <span>{display}</span>
        <span className="text-[8px] uppercase tracking-[0.06em] opacity-70">fps</span>
        {dropFrame ? <span className="text-[8px] text-brass">DF</span> : null}
        <Icon name="chevron" size={9} className="rotate-90" />
      </button>
    );

  return (
    <div ref={rootRef} className={cx("relative", className)}>
      {trigger}
      {open ? (
        <div
          role="listbox"
          aria-label="Frecuencia de fotogramas"
          className={cx(
            "absolute z-[140] w-[236px] rounded-md border p-2 shadow-xl",
            placement === "up" ? "bottom-full mb-1" : "top-full mt-1",
            align === "left" ? "left-0" : "right-0",
            classic
              ? "border-[#52607A] bg-[#1E2430] text-[#F1F5F9]"
              : "border-line-strong bg-surface-1 text-ink shadow-dialog",
          )}
        >
          <div className="grid grid-cols-4 gap-1">
            {STANDARD_FPS.map((option) => {
              const active = Math.abs(fpsValue(option) - value) < 0.001;
              return (
                <button
                  key={option}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => commit(option)}
                  className={cx(
                    "rounded border px-1 py-1.5 font-mono text-[10px] tabular-nums transition-colors",
                    active
                      ? classic
                        ? "border-[#94A3B8] bg-[#334155] font-semibold text-white"
                        : "border-brass/60 bg-brass/10 font-semibold text-brass"
                      : classic
                        ? "border-[#475569] bg-[#171D27] text-[#CBD5E1] hover:border-[#94A3B8] hover:text-white"
                        : "border-line bg-surface-2 text-ink-2 hover:border-line-strong hover:text-ink",
                  )}
                >
                  {option}
                </button>
              );
            })}
          </div>
          <label
            className={cx(
              "mt-2 flex items-center gap-1 border-t pt-2",
              classic ? "border-[#475569]" : "border-line",
            )}
          >
            <span
              className={cx(
                "shrink-0 font-mono text-[8px] uppercase tracking-[0.08em]",
                classic ? "text-[#94A3B8]" : "text-ink-3",
              )}
            >
              Manual
            </span>
            <input
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  commit(draft);
                }
                if (event.key === "Escape") {
                  event.preventDefault();
                  setOpen(false);
                }
              }}
              inputMode="decimal"
              spellCheck={false}
              aria-label="FPS manual"
              className={cx(
                "h-6 min-w-0 flex-1 rounded border px-1 font-mono text-[10px] tabular-nums focus:outline-none",
                classic
                  ? "border-[#475569] bg-[#11141B] text-[#F1F5F9] focus:border-[#94A3B8]"
                  : "border-line bg-surface-2 text-ink focus:border-brass",
              )}
            />
            <button
              type="button"
              onClick={() => commit(draft)}
              className={cx(
                "rounded border px-1.5 py-1 font-mono text-[8px] uppercase",
                classic
                  ? "border-[#52607A] bg-[#334155] text-white hover:border-[#94A3B8]"
                  : "border-line bg-surface-2 text-ink-2 hover:border-brass/60 hover:text-brass",
              )}
            >
              OK
            </button>
          </label>
          <div
            className={cx(
              "mt-1.5 font-mono text-[8px]",
              classic ? "text-[#94A3B8]" : "text-ink-3",
            )}
          >
            NDF nominal {Math.round(value)} · real {value.toFixed(3)}
          </div>
        </div>
      ) : null}
    </div>
  );
}
