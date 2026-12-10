import { CONVOCATION_COLORS, NO_COLOR, colorMeta } from "../../lib/colors";
import { cx } from "../../lib/format";

interface ColorPaletteBarProps {
  selectedHex: string;
  onSelect: (hex: string) => void;
  counts: Record<string, number>;
  paintMode: "mark" | "color";
  onPaintMode: (mode: "mark" | "color") => void;
  variant: "studio" | "classic";
  hint?: string;
}

/**
 * Paleta de 32 colores de convocatoria con contador de takes por color.
 *
 * Las ocho primeras muestras son los colores clásicos de MR2. La muestra
 * seleccionada se aplica a la fila (clic en el color del personaje) o a la
 * celda/take (modo «Pintar celdas»).
 */
export function ColorPaletteBar({
  selectedHex,
  onSelect,
  counts,
  paintMode,
  onPaintMode,
  variant,
  hint,
}: ColorPaletteBarProps) {
  const selected = colorMeta(selectedHex);
  const classic = variant === "classic";
  const totalByColor = (hex: string) => counts[hex.toLowerCase()] ?? 0;

  return (
    <div
      className={cx(
        "flex flex-wrap items-center gap-1.5",
        classic
          ? "border-b border-[#8c8c88] bg-[#ece9e4] px-2 py-1"
          : "border-b border-line bg-surface-1 px-3 py-1.5",
      )}
    >
      <span
        className={cx(
          "shrink-0 font-semibold uppercase tracking-[0.12em]",
          classic ? "text-[9px] text-[#444]" : "pt-label",
        )}
      >
        Color
      </span>
      <span
        className={cx(
          "hidden min-w-[104px] truncate rounded border px-1.5 py-0.5 font-mono text-[8px] sm:inline",
          classic
            ? "border-[#a8a49c] bg-white text-[#333]"
            : "border-line bg-surface-2 text-ink-2",
        )}
        title={selected?.name ?? NO_COLOR.name}
      >
        {selected?.name ?? NO_COLOR.name}
      </span>

      <div className="flex flex-wrap items-center gap-1">
        {CONVOCATION_COLORS.map((color) => {
          const active = selectedHex.toLowerCase() === color.hex.toLowerCase();
          const count = totalByColor(color.hex);
          return (
            <button
              key={color.id}
              type="button"
              onClick={() => onSelect(active ? "" : color.hex)}
              title={`${color.name} · ${count} takes asignados${color.classic ? " · clásico MR2" : ""}`}
              aria-label={`Color ${color.name}, ${count} takes`}
              aria-pressed={active}
              className={cx(
                "relative h-4 w-4 shrink-0 rounded-[2px] border transition-transform hover:scale-110 focus-visible:outline-none",
                active && "scale-110 ring-2 ring-offset-1",
                classic
                  ? "border-black/55 focus-visible:ring-[#2f6fc4] ring-offset-[#ece9e4]"
                  : "border-black/45 focus-visible:ring-brass ring-offset-surface-1",
              )}
              style={{
                background: color.hex,
                boxShadow: active ? `0 0 0 2px ${color.textHex}` : "inset 0 1px 0 rgb(255 255 255 / 35%)",
              }}
            >
              {count > 0 ? (
                <span
                  className="absolute -right-1 -top-1 min-w-[10px] rounded-full px-[2px] text-center font-mono text-[6px] font-bold leading-[10px]"
                  style={{ background: color.borderHex, color: color.textHex }}
                >
                  {count > 99 ? "99" : count}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      <button
        type="button"
        onClick={() => onSelect("")}
        title={NO_COLOR.name}
        className={cx(
          "shrink-0 rounded border px-1.5 py-0.5 font-mono text-[8px]",
          classic
            ? "border-[#8c8c88] bg-white text-[#444] hover:bg-[#f7f7f5]"
            : "border-line bg-surface-2 text-ink-3 hover:border-line-strong hover:text-ink-2",
          !selectedHex && (classic ? "border-[#222] font-semibold text-[#111]" : "border-brass/60 text-brass"),
        )}
      >
        Sin color
      </button>

      <label
        className={cx(
          "flex shrink-0 items-center gap-1 rounded border px-1 py-0.5",
          classic ? "border-[#a8a49c] bg-white" : "border-line bg-surface-2",
        )}
        title="Selector de color libre"
      >
        <span className={cx("font-mono text-[8px]", classic ? "text-[#555]" : "text-ink-3")}>LIBRE</span>
        <input
          type="color"
          value={selected?.hex || "#2563eb"}
          onChange={(event) => onSelect(event.target.value)}
          className="h-4 w-6 cursor-pointer border-0 bg-transparent p-0"
          aria-label="Color libre"
        />
      </label>

      <div className={cx("ml-auto flex items-center gap-1", classic ? "text-[#444]" : "text-ink-3")}>
        <span className="hidden font-mono text-[8px] uppercase tracking-[0.1em] md:inline">Aplicar a</span>
        <div
          className={cx(
            "flex overflow-hidden rounded border",
            classic ? "border-[#8c8c88] bg-[#d4d0c8]" : "border-line bg-surface-2",
          )}
        >
          {(
            [
              ["mark", "Marcas"],
              ["color", "Celdas"],
            ] as const
          ).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              onClick={() => onPaintMode(mode)}
              className={cx(
                "px-1.5 py-0.5 font-mono text-[8px] uppercase tracking-[0.06em]",
                paintMode === mode
                  ? classic
                    ? "bg-white font-semibold text-[#111]"
                    : "bg-surface-4 text-brass"
                  : classic
                    ? "text-[#555] hover:bg-[#e3e0da]"
                    : "text-ink-3 hover:text-ink-2",
              )}
              title={
                mode === "mark"
                  ? "Clic en celda aplica la marca seleccionada"
                  : "Clic en celda aplica el color seleccionado al take"
              }
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {hint ? (
        <span className={cx("w-full font-mono text-[8px]", classic ? "text-[#666]" : "text-ink-3")}>{hint}</span>
      ) : null}
    </div>
  );
}
