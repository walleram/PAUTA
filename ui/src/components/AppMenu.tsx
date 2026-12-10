import { useEffect, useRef, useState } from "react";
import { Icon } from "./Icons";
import type { LayoutMode, ViewId } from "../types";

interface MenuItem {
  label: string;
  shortcut?: string;
  action?: () => void;
  separator?: boolean;
}

interface MenuDefinition {
  label: string;
  items: MenuItem[];
}

interface AppMenuProps {
  layout: LayoutMode;
  sidebarVisible: boolean;
  onNewProject: () => void;
  onOpenProject: () => void;
  onOpenMr2x: () => void;
  onLoadScript: () => void;
  onLoadDemo: () => void;
  onSaveProject: () => void;
  onSaveAs: () => void;
  onSaveMr2x: () => void;
  onImportSrt: () => void;
  onImportDocx: () => void;
  onImportCnv: () => void;
  onBackups: () => void;
  onPautado: () => void;
  onPautadoSmart: () => void;
  onPautadoCharacter: () => void;
  onTextTool: (action: "repair" | "remove-empty" | "strip-takes") => void;
  onExport: (
    format:
      | "pdf"
      | "xlsx"
      | "csv"
      | "srt"
      | "rtf"
      | "xlm"
      | "dubcard-bmp"
      | "agenda-pdf"
      | "agenda-csv"
      | "estadillo-txt",
  ) => void;
  onExportLegacy: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onFind: () => void;
  onToggleWaveform: () => void;
  onCloseProject: () => void;
  onProjectInfo: () => void;
  onQuit: () => void;
  onNavigate: (view: ViewId) => void;
  onToggleLayout: () => void;
  onToggleSidebar: () => void;
  onMacro: (id: string) => void;
  onOpenPalette: () => void;
  onNotify: (message: string) => void;
}

