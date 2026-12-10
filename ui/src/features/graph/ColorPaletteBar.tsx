import { useEffect, useRef, useState } from "react";
import {
  CHART_COLORS,
  NO_COLOR,
  chartColorMeta,
  getColorLabel,
} from "../../constants/chartColors";
import { cx } from "../../lib/format";

export interface UsedChartColor {
  hex: string;
  takes: number;
}

interface ColorPaletteBarProps {
  selectedHex: string;
  eraseMode: boolean;
  onSelectColor: (hex: string) => void;
  onErase: () => void;
  counts: Record<string, number>;
  usedColors: UsedChartColor[];
  labels: Record<string, string>;
  onLabelChange: (hex: string, label: string) => void;
  paintMode: "mark" | "color";
  onPaintMode: (mode: "mark" | "color") => void;
  variant: "studio" | "classic";
  hint?: string;
}

/**
 * Barra de color de El Gráfico.
 *
 * Muestras rápidas + popover con los 16 colores del catálogo, selector libre,
 * goma de borrar y leyenda editable de convocatorias por color.
 */
export function ColorPaletteBar({
  selectedHex,
  eraseMode,
  onSelectColor,
  onErase,
  counts,
  usedColors,
  labels,
  onLabelChange,
  paintMode,
  onPaintMode,
  variant,
  hint,
}: ColorPaletteBarProps) {
  const classic = variant === "classic";
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [legendOpen, setLegendOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const selected = chartColorMeta(selectedHex);
  const totalByColor = (hex: string) => counts[hex.toLowerCase()] ?? 0;

  useEffect(() => {
    if (!paletteOpen && !legendOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setPaletteOpen(false);
        setLegendOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setPaletteOpen(false);
        setLegendOpen(false);
      }
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [paletteOpen, legendOpen]);

  const legendEntries = (() => {
    const map = new Map<string, UsedChartColor>();
    for (const entry of usedColors) {
      const hex = chartColorMeta(entry.hex)?.hex;
      if (!hex) continue;
      const current = map.get(hex);
      map.set(hex, { hex, takes: (current?.takes ?? 0) + entry.takes });
    }
    for (const hex of Object.keys(labels)) {
      const normalized = chartColorMeta(hex)?.hex;
      if (normalized && !map.has(normalized)) {
        map.set(normalized, { hex: normalized, takes: 0 });
      }
    }
    return Array.from(map.values()).sort(
      (left, right) => right.takes - left.takes || left.hex.localeCompare(right.hex),
    );
  })();

  const swatchClass = cx(
    "relative h-4 w-4 shrink-0 rounded-[2px] border transition-transform hover:scale-110 focus-visible:outline-none",
    classic ? "border-black/55" : "border-black/45",
  );

  const selectColor = (hex: string) => {
    onSelectColor(hex);
    setPaletteOpen(false);
  };
  const eraseColor = () => {
    onErase();
    setPaletteOpen(false);
  };

  const quickColors = (() => {
    const base = CHART_COLORS.slice(0, 8);
    if (!selected || base.some((color) => color.hex === selected.hex)) return base;
    return [...base, selected];
  })();

  return (
    <div
      ref={rootRef}
      className={cx(
        "relative flex flex-wrap items-center gap-1.5",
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
          "hidden min-w-[112px] max-w-[170px] truncate rounded border px-1.5 py-0.5 font-mono text-[8px] sm:inline",
          classic
            ? "border-[#a8a49c] bg-white text-[#333]"
            : "border-line bg-surface-2 text-ink-2",
        )}
        title={eraseMode ? "Goma de borrar" : getColorLabel(selectedHex, labels)}
      >
        {eraseMode ? "Goma de borrar" : getColorLabel(selectedHex, labels)}
      </span>

      <div className="flex flex-wrap items-center gap-1">
        {quickColors.map((color) => {
          const active = !eraseMode && selectedHex.toLowerCase() === color.hex;
          const count = totalByColor(color.hex);
          return (
            <button
              key={color.id}
              type="button"
              onClick={() => selectColor(color.hex)}
              title={`${color.name} · ${count} takes asignados`}
              aria-label={`Color ${color.name}, ${count} takes`}
              aria-pressed={active}
              className={cx(swatchClass, active && "scale-110 ring-2 ring-offset-1")}
              style={{
                background: color.hex,
                boxShadow: active
                  ? `0 0 0 2px ${color.textHex}`
                  : "inset 0 1px 0 rgb(255 255 255 / 35%)",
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

      <div className="relative">
        <button
          type="button"
          onClick={() => {
            setPaletteOpen((value) => !value);
            setLegendOpen(false);
          }}
          aria-expanded={paletteOpen}
          className={cx(
            "rounded border px-1.5 py-0.5 font-mono text-[8px] transition-colors",
            classic
              ? "border-[#8c8c88] bg-white text-[#444] hover:bg-[#f7f7f5]"
              : "border-line bg-surface-2 text-ink-3 hover:border-line-strong hover:text-ink-2",
            paletteOpen && (classic ? "border-[#222] font-semibold" : "border-brass/60 text-brass"),
          )}
        >
          Paleta completa
        </button>
        {paletteOpen ? (
          <div
            className={cx(
              "absolute left-0 top-full z-[80] mt-1 w-[286px] rounded-md border p-2 shadow-xl",
              classic
                ? "border-[#8c8c88] bg-[#f4f2ee] text-[#222]"
                : "border-line-strong bg-surface-1 text-ink shadow-dialog",
            )}
            role="dialog"
            aria-label="Paleta completa de colores"
          >
            <div className="grid grid-cols-4 gap-1">
              {CHART_COLORS.map((color) => {
                const active = !eraseMode && selectedHex.toLowerCase() === color.hex;
                return (
                  <button
                    key={color.id}
                    type="button"
                    onClick={() => selectColor(color.hex)}
                    className={cx(
                      "flex items-center gap-1.5 rounded border px-1 py-1 text-left text-[9px] transition-colors",
                      active
                        ? classic
                          ? "border-[#222] bg-white font-semibold"
                          : "border-brass/60 bg-surface-3 text-ink"
                        : classic
                          ? "border-transparent hover:border-[#a8a49c] hover:bg-white"
                          : "border-transparent hover:border-line hover:bg-surface-2",
                    )}
                  >
                    <span
                      className="h-3.5 w-3.5 shrink-0 rounded-[2px] border border-black/30"
                      style={{ background: color.hex }}
                    />
                    <span className="min-w-0 truncate">{color.name}</span>
                  </button>
                );
              })}
            </div>
            <div
              className={cx(
                "mt-2 flex items-center gap-2 border-t pt-2",
                classic ? "border-[#c9c5bd]" : "border-line",
              )}
            >
              <label
                className={cx(
                  "flex items-center gap-1 rounded border px-1 py-0.5",
                  classic ? "border-[#a8a49c] bg-white" : "border-line bg-surface-2",
                )}
                title="Selector de color libre"
              >
                <span className={cx("font-mono text-[8px]", classic ? "text-[#555]" : "text-ink-3")}>
                  LIBRE
                </span>
                <input
                  type="color"
                  value={selected?.hex || "#2563eb"}
                  onChange={(event) => selectColor(event.target.value)}
                  className="h-4 w-6 cursor-pointer border-0 bg-transparent p-0"
                  aria-label="Color libre"
                />
              </label>
              <button
                type="button"
                onClick={eraseColor}
                aria-pressed={eraseMode}
                className={cx(
                  "ml-auto rounded border px-1.5 py-0.5 font-mono text-[8px]",
                  eraseMode
                    ? classic
                      ? "border-[#222] bg-white font-semibold text-[#111]"
                      : "border-brass/60 bg-surface-3 text-brass"
                    : classic
                      ? "border-[#8c8c88] bg-white text-[#444] hover:bg-[#f7f7f5]"
                      : "border-line bg-surface-2 text-ink-3 hover:text-ink-2",
                )}
              >
                Goma de borrar
              </button>
            </div>
          </div>
        ) : null}
      </div>

      <div className="relative">
        <button
          type="button"
          onClick={() => {
            setLegendOpen((value) => !value);
            setPaletteOpen(false);
          }}
          aria-expanded={legendOpen}
          className={cx(
            "rounded border px-1.5 py-0.5 font-mono text-[8px] transition-colors",
            classic
              ? "border-[#8c8c88] bg-white text-[#444] hover:bg-[#f7f7f5]"
              : "border-line bg-surface-2 text-ink-3 hover:border-line-strong hover:text-ink-2",
            legendOpen && (classic ? "border-[#222] font-semibold" : "border-brass/60 text-brass"),
          )}
        >
          Leyenda
        </button>
        {legendOpen ? (
          <div
            className={cx(
              "absolute left-0 top-full z-[80] mt-1 w-[320px] rounded-md border p-2 shadow-xl",
              classic
                ? "border-[#8c8c88] bg-[#f4f2ee] text-[#222]"
                : "border-line-strong bg-surface-1 text-ink shadow-dialog",
            )}
            role="dialog"
            aria-label="Leyenda de colores de convocatorias"
          >
            <div className={cx("font-mono text-[8px] uppercase tracking-[0.1em]", classic ? "text-[#555]" : "text-ink-3")}>
              Nombre de cada color usado
            </div>
            {legendEntries.length === 0 ? (
              <div className={cx("mt-2 text-[10px]", classic ? "text-[#666]" : "text-ink-3")}>
                Aún no hay colores usados en el proyecto.
              </div>
            ) : (
              <div className="mt-1.5 max-h-[260px] space-y-1 overflow-y-auto pr-1">
                {legendEntries.map((entry) => (
                  <label key={entry.hex} className="flex items-center gap-1.5">
                    <span
                      className="h-3.5 w-3.5 shrink-0 rounded-[2px] border border-black/30"
                      style={{ background: entry.hex }}
                    />
                    <span className={cx("w-[64px] shrink-0 truncate font-mono text-[8px]", classic ? "text-[#555]" : "text-ink-3")}>
                      {entry.hex}
                    </span>
                    <span className={cx("w-[62px] shrink-0 truncate text-[9px]", classic ? "text-[#333]" : "text-ink-2")}>
                      {chartColorMeta(entry.hex)?.name ?? "Libre"}
                    </span>
                    <input
                      value={labels[entry.hex] ?? ""}
                      onChange={(event) => onLabelChange(entry.hex, event.target.value)}
                      placeholder="Ej. Lunes Mañana"
                      className={cx(
                        "h-6 min-w-0 flex-1 rounded border px-1 text-[9px] focus:outline-none",
                        classic
                          ? "border-[#a8a49c] bg-white focus:border-[#2f6fc4]"
                          : "border-line bg-surface-2 text-ink focus:border-brass",
                      )}
                    />
                  </label>
                ))}
              </div>
            )}
          </div>
        ) : null}
      </div>

      {eraseMode ? null : (
        <button
          type="button"
          onClick={eraseColor}
          title={NO_COLOR.name}
          className={cx(
            "shrink-0 rounded border px-1.5 py-0.5 font-mono text-[8px]",
            classic
              ? "border-[#8c8c88] bg-white text-[#444] hover:bg-[#f7f7f5]"
              : "border-line bg-surface-2 text-ink-3 hover:border-line-strong hover:text-ink-2",
          )}
        >
          Borrar
        </button>
      )}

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
                  ? "Clic o arrastre en celda aplica la marca seleccionada"
                  : "Clic o arrastre en celda aplica el color seleccionado"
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
