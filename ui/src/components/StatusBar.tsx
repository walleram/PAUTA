import { formatNumber } from "../lib/format";
import { formatMinutes } from "../lib/timecode";
import type { ProjectCounters } from "../types";

interface StatusBarProps {
  counters: ProjectCounters;
  selection?: string;
  message?: string;
  estimatedMinutes?: number;
}

export function StatusBar({ counters, selection, message, estimatedMinutes }: StatusBarProps) {
  return (
    <footer className="flex h-7 shrink-0 items-center gap-3 border-t border-line bg-surface-1 px-3 text-[10px] text-ink-3">
      <span className="flex items-center gap-1.5">
        <span className="text-ink-2">Takes</span>
        <strong className="font-mono font-medium tabular-nums text-ink">{formatNumber(counters.takes)}</strong>
      </span>
      <span className="text-line-strong">·</span>
      <span>
        <strong className="font-mono font-medium tabular-nums text-ink-2">{formatNumber(counters.effective)}</strong>{" "}
        efectivos
      </span>
      <span className="text-line-strong">·</span>
      <span className="text-revision">
        <strong className="font-mono font-medium tabular-nums">{formatNumber(counters.revisions)}</strong> rev.
      </span>
      <span className="text-line-strong">·</span>
      <span>
        Líneas <strong className="font-mono font-medium tabular-nums text-ink-2">{formatNumber(counters.lines)}</strong>
      </span>
      <span className="text-line-strong">·</span>
      <span className="hidden sm:inline">
        Diálogo <strong className="font-mono font-medium tabular-nums text-ink-2">{formatNumber(counters.dialogue)}</strong>
      </span>
      <span className="hidden text-line-strong sm:inline">·</span>
      <span className="hidden sm:inline">
        <strong className="font-mono font-medium tabular-nums text-ink-2">{counters.characters}</strong> personajes
      </span>
      {estimatedMinutes !== undefined ? (
        <>
          <span className="text-line-strong">·</span>
          <span className="text-info">
            Est. <strong className="font-mono font-medium tabular-nums">{formatMinutes(estimatedMinutes)}</strong>
          </span>
        </>
      ) : null}

      {counters.missingTc > 0 ? (
        <button
          type="button"
          className="rounded bg-warning/10 px-1.5 py-0.5 text-warning transition-colors hover:bg-warning/20"
          title="Takes sin código de tiempo"
        >
          {counters.missingTc} sin TC
        </button>
      ) : null}

      <div className="ml-auto flex items-center gap-3">
        {selection ? (
          <span className="hidden tabular-nums text-ink-2 md:inline">Sel. {selection}</span>
        ) : null}
        {message ? <span className="text-ink-2">{message}</span> : null}
        <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-ink-3">PAU◉TA Studio</span>
      </div>
    </footer>
  );
}
