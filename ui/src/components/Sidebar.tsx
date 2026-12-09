import type { IconName } from "./Icons";
import { Icon } from "./Icons";
import { BrandMark, BrandTracked, BrandWordmark } from "./Brand";
import { cx } from "../lib/format";
import type { Theme, ViewId } from "../types";

interface NavItem {
  id: ViewId;
  label: string;
  icon: IconName;
  shortcut: string;
  badgeTone?: "warning" | "danger" | "revision";
}

const navItems: NavItem[] = [
  { id: "editor", label: "Editor / Vídeo", icon: "editor", shortcut: "1", badgeTone: "warning" },
  { id: "graph", label: "El Gráfico", icon: "graph", shortcut: "2", badgeTone: "warning" },
  { id: "estadillo", label: "Estadillo", icon: "table", shortcut: "3" },
  { id: "convocatorias", label: "Convocatorias", icon: "calendar", shortcut: "4", badgeTone: "danger" },
  { id: "dubcard", label: "DubCard", icon: "dubcard", shortcut: "5" },
  { id: "settings", label: "Ajustes", icon: "settings", shortcut: "6" },
];

interface SidebarProps {
  view: ViewId;
  theme: Theme;
  /** `true` deja solo los iconos; `false` muestra la barra completa. */
  collapsed: boolean;
  onChange: (view: ViewId) => void;
  onToggleTheme: () => void;
  onToggleCollapsed: () => void;
  badges?: Partial<Record<ViewId, number>>;
}

export function Sidebar({
  view,
  theme,
  collapsed,
  onChange,
  onToggleTheme,
  onToggleCollapsed,
  badges = {},
}: SidebarProps) {
  return (
    <aside
      className={cx(
        "relative flex shrink-0 flex-col border-r border-line bg-surface-1 transition-[width] duration-150",
        collapsed ? "w-[58px]" : "w-[200px] 2xl:w-[228px]",
      )}
      aria-label="Barra lateral de navegación"
      data-collapsed={collapsed ? "true" : "false"}
    >
      <button
        type="button"
        onClick={onToggleCollapsed}
        aria-label={collapsed ? "Expandir barra lateral" : "Plegar barra lateral"}
        aria-pressed={collapsed}
        title={collapsed ? "Expandir barra lateral (⌘⇧B)" : "Plegar barra lateral · modo iconos (⌘⇧B)"}
        className="absolute -right-2 top-16 z-30 flex h-6 w-4 items-center justify-center rounded-sm border border-line bg-surface-2 text-ink-3 shadow-sm transition-colors hover:border-brass/50 hover:text-brass focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-brand"
      >
        <Icon
          name="chevron"
          size={10}
          className={cx("transition-transform", collapsed ? "" : "rotate-180")}
        />
      </button>

      <div
        className={cx(
          "flex h-12 items-center gap-2 border-b border-line",
          collapsed ? "justify-center px-2" : "justify-start px-4",
        )}
      >
        {collapsed ? <BrandMark size={22} /> : null}
        {!collapsed ? (
          <div className="leading-none">
            <BrandWordmark size={19} className="text-ink" />
            <BrandTracked size={7.5} tracking={0.34} className="mt-1.5" />
          </div>
        ) : null}
      </div>

      <nav
        aria-label="Vistas principales"
        className={cx("flex-1 overflow-y-auto py-3", collapsed ? "px-1.5" : "px-2")}
      >
        {!collapsed ? <div className="mb-2 px-2 pt-label">Espacio de trabajo</div> : null}
        <ul className="space-y-1">
          {navItems.map((item) => {
            const active = view === item.id;
            const badge = badges[item.id];
            return (
              <li key={item.id}>
                <button
                  type="button"
                  aria-current={active ? "page" : undefined}
                  onClick={() => onChange(item.id)}
                  title={collapsed ? item.label : undefined}
                  className={cx(
                    "group relative flex w-full items-center gap-2.5 rounded-md py-2 text-left text-[12px] transition-colors duration-120",
                    collapsed ? "justify-center px-2" : "justify-start px-2.5",
                    active
                      ? "bg-surface-3 text-ink"
                      : "text-ink-2 hover:bg-surface-2 hover:text-ink",
                  )}
                >
                  <span
                    className={cx(
                      "absolute bottom-1.5 left-0 top-1.5 w-[2px] rounded-full transition-opacity",
                      active ? "bg-brass opacity-100" : "opacity-0",
                    )}
                  />
                  <Icon name={item.icon} size={16} className={active ? "text-brass" : "text-ink-3"} />
                  {!collapsed ? <span className="flex-1 truncate">{item.label}</span> : null}
                  {badge ? (
                    <span
                      className={cx(
                        "min-w-[16px] rounded-full px-1 py-0.5 text-center font-mono text-[8px] leading-none",
                        collapsed
                          ? "absolute right-1 top-1"
                          : "static min-w-[18px] px-1.5 text-[9px]",
                        item.badgeTone === "danger"
                          ? "bg-danger/15 text-danger"
                          : item.badgeTone === "revision"
                            ? "bg-revision/15 text-revision"
                            : "bg-warning/15 text-warning",
                      )}
                    >
                      {badge}
                    </span>
                  ) : !collapsed ? (
                    <span className="pt-kbd opacity-0 transition-opacity group-hover:opacity-100">
                      {item.shortcut}
                    </span>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className={cx("border-t border-line", collapsed ? "p-1.5" : "p-2")}>
        <button
          type="button"
          onClick={onToggleTheme}
          title={collapsed ? (theme === "dark" ? "Tema claro" : "Tema oscuro") : undefined}
          className={cx(
            "flex w-full items-center gap-2.5 rounded-md py-2 text-[12px] text-ink-2 transition-colors duration-120 hover:bg-surface-2 hover:text-ink",
            collapsed ? "justify-center px-2" : "justify-start px-2.5",
          )}
        >
          <Icon name={theme === "dark" ? "sun" : "moon"} size={16} className="text-ink-3" />
          {!collapsed ? (
            <>
              <span className="flex-1 text-left">{theme === "dark" ? "Tema claro" : "Tema oscuro"}</span>
              <span className="pt-kbd">T</span>
            </>
          ) : null}
        </button>
        {!collapsed ? (
          <div className="mt-2 flex items-center gap-2 rounded-md border border-line bg-surface-2 px-2.5 py-2">
            <span className="h-1.5 w-1.5 rounded-full bg-success" />
            <span className="flex-1 text-[10px] text-ink-3">com.pauta.studio · 0.1.0</span>
          </div>
        ) : null}
      </div>
    </aside>
  );
}
