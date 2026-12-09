import { insertMacros, macroBank } from "../data/demo";
import type { TakeMode } from "../lib/macros";

const groupLabels: Record<string, string> = {
  edición: "Edición",
  texto: "Texto",
  tiempo: "Tiempo",
  estructura: "Estructura",
  ajuste: "Ajuste",
};

interface MacroBarProps {
  mode: TakeMode;
  onRun: (id: string) => void;
  compact?: boolean;
}

export function MacroBar({ mode, onRun, compact = false }: MacroBarProps) {
  return (
    <div className={compact ? "border-b border-line bg-surface-1/95 px-2 py-1.5" : "border-b border-line bg-surface-1/95 px-3 py-2 backdrop-blur"}>
      <div className={compact ? "mb-1 flex items-center gap-2" : "mb-1.5 flex items-center gap-2"}>
        <span className="pt-label">Macros rápidas</span>
        <span className="hidden text-[9px] text-ink-3 xl:inline">F1–F12 · actúan sobre la selección del guion</span>
        <span className="ml-auto rounded border border-line bg-surface-2 px-1.5 py-0.5 font-mono text-[9px] text-brass">
          {mode}
        </span>
      </div>
      <div className={compact ? "flex gap-1 overflow-x-auto pb-0.5" : "grid grid-cols-4 gap-1 xl:grid-cols-6"}>
        {macroBank.map((macro) => (
          <button
            key={macro.id}
            type="button"
            onClick={() => onRun(macro.id)}
            title={`${macro.key} · ${macro.hint}`}
            className={[
              "group flex flex-col gap-0.5 rounded-md border border-line bg-surface-2 px-2 py-1 text-left transition-colors hover:border-brass/45 hover:bg-surface-3 active:bg-surface-4",
              compact ? "min-w-[46px] flex-1" : "min-w-0",
            ].join(" ")}
          >
            <span className="flex items-center justify-between gap-1">
              <span className="rounded bg-surface-4 px-1 py-0.5 font-mono text-[9px] text-brass">
                {macro.key}
              </span>
              {!compact ? (
                <span className="hidden truncate text-[8px] uppercase tracking-[0.08em] text-ink-3 2xl:inline">
                  {groupLabels[macro.group] ?? macro.group}
                </span>
              ) : null}
            </span>
            <span className="truncate text-[10px] font-medium text-ink">{macro.label}</span>
          </button>
        ))}
      </div>
      <div className={compact ? "mt-1 flex gap-1 overflow-x-auto" : "mt-1.5 flex flex-wrap gap-1"}>
        {insertMacros.map((macro) => (
          <button
            key={macro.id}
            type="button"
            onClick={() => onRun(macro.id)}
            title={`${macro.key} · insertar ${macro.text || "texto vacío"}${macro.appendTab ? " + TAB" : ""}`}
            className="flex items-center gap-1.5 rounded border border-line bg-surface-2 px-2 py-1 text-[9px] text-ink-3 transition-colors hover:border-brass/35 hover:text-ink-2"
          >
            <span className="font-mono text-[8px] text-brass">{macro.key}</span>
            <span className="font-mono">{macro.text || "∅"}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