export function AppMenu({
  layout,
  sidebarVisible,
  onNewProject,
  onOpenProject,
  onOpenMr2x,
  onLoadScript,
  onLoadDemo,
  onSaveProject,
  onSaveAs,
  onSaveMr2x,
  onImportSrt,
  onImportDocx,
  onImportCnv,
  onBackups,
  onPautado,
  onPautadoSmart,
  onPautadoCharacter,
  onTextTool,
  onExport,
  onExportLegacy,
  onUndo,
  onRedo,
  onFind,
  onToggleWaveform,
  onCloseProject,
  onProjectInfo,
  onQuit,
  onNavigate,
  onToggleLayout,
  onToggleSidebar,
  onMacro,
  onOpenPalette,
  onNotify,
}: AppMenuProps) {
  const [open, setOpen] = useState<number | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open === null) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(null);
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const mediaKey = (key: string) => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
  };

  const menus: MenuDefinition[] = [
    {
      label: "Proyecto",
      items: [
        { label: "Nuevo proyecto", shortcut: "⌘N", action: onNewProject },
        { label: "Abrir proyecto o guion…", shortcut: "⌘O", action: onOpenProject },
        { label: "Abrir proyecto .mr2x…", action: onOpenMr2x },
        { label: "Cargar guion… (MR2 / RTF / TXT)", shortcut: "⌘⇧O", action: onLoadScript },
        { label: "Cargar proyecto de ejemplo", action: onLoadDemo },
        { label: "Importar subtítulos SRT…", action: onImportSrt },
        { label: "Importar documento Word (.docx)…", action: onImportDocx },
        { label: "Importar base cnv (Access)…", action: onImportCnv },
        { label: "Recuperar texto auto-guardado…", shortcut: "⌘R", action: onBackups },
        { label: "Guardar", shortcut: "⌘S", action: onSaveProject },
        { label: "Guardar como…", shortcut: "⌘⇧S", action: onSaveAs },
        { label: "Guardar como .mr2x (SQLite)…", action: onSaveMr2x },
        { label: "Exportar proyecto MR2 clásico…", action: onExportLegacy },
        { label: "", separator: true },
        { label: "Cerrar proyecto", action: onCloseProject },
        { label: "Información del proyecto", shortcut: "⌘U", action: onProjectInfo },
        { label: "", separator: true },
        { label: "Salir", shortcut: "⌘Q", action: onQuit },
      ],
    },
    {
      label: "Edición",
      items: [
        { label: "Deshacer", shortcut: "⌘Z", action: onUndo },
        { label: "Rehacer", shortcut: "⇧⌘Z", action: onRedo },
        { label: "Copiar", shortcut: "⌘C", action: () => document.execCommand("copy") },
        { label: "Cortar", shortcut: "⌘X", action: () => document.execCommand("cut") },
        { label: "Pegar", shortcut: "⌘V", action: () => document.execCommand("paste") },
        { label: "", separator: true },
        { label: "Seleccionar todo", shortcut: "⌘A", action: () => document.execCommand("selectAll") },
        { label: "Buscar y reemplazar…", shortcut: "⌘F", action: onFind },
        { label: "Paleta de comandos", shortcut: "⌘K", action: onOpenPalette },
      ],
    },
    {
      label: "Formato",
      items: [
        { label: "Tipografía de atril (monoespaciada)", action: () => onNotify("El editor clásico usa tipografía monoespaciada de atril") },
        { label: "Ajustar ancho al panel", action: () => onNotify("El texto se ajusta al panel del editor") },
        { label: "Resaltado de takes y personajes", action: () => onNotify("Resaltado clásico activo en la vista Clásica MR2") },
      ],
    },
    {
      label: "Comandos especiales",
      items: [
        { label: "Pautado automático adaptativo…", action: onPautado },
        { label: "Pautado inteligente (8–10 líneas)…", action: onPautadoSmart },
        { label: "Pautado por personaje", action: onPautadoCharacter },
        { label: "", separator: true },
        { label: "Reparar / insertar asteriscos", action: () => onTextTool("repair") },
        { label: "Eliminar líneas vacías", action: () => onTextTool("remove-empty") },
        { label: "Quitar takes (recuperar texto original)", action: () => onTextTool("strip-takes") },
        { label: "", separator: true },
        { label: "Insertar take (0)", shortcut: "0", action: () => onMacro("0") },
        { label: "Ciclar modo TC", shortcut: "F2", action: () => onMacro("F2") },
        { label: "TC de subtítulo", shortcut: "F3", action: () => onMacro("F3") },
        { label: "Cambio de secuencia", shortcut: "F12", action: () => onMacro("F12") },
        { label: "", separator: true },
        { label: "Ir al TC seleccionado", shortcut: "F11", action: () => onMacro("F11") },
        { label: "Sustituir por /(TC)", shortcut: "F1", action: () => onMacro("F1") },
      ],
    },
    {
      label: "Exportar",
      items: [
        { label: "PDF de atril…", action: () => onExport("pdf") },
        { label: "Libro Excel (.xlsx)…", action: () => onExport("xlsx") },
        { label: "CSV de takes…", action: () => onExport("csv") },
        { label: "Subtítulos SRT…", action: () => onExport("srt") },
        { label: "Texto enriquecido RTF…", action: () => onExport("rtf") },
        { label: "", separator: true },
        { label: "XLM legacy (El Gráfico)…", action: () => onExport("xlm") },
        { label: "DubCard BMP…", action: () => onExport("dubcard-bmp") },
        { label: "", separator: true },
        { label: "Convocatorias PDF…", action: () => onExport("agenda-pdf") },
        { label: "Convocatorias CSV…", action: () => onExport("agenda-csv") },
        { label: "", separator: true },
        { label: "Estadillo completo (.txt)…", action: () => onExport("estadillo-txt") },
      ],
    },
    {
      label: "Vídeo",
      items: [
        { label: "Reproducir / pausar", shortcut: "2", action: () => mediaKey("2") },
        { label: "TC IN", shortcut: "7", action: () => mediaKey("7") },
        { label: "TC OUT", shortcut: "9", action: () => mediaKey("9") },
        { label: "Limpiar loop", shortcut: "8", action: () => mediaKey("8") },
        { label: "Mostrar / ocultar waveform", shortcut: "W", action: onToggleWaveform },
        { label: "", separator: true },
        { label: "Ir a Editor / Vídeo", shortcut: "⌘1", action: () => onNavigate("editor") },
      ],
    },
    {
      label: "Ajuste",
      items: [
        { label: "Preferencias…", shortcut: "⌘6", action: () => onNavigate("settings") },
        { label: "Plegar / expandir barra lateral", shortcut: "⌘⇧B", action: onToggleSidebar },
        {
          label: layout === "clasica" ? "Cambiar a vista Estudio" : "Cambiar a vista Clásica MR2",
          shortcut: "⌘⇧M",
          action: onToggleLayout,
        },
        { label: "", separator: true },
        { label: sidebarVisible ? "Barra lateral expandida" : "Barra lateral plegada (iconos)", action: onToggleSidebar },
      ],
    },
    {
      label: "Ayuda",
      items: [
        {
          label: "Atajos de teclado",
          shortcut: "?",
          action: () =>
            onNotify("⌘⇧M vista · ⌘⇧B menú · 0 take · F1–F12 macros · F2 modo TC · F11 ir a TC · 7/9/8 loop"),
        },
        { label: "Acerca de PAU◉TA", action: () => onNotify("PAU◉TA Studio · pautado y ajuste de guiones de doblaje") },
      ],
    },
  ];

  return (
    <div
      ref={rootRef}
      className="relative flex h-8 shrink-0 items-center gap-0.5 border-b border-line bg-surface-1 px-2"
      role="menubar"
      aria-label="Menú principal"
    >
      {menus.map((menu, index) => {
        const expanded = open === index;
        return (
          <div key={menu.label} className="relative">
            <button
              type="button"
              role="menuitem"
              aria-haspopup="true"
              aria-expanded={expanded}
              onClick={() => setOpen(expanded ? null : index)}
              onMouseEnter={() => {
                if (open !== null) setOpen(index);
              }}
              className={[
                "rounded px-2 py-1 text-[11px] transition-colors",
                expanded ? "bg-surface-3 text-ink" : "text-ink-2 hover:bg-surface-2 hover:text-ink",
              ].join(" ")}
            >
              {menu.label}
            </button>

            {expanded ? (
              <div
                role="menu"
                className="absolute left-0 top-full z-[80] mt-1 min-w-[245px] rounded-md border border-line-strong bg-surface-2 p-1 shadow-dialog"
              >
                {menu.items.map((item, itemIndex) =>
                  item.separator ? (
                    <div key={`sep-${itemIndex}`} className="my-1 h-px bg-line" />
                  ) : (
                    <button
                      key={item.label}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOpen(null);
                        item.action?.();
                      }}
                      className="flex w-full items-center gap-3 rounded px-2 py-1.5 text-left text-[11px] text-ink-2 transition-colors hover:bg-surface-3 hover:text-ink"
                    >
                      <span className="flex-1 truncate">{item.label}</span>
                      {item.shortcut ? <span className="pt-kbd">{item.shortcut}</span> : null}
                    </button>
                  ),
                )}
              </div>
            ) : null}
          </div>
        );
      })}
      <span className="ml-auto flex items-center gap-2">
        <button
          type="button"
          onClick={onToggleSidebar}
          title={`${sidebarVisible ? "Plegar" : "Expandir"} barra lateral (⌘⇧B)`}
          className="flex items-center gap-1.5 rounded px-2 py-1 text-[10px] text-ink-3 transition-colors hover:bg-surface-2 hover:text-ink"
        >
          <Icon name="panel" size={12} />
          {sidebarVisible ? "Plegar menú" : "Expandir menú"}
        </button>
        <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-ink-3">
          {layout === "clasica" ? "MR2 Clásica" : "Studio"}
        </span>
      </span>
    </div>
  );
}
