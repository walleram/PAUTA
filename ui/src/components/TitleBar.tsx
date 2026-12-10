import { Icon } from "./Icons";
import { BrandMark, BrandWordmark } from "./Brand";
import { FpsSelector } from "./FpsSelector";
import { cx } from "../lib/format";
import type { LayoutMode, SaveState, Theme } from "../types";

interface TitleBarProps {
  project: string;
  tc: string;
  fps: string;
  dropFrame: boolean;
  onFpsChange: (fps: string) => void;
  saveState: SaveState;
  theme: Theme;
  onToggleTheme: () => void;
  onOpenPalette: () => void;
  onSave: () => void;
  syncOk?: boolean;
  layout: LayoutMode;
  onToggleLayout: () => void;
  sidebarVisible: boolean;
  onToggleSidebar: () => void;
  followCursor: boolean;
  autoScroll: boolean;
  onToggleFollowCursor: () => void;
  onToggleAutoScroll: () => void;
  /** Vista Clásica: barra compacta, sin reloj ni chips (viven en el panel de vídeo). */
  compact?: boolean;
}

const saveLabel: Record<SaveState, string> = {
  saved: "Guardado",
  dirty: "Sin guardar",
  saving: "Guardando…",
  error: "Error al guardar",
};

const saveColor: Record<SaveState, string> = {
  saved: "text-success",
  dirty: "text-warning",
  saving: "text-info",
  error: "text-danger",
};

