import type { IconName } from "./Icons";
import { Icon } from "./Icons";
import { BrandMark, BrandTracked, BrandWordmark } from "./Brand";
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
  onChange: (view: ViewId) => void;
  onToggleTheme: () => void;
  badges?: Partial<Record<ViewId, number>>;
}

export function Sidebar({ view, theme, onChange, onToggleTheme, badges = {} }: SidebarProps) {
  return (
    <aside className="flex w-[64px] shrink-0 flex-col border-r border-line bg-surface-1 xl:w-[200px] 2xl:w-[232px]">
      <div className="flex h-12 items-center justify-center gap-2 border-b border-line px-2 xl:justify-start xl:px-4">
        <BrandMark size={22} className="xl:hidden" />
        <div className="hidden leading-none xl:block">
          <BrandWordmark size={19} className="text-ink" />
          <BrandTracked size={7.5} tracking={0.34} className="mt-1.5" />
        </div>
      </div>

      <nav aria-label="Vistas principales" className="flex-1 overflow-y-auto px-1.5 py-3 xl:px-2">
        <div className="mb-2 hidden px-2 pt-label xl:block">Espacio de trabajo</div>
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
                  className={[
                    "group relative flex w-full items-center justify-center gap-2.5 rounded-md px-2 py-2 text-left text-[12px] transition-colors duration-120 xl:justify-start xl:px-2.5",
                    active
                      ? "bg-surface-3 text-ink"
                      : "text-ink-2 hover:bg-surface-2 hover:text-ink",
                  ].join(" ")}
                >
                  <span
                    className={[
                      "absolute bottom-1.5 left-0 top-1.5 w-[2px] rounded-full transition-opacity",
                      active ? "bg-brass opacity-100" : "opacity-0",
                    ].join(" ")}
                  />
                  <Icon name={item.icon} size={16} className={active ? "text-brass" : "text-ink-3"} />
                  <span className="hidden flex-1 truncate xl:block">{item.label}</span>
                  {badge ? (
                    <span
                      className={[
                        "absolute right-1.5 top-1.5 min-w-[16px] rounded-full px-1 py-0.5 text-center font-mono text-[8px] leading-none xl:static xl:min-w-[18px] xl:px-1.5 xl:text-[9px]",
                        item.badgeTone === "danger"
                          ? "bg-danger/15 text-danger"
                          : item.badgeTone === "revision"
                            ? "bg-revision/15 text-revision"
                            : "bg-warning/15 text-warning",
                      ].join(" ")}
                    >
                      {badge}
                    </span>
                  ) : (
                    <span className="hidden pt-kbd opacity-0 transition-opacity group-hover:opacity-100 xl:inline-flex">
                      {item.shortcut}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="border-t border-line p-1.5 xl:p-2">
        <button
          type="button"
          onClick={onToggleTheme}
          className="flex w-full items-center justify-center gap-2.5 rounded-md px-2 py-2 text-[12px] text-ink-2 transition-colors duration-120 hover:bg-surface-2 hover:text-ink xl:justify-start xl:px-2.5"
        >
          <Icon name={theme === "dark" ? "sun" : "moon"} size={16} className="text-ink-3" />
          <span className="hidden flex-1 text-left xl:block">{theme === "dark" ? "Tema claro" : "Tema oscuro"}</span>
          <span className="pt-kbd hidden xl:inline-flex">T</span>
        </button>
        <div className="mt-2 hidden items-center gap-2 rounded-md border border-line bg-surface-2 px-2.5 py-2 xl:flex">
          <span className="h-1.5 w-1.5 rounded-full bg-success" />
          <span className="flex-1 text-[10px] text-ink-3">com.pauta.studio · 0.1.0</span>
        </div>
      </div>
    </aside>
  );
}