export function TitleBar({
  project,
  tc,
  fps,
  dropFrame,
  onFpsChange,
  saveState,
  theme,
  onToggleTheme,
  onOpenPalette,
  onSave,
  syncOk = true,
  layout,
  onToggleLayout,
  sidebarVisible,
  onToggleSidebar,
  followCursor,
  autoScroll,
  onToggleFollowCursor,
  onToggleAutoScroll,
  compact = false,
}: TitleBarProps) {
  return (
    <header
      data-tauri-drag-region
      className={cx(
        "flex shrink-0 items-center gap-3 border-b border-line bg-surface-1",
        compact ? "h-9 px-3" : "h-12 pl-4 pr-3",
      )}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <BrandMark size={compact ? 15 : 19} className="sm:hidden" />
        <BrandWordmark size={compact ? 14 : 17} className="hidden text-ink sm:inline-flex" />
        <span className="text-line-strong">/</span>
        <span className={cx("truncate font-medium text-ink", compact ? "text-[11px]" : "text-[12px]")}>
          {project}
        </span>
        <button
          type="button"
          onClick={onSave}
          className={`flex items-center gap-1.5 rounded px-1.5 py-0.5 text-[10px] ${saveColor[saveState]}`}
          title="Guardar proyecto (Ctrl/Cmd+S)"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-current" />
          {saveLabel[saveState]}
        </button>
      </div>

      <div className="ml-auto flex items-center gap-2">
        {!compact ? (
          <button
            type="button"
            onClick={onToggleSidebar}
            aria-pressed={!sidebarVisible}
            title={`${sidebarVisible ? "Plegar" : "Expandir"} barra lateral (⌘⇧B / Ctrl+Shift+B)`}
            className={[
              "flex items-center gap-1.5 rounded-md border px-2 py-1.5 text-[10px] transition-colors",
              sidebarVisible
                ? "border-line bg-surface-2 text-ink-3 hover:border-line-strong hover:text-ink"
                : "border-brand/40 bg-brand/10 text-brand",
            ].join(" ")}
          >
            <Icon name="panel" size={14} />
            <span className="hidden 2xl:inline">{sidebarVisible ? "Plegar menú" : "Expandir menú"}</span>
          </button>
        ) : null}

        <button
          type="button"
          onClick={onToggleLayout}
          aria-pressed={layout === "clasica"}
          className={cx(
            "flex items-center gap-2 rounded-md border border-brand bg-brand text-[11px] font-semibold text-white ring-2 ring-brand/20 transition-colors hover:bg-brand-strong",
            compact ? "px-2 py-1" : "px-2.5 py-1.5",
          )}
          title={`Alternar disposición (⌘⇧M / Ctrl+Shift+M) · ahora: ${layout === "clasica" ? "Clásica MR2" : "Estudio"}`}
        >
          <Icon name="switch" size={compact ? 12 : 14} />
          <span className="hidden text-[9px] font-medium uppercase tracking-[0.14em] text-white/75 sm:inline">
            Vista
          </span>
          <span>{layout === "clasica" ? "Clásica" : "Estudio"}</span>
          {!compact ? (
            <span className="hidden rounded border border-white/25 bg-white/15 px-1 font-mono text-[9px] font-normal text-white/85 2xl:inline-flex">
              ⌘⇧M
            </span>
          ) : null}
        </button>

        <div className="flex items-center gap-0.5 rounded-md border border-line bg-surface-2 p-0.5">
          <button
            type="button"
            onClick={onToggleFollowCursor}
            aria-pressed={followCursor}
            title="Seguir cursor en vídeo: al pulsar una línea o un take con TC, el vídeo salta a ese frame"
            className={[
              "rounded px-1.5 py-1 font-mono text-[9px] uppercase tracking-[0.08em] transition-colors",
              followCursor ? "bg-brass/15 text-brass" : "text-ink-3 hover:text-ink-2",
            ].join(" ")}
          >
            {compact ? "Seguir" : "Seguir cursor"}
          </button>
          <button
            type="button"
            onClick={onToggleAutoScroll}
            aria-pressed={autoScroll}
            title="Auto-seguir TC: el guion acompaña al take activo del vídeo (se pausa al escribir)"
            className={[
              "rounded px-1.5 py-1 font-mono text-[9px] uppercase tracking-[0.08em] transition-colors",
              autoScroll ? "bg-success/15 text-success" : "text-ink-3 hover:text-ink-2",
            ].join(" ")}
          >
            {compact ? "Auto TC" : "Auto-seguir TC"}
          </button>
        </div>
        <button
          type="button"
          onClick={onOpenPalette}
          title="Paleta de comandos (⌘K)"
          className={cx(
            "items-center gap-2 rounded-md border border-line bg-surface-2 text-ink-3 transition-colors hover:border-line-strong hover:text-ink-2",
            compact ? "flex p-1" : "hidden px-2.5 py-1 text-[11px] xl:flex",
          )}
        >
          <Icon name="search" size={compact ? 12 : 13} />
          {!compact ? (
            <>
              <span>Buscar comando, take o personaje…</span>
              <span className="pt-kbd ml-2">⌘K</span>
            </>
          ) : null}
        </button>

        {!compact ? (
          <div className="hidden items-center gap-2 rounded-md border border-line bg-surface-2 px-2.5 py-1 sm:flex">
            <Icon name="clock" size={13} className="text-brass" />
            <span className="font-mono text-[12px] tabular-nums text-ink">{tc}</span>
            <FpsSelector
              fps={fps}
              dropFrame={dropFrame}
              onChange={onFpsChange}
              variant="titlebar"
              placement="down"
            />
          </div>
        ) : null}

        {!compact ? (
          <div
            className={[
              "hidden items-center gap-1.5 rounded-md border px-2 py-1 text-[10px] lg:flex",
              syncOk
                ? "border-success/25 bg-success/10 text-success"
                : "border-warning/25 bg-warning/10 text-warning",
            ].join(" ")}
          >
            <Icon name={syncOk ? "check" : "alert"} size={12} />
            {syncOk ? "SINCRO OK" : "TC PENDIENTE"}
          </div>
        ) : null}

        <button
          type="button"
          onClick={onToggleTheme}
          className={cx(
            "rounded-md border border-line bg-surface-2 text-ink-3 transition-colors hover:text-ink",
            compact ? "p-1" : "p-1.5",
          )}
          title="Cambiar tema"
        >
          <Icon name={theme === "dark" ? "sun" : "moon"} size={compact ? 12 : 14} />
        </button>
      </div>
    </header>
  );
}
