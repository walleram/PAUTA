import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppMenu } from "./components/AppMenu";
import { CommandPalette, type PaletteCommand } from "./components/CommandPalette";
import { Sidebar } from "./components/Sidebar";
import { BackupDialog } from "./components/BackupDialog";
import { ConfirmUnsavedDialog } from "./components/ConfirmUnsavedDialog";
import { ImportPreviewDialog } from "./components/ImportPreviewDialog";
import { SplashScreen } from "./components/SplashScreen";
import { StatusBar } from "./components/StatusBar";
import { TitleBar } from "./components/TitleBar";
import { WelcomeScreen } from "./components/WelcomeScreen";
import { ConvocatoriasView } from "./features/convocatorias/ConvocatoriasView";
import { DubCardView } from "./features/dubcard/DubCardView";
import { EditorView } from "./features/editor/EditorView";
import { PautadoDialog } from "./features/editor/PautadoDialog";
import { EstadilloView } from "./features/estadillo/EstadilloView";
import { GraphView } from "./features/graph/GraphView";
import { SettingsView } from "./features/settings/SettingsView";
import {
  exportSave,
  getAppInfo,
  cnvImportDialog,
  importDocxDialog,
  importSrtDialog,
  isTauri,
  legacyProjectSave,
  mr2xLoad,
  mr2xOpenDialog,
  mr2xSave,
  mr2xSaveDialog,
  projectOpenDialog,
  projectRead,
  projectSaveDialog,
  projectWrite,
  scriptLoadPath,
  scriptOpenDialog,
  takePendingOpen,
  textTool,
  type ImportDto,
} from "./lib/ipc";
import { downloadText, slug } from "./lib/download";
import { normalizeHexColor } from "./constants/chartColors";
import { formatTimecode, fpsValue, parseTimecode } from "./lib/timecode";
import { StudioProvider, useStudio } from "./state/StudioContext";
import { PlayerProvider, usePlayer } from "./state/PlayerContext";
import type { LayoutMode, RecentProject, Theme, ViewId } from "./types";

const viewLabels: Record<ViewId, string> = {
  editor: "Editor / Vídeo",
  graph: "El Gráfico",
  estadillo: "Estadillo",
  convocatorias: "Convocatorias",
  dubcard: "DubCard",
  settings: "Ajustes",
};

const viewOrder: ViewId[] = ["editor", "graph", "estadillo", "convocatorias", "dubcard", "settings"];

function getInitialTheme(): Theme {
  const stored = localStorage.getItem("pauta.theme");
  if (stored === "light" || stored === "dark") {
    return stored;
  }
  return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

function getInitialLayout(): LayoutMode {
  const stored = localStorage.getItem("pauta.layout");
  return stored === "estudio" || stored === "clasica" ? stored : "clasica";
}

function getInitialSidebarVisible(): boolean {
  const stored = localStorage.getItem("pauta.sidebarExpanded");
  if (stored === "true" || stored === "false") return stored === "true";
  // Migración desde la versión que ocultaba la barra: si estaba oculta,
  // arranca plegada (modo iconos), nunca desaparece.
  const legacy = localStorage.getItem("pauta.sidebarHidden");
  if (legacy !== null) return legacy !== "true";
  return typeof window === "undefined" ? true : window.innerWidth >= 1180;
}

const RECENT_PROJECTS_KEY = "pauta.recentProjects";
const MAX_RECENT_PROJECTS = 8;

/** Nombre legible de un archivo de proyecto a partir de su ruta. */
function projectNameFromPath(path: string): string {
  const name = path.split(/[\\/]/).pop() ?? path;
  return name.replace(/\.[^.]+$/, "").trim() || path;
}

/** Historial persistido de últimos proyectos abiertos. */
function getInitialRecentProjects(): RecentProject[] {
  try {
    const raw = localStorage.getItem(RECENT_PROJECTS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (entry): entry is RecentProject =>
          typeof entry === "object" &&
          entry !== null &&
          typeof (entry as RecentProject).path === "string" &&
          (entry as RecentProject).path.trim().length > 0,
      )
      .map((entry) => ({
        path: entry.path,
        title:
          typeof entry.title === "string" && entry.title.trim()
            ? entry.title
            : projectNameFromPath(entry.path),
        openedAt:
          typeof entry.openedAt === "number" && Number.isFinite(entry.openedAt)
            ? entry.openedAt
            : 0,
      }))
      .slice(0, MAX_RECENT_PROJECTS);
  } catch {
    return [];
  }
}

function persistRecentProjects(projects: RecentProject[]): void {
  try {
    localStorage.setItem(RECENT_PROJECTS_KEY, JSON.stringify(projects));
  } catch {
    // Sin almacenamiento disponible: el historial simplemente no persiste.
  }
}

function StudioApp() {
  const {
    snapshot,
    activeTake,
    saveState,
    isDirty,
    message,
    notify,
    save,
    hasProject,
    loadDemo,
    agendaPlan,
    refresh,
    newProject,
    openProject,
    closeProject,
    projectPath,
    setProjectPath,
    exportProject,
    importProject,
    scriptText,
    setScriptText,
    buildStoredProject,
    loadStoredProject,
    buildExportRequest,
    settingsContent,
    cast,
    setCast,
    setAgenda,
    setProjectTitle,
    setTeam,
    undoScript,
    redoScript,
    canUndo,
    canRedo,
    selectTake,
    setFps,
    roomRate,
  } = useStudio();
  const {
    hasMedia,
    openFile: openVideoFile,
    openNative: openVlc,
    followCursor,
    autoScroll,
    setFollowCursor,
    setAutoScroll,
  } = usePlayer();
  const [view, setView] = useState<ViewId>("editor");
  const [theme, setTheme] = useState<Theme>(getInitialTheme);
  const [layout, setLayout] = useState<LayoutMode>(getInitialLayout);
  const [sidebarVisible, setSidebarVisible] = useState(getInitialSidebarVisible);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [pautadoMode, setPautadoMode] = useState<"adaptive" | "smart" | "character" | null>(null);
  const [backupOpen, setBackupOpen] = useState(false);
  const [importPreview, setImportPreview] = useState<ImportDto | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const fileModeRef = useRef<"project" | "script">("project");
  const isDirtyRef = useRef(isDirty);
  const confirmResolversRef = useRef<Array<(value: boolean) => void>>([]);
  const allowCloseRef = useRef(false);
  const [recentProjects, setRecentProjects] = useState<RecentProject[]>(getInitialRecentProjects);

  const recordRecentProject = useCallback((path: string, title: string) => {
    const cleanPath = path.trim();
    if (!cleanPath) return;
    const entry: RecentProject = {
      path: cleanPath,
      title: title.trim() || projectNameFromPath(cleanPath),
      openedAt: Date.now(),
    };
    setRecentProjects((current) => {
      const next = [entry, ...current.filter((item) => item.path !== cleanPath)].slice(
        0,
        MAX_RECENT_PROJECTS,
      );
      persistRecentProjects(next);
      return next;
    });
  }, []);

  const forgetRecentProject = useCallback((path: string) => {
    setRecentProjects((current) => {
      const next = current.filter((item) => item.path !== path);
      persistRecentProjects(next);
      return next;
    });
  }, []);

  const clearRecentProjects = useCallback(() => {
    setRecentProjects([]);
    persistRecentProjects([]);
  }, []);

  useEffect(() => {
    isDirtyRef.current = isDirty;
  }, [isDirty]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("pauta.theme", theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem("pauta.layout", layout);
  }, [layout]);

  useEffect(() => {
    localStorage.setItem("pauta.sidebarExpanded", String(sidebarVisible));
  }, [sidebarVisible]);

  const toggleLayout = () => {
    const next: LayoutMode = layout === "clasica" ? "estudio" : "clasica";
    setLayout(next);
    notify(next === "clasica" ? "Vista clásica MR2 · panel de vídeo a la izquierda" : "Vista Estudio · paneles completos");
  };

  const toggleSidebar = () => {
    const next = !sidebarVisible;
    setSidebarVisible(next);
    notify(
      next
        ? "Barra lateral expandida · navegación completa"
        : "Barra lateral plegada · modo iconos, más espacio para vídeo y guion",
    );
  };

  const saveProjectToDisk = async (forceDialog = false): Promise<boolean> => {
    const content = exportProject();
    let target = forceDialog ? null : projectPath;
    if (!target) {
      if (isTauri) {
        target = await projectSaveDialog(snapshot.title);
      } else {
        const base = slug(snapshot.title) || "PROYECTO";
        downloadText(`${base}.PTA`, content, "application/json");
        save();
        notify(`Proyecto descargado como ${base}.PTA`);
        return true;
      }
    }
    if (!target) return false;
    const written = await projectWrite(target, content);
    if (!written) {
      notify("No se pudo guardar el proyecto");
      return false;
    }
    setProjectPath(written);
    save();
    recordRecentProject(written, snapshot.title);
    notify(`Proyecto guardado: ${written}`);
    return true;
  };

  const saveProject = () => {
    if (projectPath?.toLowerCase().endsWith(".mr2x")) {
      void saveMr2x();
      return;
    }
    void saveProjectToDisk(false);
  };

  const saveAs = () => {
    void saveProjectToDisk(true);
  };

  const saveMr2x = async (): Promise<boolean> => {
    if (!isTauri) {
      notify("La persistencia .mr2x está disponible en la app de escritorio");
      return false;
    }
    let target = projectPath?.toLowerCase().endsWith(".mr2x") ? projectPath : null;
    if (!target) target = await mr2xSaveDialog(snapshot.title);
    if (!target) return false;
    const saved = await mr2xSave(target, buildStoredProject());
    if (!saved) {
      notify("No se pudo guardar el proyecto .mr2x");
      return false;
    }
    setProjectPath(saved.path);
    save();
    recordRecentProject(saved.path, snapshot.title);
    notify(`Proyecto .mr2x guardado · ${Math.round(saved.bytes / 1024)} KB`);
    return true;
  };

  /** Resuelve todas las esperas pendientes del diálogo de cambios sin guardar. */
  const resolveConfirm = useCallback((value: boolean) => {
    const resolvers = confirmResolversRef.current;
    confirmResolversRef.current = [];
    setConfirmOpen(false);
    setConfirmBusy(false);
    for (const resolve of resolvers) resolve(value);
  }, []);

  /**
   * Diálogo reutilizable de protección de cambios sin guardar.
   *
   * Devuelve `true` si se puede continuar (no había cambios, el usuario guardó
   * con éxito o eligió "No guardar") y `false` si cancela o falla el guardado.
   */
  const confirmUnsavedChanges = useCallback((): Promise<boolean> => {
    if (!isDirtyRef.current) return Promise.resolve(true);
    // Si ya hay un aviso abierto, la nueva operación se cancela para no
    // encadenar acciones sobre el mismo diálogo.
    if (confirmResolversRef.current.length > 0) return Promise.resolve(false);
    return new Promise<boolean>((resolve) => {
      confirmResolversRef.current.push(resolve);
      setConfirmOpen(true);
    });
  }, []);

  const handleConfirmSave = async () => {
    setConfirmBusy(true);
    const saved = projectPath?.toLowerCase().endsWith(".mr2x")
      ? await saveMr2x()
      : await saveProjectToDisk(false);
    // Si el usuario cancela el diálogo de archivo o falla la escritura, se
    // detiene la operación y se devuelve `false`.
    resolveConfirm(saved);
  };

  const handleConfirmDiscard = () => resolveConfirm(true);
  const handleConfirmCancel = () => resolveConfirm(false);

  const openMr2x = async () => {
    if (!isTauri) {
      notify("La apertura .mr2x está disponible en la app de escritorio");
      return;
    }
    if (!(await confirmUnsavedChanges())) return;
    const path = await mr2xOpenDialog();
    if (!path) return;
    await openPath(path, true);
  };

  const importSrt = async () => {
    if (!isTauri) {
      notify("La importación SRT está disponible en la app de escritorio");
      return;
    }
    const dto = await importSrtDialog({
      fps: snapshot.fps,
      dropFrame: snapshot.dropFrame,
      character: "SUBTÍTULO",
      language: "both",
    });
    if (!dto) return;
    setImportPreview(dto);
  };

  const importDocx = async () => {
    if (!isTauri) {
      notify("La importación DOCX está disponible en la app de escritorio");
      return;
    }
    const dto = await importDocxDialog({ knownCharacters: snapshot.characters.map((item) => item.character) });
    if (!dto) return;
    setImportPreview(dto);
  };

  const applyImport = (mode: "replace" | "append") => {
    if (!importPreview) return;
    const next =
      mode === "replace"
        ? importPreview.text
        : scriptText.trim()
          ? `${scriptText.replace(/\s+$/, "")}\n\n${importPreview.text}`
          : importPreview.text;
    setScriptText(next);
    notify(
      `${importPreview.kind === "docx" ? "DOCX" : "SRT"} importado: ${importPreview.imported} elementos · ${
        mode === "replace" ? "guion reemplazado" : "añadido al final"
      }`,
    );
    setImportPreview(null);
    setView("editor");
  };

  const importCnv = async () => {
    if (!isTauri) {
      notify("La importación cnv está disponible en la app de escritorio");
      return;
    }
    const dto = await cnvImportDialog();
    if (!dto) return;
    if (dto.title.trim()) setProjectTitle(dto.title);
    setTeam({
      director: dto.director,
      assistant: dto.assistant,
      translator: dto.translator,
      mixer: dto.mixer,
    });
    setCast(
      dto.cast.map((member) => ({
        character: member.character,
        actor: member.actor,
        color: normalizeHexColor(member.color),
        pending: member.pending,
        takes: member.takes,
      })),
    );
    setAgenda(
      dto.agenda.map((convocation, index) => ({
        id: `cnv-${index}-${convocation.date}`,
        date: convocation.date,
        shift: convocation.shift === "Tarde" ? "Tarde" : "Mañana",
        room: convocation.room,
        technician: convocation.technician,
        assignments: convocation.assignments.map((assignment) => ({
          actor: assignment.actor,
          characters: assignment.characters,
          takes: assignment.takes,
          startMinute: assignment.startMinute,
          takesPerHour: assignment.takesPerHour,
          status: "confirmed",
        })),
      })),
    );
    notify(
      `cnv importado · ${dto.cast.length} personajes · ${dto.agenda.length} convocatorias${
        dto.warnings.length ? ` · ${dto.warnings.length} avisos` : ""
      }`,
    );
  };

  const runTextTool = async (action: "repair" | "remove-empty" | "strip-takes") => {
    if (!isTauri) {
      notify("Las herramientas de texto se ejecutan en la app de escritorio");
      return;
    }
    const result = await textTool(scriptText, action);
    if (!result) {
      notify("No se pudo aplicar la herramienta de texto");
      return;
    }
    setScriptText(result.text);
    notify(
      action === "strip-takes"
        ? `Takes retirados · ${result.removedLines} líneas`
        : action === "repair"
          ? "Texto reparado (asteriscos y tabuladores)"
          : "Líneas vacías eliminadas",
    );
  };

  const exportLegacy = async () => {
    if (!isTauri) {
      notify("La exportación MR2 clásica está disponible en la app de escritorio");
      return;
    }
    const dto = await legacyProjectSave({
      title: snapshot.title,
      script: scriptText,
      settings: settingsContent || undefined,
      actors: Array.from(new Set(cast.map((member) => member.actor).filter(Boolean))).join("\r\n") || undefined,
      date: new Date().toISOString().slice(0, 10),
    });
    if (dto) notify(`Proyecto MR2 clásico exportado · ${dto.directory}`);
  };

  const runExport = async (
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
  ) => {
    if (!isTauri) {
      notify("La exportación está disponible en la app de escritorio");
      return;
    }
    const dto = await exportSave(buildExportRequest(format));
    if (!dto) {
      notify("Exportación cancelada");
      return;
    }
    notify(`Exportado ${format.toUpperCase()} · ${dto.path} · ${Math.round(dto.bytes / 1024)} KB`);
  };

  const openPath = async (path: string, alreadyConfirmed = false): Promise<boolean> => {
    if (!alreadyConfirmed && !(await confirmUnsavedChanges())) return false;
    if (path.toLowerCase().endsWith(".mr2x")) {
      const project = await mr2xLoad(path);
      if (project) {
        loadStoredProject(project);
        setProjectPath(path);
        setView("editor");
        recordRecentProject(path, project.title || projectNameFromPath(path));
        notify(`Proyecto .mr2x abierto: ${project.title || path}`);
        return true;
      }
      notify("No se pudo leer el proyecto .mr2x");
      return false;
    }
    if (path.toLowerCase().endsWith(".pta")) {
      const content = await projectRead(path);
      if (content) {
        let title = projectNameFromPath(path);
        try {
          const parsed = JSON.parse(content) as { title?: unknown };
          if (typeof parsed.title === "string" && parsed.title.trim()) title = parsed.title.trim();
        } catch {
          // Si el JSON no se puede leer, importProject mostrará el error.
        }
        const imported = importProject(content, path);
        if (imported) {
          setView("editor");
          recordRecentProject(path, title);
        }
        return imported;
      }
      notify("No se pudo leer el proyecto .PTA");
      return false;
    }
    const dto = await scriptLoadPath(path);
    if (dto) {
      openProject(dto.text, dto.name, dto.title);
      setProjectPath(null);
      setView("editor");
      recordRecentProject(path, dto.title || projectNameFromPath(path));
      notify(`Guion cargado: ${dto.title}`);
      return true;
    }
    notify("No se pudo cargar el guion seleccionado");
    return false;
  };

  const openRecentProject = async (path: string) => {
    const opened = await openPath(path, false);
    if (!opened) {
      // La ruta ya no existe o el archivo no es válido: se retira del historial
      // para no dejar accesos rotos en la pantalla inicial.
      forgetRecentProject(path);
      notify("No se pudo abrir el proyecto reciente; se ha quitado del historial");
    }
  };

  const openProjectFile = async () => {
    if (isTauri) {
      if (!(await confirmUnsavedChanges())) return;
      const path = await projectOpenDialog();
      if (path) await openPath(path, true);
    } else {
      // En navegador el diálogo nativo no existe: se confirma al recibir el
      // archivo, justo antes de reemplazar el proyecto actual.
      fileModeRef.current = "project";
      fileInputRef.current?.click();
    }
  };

  useEffect(() => {
    if (!isTauri) return;
    void takePendingOpen().then((path) => {
      if (path) void openPath(path);
    });
    let unlisten: (() => void) | undefined;
    void import("@tauri-apps/api/event").then(({ listen }) => {
      void listen<string>("pauta:open-path", (event) => {
        if (event.payload) void openPath(event.payload);
      }).then((dispose) => {
        unlisten = dispose;
      });
    });
    // Arrastrar un `.pauta`/`.mr2`/guion sobre la ventana también pasa por
    // el mismo aviso de cambios sin guardar.
    let unlistenDrop: (() => void) | undefined;
    void import("@tauri-apps/api/window").then(({ getCurrentWindow }) => {
      void getCurrentWindow()
        .onDragDropEvent((event) => {
          if (event.payload.type !== "drop") return;
          const path = event.payload.paths[0];
          if (path) void openPath(path);
        })
        .then((dispose) => {
          unlistenDrop = dispose;
        });
    });
    return () => {
      unlisten?.();
      unlistenDrop?.();
    };
    // Solo al montar: la apertura externa usa el estado inicial del estudio.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadScript = async () => {
    if (isTauri) {
      if (!(await confirmUnsavedChanges())) return;
      const dto = await scriptOpenDialog();
      if (!dto) return;
      openProject(dto.text, dto.name, dto.title);
      setProjectPath(null);
      setView("editor");
      if (dto.path) recordRecentProject(dto.path, dto.title || projectNameFromPath(dto.path));
    } else {
      fileModeRef.current = "script";
      fileInputRef.current?.click();
    }
  };

  const projectInfo = () => {
    notify(
      `${snapshot.title} · ${snapshot.fps} fps · ${snapshot.counters.takes} takes · ${
        projectPath ?? "sin guardar en disco"
      }`,
    );
  };

  const forceQuit = () => {
    allowCloseRef.current = true;
    if (isTauri) {
      void import("@tauri-apps/api/window").then(({ getCurrentWindow }) => getCurrentWindow().close());
    } else {
      window.close();
    }
  };

  const requestQuit = async () => {
    if (!(await confirmUnsavedChanges())) return;
    forceQuit();
  };

  const requestNewProject = async () => {
    if (!(await confirmUnsavedChanges())) return;
    newProject();
  };

  const requestLoadDemo = async () => {
    if (!(await confirmUnsavedChanges())) return;
    loadDemo();
  };

  const requestCloseProject = async () => {
    if (!(await confirmUnsavedChanges())) return;
    closeProject();
  };

  useEffect(() => {
    if (!isTauri) return;
    let unlisten: (() => void) | undefined;
    void import("@tauri-apps/api/window").then(({ getCurrentWindow }) => {
      void getCurrentWindow()
        .onCloseRequested(async (event) => {
          // Sin cambios pendientes (o cierre ya autorizado) la ventana se
          // cierra como siempre.
          if (allowCloseRef.current || !isDirtyRef.current) return;
          event.preventDefault();
          const confirmed = await confirmUnsavedChanges();
          if (!confirmed) return;
          allowCloseRef.current = true;
          await getCurrentWindow().close();
        })
        .then((dispose) => {
          unlisten = dispose;
        });
    });
    return () => unlisten?.();
  }, [confirmUnsavedChanges]);

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!isDirtyRef.current) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);

  useEffect(() => {
    const onSaveRequest = () => saveProject();
    window.addEventListener("pauta:save-project", onSaveRequest);
    return () => window.removeEventListener("pauta:save-project", onSaveRequest);
  });

  useEffect(() => {
    void getAppInfo().then((info) => {
      if (info) {
        notify(`${info.name} ${info.version} · spec ${info.specVersion} · motor Tauri ${info.tauriVersion}`);
      }
    });
  }, [notify]);

  const toggleTheme = () => setTheme((current) => (current === "dark" ? "light" : "dark"));

  const changeView = (next: ViewId) => {
    setView(next);
    notify(`Vista: ${viewLabels[next]}`);
  };

  const dispatchMacro = (id: string) => {
    setView("editor");
    window.setTimeout(() => {
      window.dispatchEvent(new CustomEvent("pauta:macro", { detail: id }));
    }, 40);
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing =
        target?.tagName === "INPUT" || target?.tagName === "TEXTAREA" || target?.isContentEditable;

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen(true);
        return;
      }
      if ((event.metaKey || event.ctrlKey) && /^[1-6]$/.test(event.key)) {
        event.preventDefault();
        const next = viewOrder[Number(event.key) - 1];
        if (next) changeView(next);
        return;
      }
      if (typing) return;
      if (/^[1-6]$/.test(event.key) && !event.metaKey && !event.ctrlKey && !event.altKey) {
        const next = viewOrder[Number(event.key) - 1];
        if (next) {
          event.preventDefault();
          changeView(next);
        }
      }
      if (event.key.toLowerCase() === "t") {
        toggleTheme();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLowerCase() === "m") {
        event.preventDefault();
        toggleLayout();
      }
      if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLowerCase() === "b") {
        event.preventDefault();
        toggleSidebar();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [layout, sidebarVisible, notify]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey)) return;
      const target = event.target as HTMLElement | null;
      const typing =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        target?.isContentEditable;
      const scriptFocused = target?.dataset.pautaScript === "true";
      const key = event.key.toLowerCase();
      if (key === "z" || key === "y") {
        if (typing && !scriptFocused) return;
        event.preventDefault();
        if (key === "y" || event.shiftKey) redoScript();
        else undoScript();
        return;
      }
      if (key === "n") {
        event.preventDefault();
        void requestNewProject();
      } else if (key === "o" && event.shiftKey) {
        event.preventDefault();
        void loadScript();
      } else if (key === "o") {
        event.preventDefault();
        void openProjectFile();
      } else if (key === "s" && event.shiftKey) {
        event.preventDefault();
        saveAs();
      } else if (key === "s") {
        event.preventDefault();
        saveProject();
      } else if (key === "u") {
        event.preventDefault();
        projectInfo();
      } else if (key === "r") {
        event.preventDefault();
        setBackupOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [requestNewProject, saveAs, projectInfo, saveProject, openProjectFile, loadScript, undoScript, redoScript]);

  const commands = useMemo<PaletteCommand[]>(() => {
    const go = (id: ViewId) => () => changeView(id);
    const takeCommands: PaletteCommand[] = snapshot.takes.map((take) => ({
      id: `take.${take.key}`,
      label: `TAKE #${take.key} · ${take.tc || "sin TC"} · ${take.characters.join(", ") || "sin personajes"}`,
      group: "Takes",
      hint: take.state === "revision" ? "revisión" : undefined,
      run: () => {
        selectTake(take.key);
        changeView("editor");
        notify(`Take #${take.key} · ${take.tc || "sin TC"}`);
      },
    }));
    const characterCommands: PaletteCommand[] = snapshot.characters.map((character) => ({
      id: `character.${character.character}`,
      label: `${character.character} · ${character.actor || "sin actor"} · ${character.takes} takes`,
      group: "Personajes",
      run: () => {
        changeView("graph");
        notify(`${character.character} · ${character.actor || "sin actor"} · ${character.takes} takes`);
      },
    }));
    return [
      ...takeCommands,
      ...characterCommands,
      { id: "view.editor", label: "Ir a Editor / Vídeo", group: "Ir a", shortcut: "⌘1", run: go("editor") },
      { id: "view.graph", label: "Ir a El Gráfico", group: "Ir a", shortcut: "⌘2", run: go("graph") },
      { id: "view.estadillo", label: "Ir a Estadillo", group: "Ir a", shortcut: "⌘3", run: go("estadillo") },
      { id: "view.convocatorias", label: "Ir a Convocatorias", group: "Ir a", shortcut: "⌘4", run: go("convocatorias") },
      { id: "view.dubcard", label: "Ir a DubCard", group: "Ir a", shortcut: "⌘5", run: go("dubcard") },
      { id: "view.settings", label: "Ir a Ajustes", group: "Ir a", shortcut: "⌘6", run: go("settings") },
      {
        id: "view.layout.toggle",
        label: layout === "clasica" ? "Cambiar a vista Estudio" : "Cambiar a vista Clásica MR2",
        group: "Disposición",
        shortcut: "⌘⇧M",
        hint:
          layout === "clasica"
            ? "Paneles completos con rail de takes e inspector."
            : "Vídeo grande a la izquierda y guion a la derecha.",
        run: toggleLayout,
      },
      {
        id: "view.sidebar.toggle",
        label: sidebarVisible ? "Plegar barra lateral" : "Expandir barra lateral",
        group: "Disposición",
        shortcut: "⌘⇧B",
        hint: sidebarVisible
          ? "Deja solo los iconos y gana espacio para el vídeo y el guion."
          : "Recupera la navegación completa entre vistas.",
        run: toggleSidebar,
      },
      {
        id: "macro.f1",
        label: "Macro F1 · sustituir por /(TC)",
        group: "Macros",
        shortcut: "F1",
        run: () => dispatchMacro("F1"),
      },
      {
        id: "macro.f2",
        label: "Macro F2 · ciclar modo TC",
        group: "Macros",
        shortcut: "F2",
        run: () => dispatchMacro("F2"),
      },
      {
        id: "macro.f3",
        label: "Macro F3 · TC de subtítulo",
        group: "Macros",
        shortcut: "F3",
        run: () => dispatchMacro("F3"),
      },
      {
        id: "macro.f11",
        label: "Macro F11 · ir al TC",
        group: "Macros",
        shortcut: "F11",
        run: () => dispatchMacro("F11"),
      },
      {
        id: "macro.f12",
        label: "Macro F12 · cambio de secuencia",
        group: "Macros",
        shortcut: "F12",
        run: () => dispatchMacro("F12"),
      },
      {
        id: "graph.refresh",
        label: "Recalcular El Gráfico y el Estadillo",
        group: "Producción",
        run: refresh,
      },
      {
        id: "project.new",
        label: "Nuevo proyecto",
        group: "Proyecto",
        shortcut: "⌘N",
        run: () => void requestNewProject(),
      },
      {
        id: "project.demo",
        label: "Cargar proyecto de ejemplo",
        group: "Proyecto",
        run: () => void requestLoadDemo(),
      },
      {
        id: "project.open",
        label: "Abrir proyecto o guion…",
        group: "Proyecto",
        shortcut: "⌘O",
        run: openProjectFile,
      },
      {
        id: "project.loadScript",
        label: "Cargar guion… (MR2 / RTF / TXT)",
        group: "Proyecto",
        shortcut: "⌘⇧O",
        run: loadScript,
      },
      {
        id: "project.save",
        label: "Guardar proyecto",
        group: "Proyecto",
        shortcut: "⌘S",
        run: saveProject,
      },
      {
        id: "project.saveAs",
        label: "Guardar como…",
        group: "Proyecto",
        shortcut: "⌘⇧S",
        run: saveAs,
      },
      {
        id: "project.saveMr2x",
        label: "Guardar como .mr2x (SQLite)…",
        group: "Proyecto",
        run: () => void saveMr2x(),
      },
      {
        id: "project.openMr2x",
        label: "Abrir proyecto .mr2x…",
        group: "Proyecto",
        run: () => void openMr2x(),
      },
      {
        id: "project.importCnv",
        label: "Importar base cnv (Access)…",
        group: "Proyecto",
        run: () => void importCnv(),
      },
      {
        id: "edit.undo",
        label: canUndo ? "Deshacer último cambio" : "Deshacer (sin cambios)",
        group: "Edición",
        shortcut: "⌘Z",
        run: undoScript,
      },
      {
        id: "edit.redo",
        label: canRedo ? "Rehacer cambio" : "Rehacer (sin cambios)",
        group: "Edición",
        shortcut: "⇧⌘Z",
        run: redoScript,
      },
      {
        id: "video.waveform",
        label: "Mostrar / ocultar waveform",
        group: "Vídeo",
        shortcut: "W",
        run: () => window.dispatchEvent(new Event("pauta:toggle-waveform")),
      },
      {
        id: "edit.find",
        label: "Buscar y reemplazar…",
        group: "Edición",
        shortcut: "⌘F",
        run: () => window.dispatchEvent(new Event("pauta:find")),
      },
      {
        id: "project.backups",
        label: "Recuperar texto auto-guardado…",
        group: "Proyecto",
        shortcut: "⌘R",
        run: () => setBackupOpen(true),
      },
      {
        id: "project.exportLegacy",
        label: "Exportar proyecto MR2 clásico…",
        group: "Proyecto",
        run: () => void exportLegacy(),
      },
      {
        id: "tools.pautado",
        label: "Pautado automático adaptativo…",
        group: "Comandos especiales",
        run: () => setPautadoMode("adaptive"),
      },
      {
        id: "tools.pautadoSmart",
        label: "Pautado inteligente (8–10 líneas)…",
        group: "Comandos especiales",
        run: () => setPautadoMode("smart"),
      },
      {
        id: "tools.exportPdf",
        label: "Exportar PDF de atril…",
        group: "Exportar",
        run: () => void runExport("pdf"),
      },
      {
        id: "tools.exportXlsx",
        label: "Exportar libro Excel…",
        group: "Exportar",
        run: () => void runExport("xlsx"),
      },
      {
        id: "tools.exportSrt",
        label: "Exportar subtítulos SRT…",
        group: "Exportar",
        run: () => void runExport("srt"),
      },
      {
        id: "tools.exportEstadilloTxt",
        label: "Exportar Estadillo completo (.txt)…",
        group: "Exportar",
        run: () => void runExport("estadillo-txt"),
      },
      {
        id: "project.close",
        label: "Cerrar proyecto",
        group: "Proyecto",
        run: requestCloseProject,
      },
      {
        id: "project.info",
        label: "Información del proyecto",
        group: "Proyecto",
        shortcut: "⌘U",
        run: projectInfo,
      },
      {
        id: "appearance.theme",
        label: "Cambiar tema oscuro / claro",
        group: "Apariencia",
        shortcut: "T",
        run: toggleTheme,
      },
      {
        id: "help.shortcuts",
        label: "Ver atajos de teclado",
        group: "Ayuda",
        shortcut: "?",
        run: () =>
          notify("⌘⇧M vista clásica/estudio · ⌘⇧B menú lateral · 0 take · F1–F12 macros · F2 modo TC · F11 ir a TC · 7/9/8 loop · ⌘K paleta"),
      },
    ];
  }, [layout, notify, refresh, save, sidebarVisible, requestNewProject, requestLoadDemo, closeProject, saveAs, projectInfo, openProjectFile, saveProject, loadScript, requestCloseProject, openMr2x, saveMr2x, runExport, exportLegacy, snapshot.takes, snapshot.characters, selectTake, canUndo, canRedo, undoScript, redoScript]);

  const missing = snapshot.counters.missingTc;
  const withoutActor = snapshot.graph.rows.filter((row) => !row.actor.trim()).length;
  const options = { fps: fpsValue(snapshot.fps), dropFrame: snapshot.dropFrame };
  const titleTc = formatTimecode(parseTimecode(activeTake?.tc, options), options);
  const showWelcome = !hasProject && !hasMedia;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <TitleBar
        project={snapshot.title}
        tc={titleTc}
        fps={snapshot.fps}
        dropFrame={snapshot.dropFrame}
        onFpsChange={setFps}
        saveState={saveState}
        theme={theme}
        onToggleTheme={toggleTheme}
        onOpenPalette={() => setPaletteOpen(true)}
        onSave={saveProject}
        syncOk={missing === 0}
        layout={layout}
        onToggleLayout={toggleLayout}
        sidebarVisible={sidebarVisible}
        onToggleSidebar={toggleSidebar}
        followCursor={followCursor}
        autoScroll={autoScroll}
        onToggleFollowCursor={() => {
          setFollowCursor(!followCursor);
          notify(
            followCursor
              ? "Seguir cursor en vídeo desactivado"
              : "Seguir cursor en vídeo · clic en el guion salta al frame",
          );
        }}
        onToggleAutoScroll={() => {
          setAutoScroll(!autoScroll);
          notify(
            autoScroll
              ? "Auto-seguir TC desactivado"
              : "Auto-seguir TC activo · la vista sigue al take activo",
          );
        }}
        compact={layout === "clasica"}
      />

      <AppMenu
        layout={layout}
        sidebarVisible={sidebarVisible}
        onNewProject={requestNewProject}
        onOpenProject={openProjectFile}
        onOpenMr2x={() => void openMr2x()}
        onLoadScript={loadScript}
        onLoadDemo={requestLoadDemo}
        onSaveProject={saveProject}
        onSaveAs={saveAs}
        onSaveMr2x={() => void saveMr2x()}
        onImportSrt={() => void importSrt()}
        onImportDocx={() => void importDocx()}
        onImportCnv={() => void importCnv()}
        onBackups={() => setBackupOpen(true)}
        onPautado={() => setPautadoMode("adaptive")}
        onPautadoSmart={() => setPautadoMode("smart")}
        onPautadoCharacter={() => setPautadoMode("character")}
        onTextTool={(action) => void runTextTool(action)}
        onExport={(format) => void runExport(format)}
        onExportLegacy={() => void exportLegacy()}
        onUndo={undoScript}
        onRedo={redoScript}
        onFind={() => window.dispatchEvent(new Event("pauta:find"))}
        onToggleWaveform={() => window.dispatchEvent(new Event("pauta:toggle-waveform"))}
        onCloseProject={requestCloseProject}
        onProjectInfo={projectInfo}
        onQuit={requestQuit}
        onNavigate={changeView}
        onToggleLayout={toggleLayout}
        onToggleSidebar={toggleSidebar}
        onMacro={dispatchMacro}
        onOpenPalette={() => setPaletteOpen(true)}
        onNotify={notify}
      />

      <input
        ref={fileInputRef}
        type="file"
        accept=".PTA,.pta,.txt,.mr2,.srt,.rtf,text/plain"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (!file) return;
          const input = event.target;
          void (async () => {
            if (!(await confirmUnsavedChanges())) {
              input.value = "";
              return;
            }
            const lower = file.name.toLowerCase();
            if (fileModeRef.current === "project" || lower.endsWith(".pta")) {
              const content = await file.text();
              importProject(content, null);
              setView("editor");
            } else if (lower.endsWith(".mr2") || lower.endsWith(".rtf")) {
              notify("La carga de MR2/RTF está disponible en la app de escritorio");
            } else {
              const text = await file.text();
              openProject(text, file.name);
              setView("editor");
            }
            input.value = "";
          })();
        }}
      />

      <div className="flex min-h-0 flex-1">
        {!showWelcome ? (
          <Sidebar
            view={view}
            theme={theme}
            collapsed={!sidebarVisible}
            onChange={changeView}
            onToggleTheme={toggleTheme}
            onToggleCollapsed={toggleSidebar}
            badges={{
              editor: missing,
              graph: withoutActor,
              convocatorias: agendaPlan.conflicts.length,
            }}
          />
        ) : null}
        <main className="flex min-w-0 flex-1 flex-col">
          {showWelcome ? (
            <WelcomeScreen
              onNewProject={requestNewProject}
              onLoadScript={loadScript}
              onOpenProject={openProjectFile}
              onLoadVideo={(file) => {
                void openVideoFile(file);
                setView("editor");
              }}
              onOpenVlc={() => {
                void openVlc();
                setView("editor");
              }}
              onLoadDemo={requestLoadDemo}
              vlcAvailable={isTauri}
              recentProjects={recentProjects}
              onOpenRecent={(path) => void openRecentProject(path)}
              onForgetRecent={forgetRecentProject}
              onClearRecent={clearRecentProjects}
            />
          ) : null}
          {!showWelcome && view === "editor" ? (
            <EditorView
              layout={layout}
              onToggleLayout={toggleLayout}
              onNavigate={changeView}
              onLoadScript={() => void loadScript()}
            />
          ) : null}
          {!showWelcome && view === "graph" ? <GraphView layout={layout} /> : null}
          {!showWelcome && view === "estadillo" ? <EstadilloView /> : null}
          {!showWelcome && view === "convocatorias" ? (
            <ConvocatoriasView onOpenDubCard={() => changeView("dubcard")} />
          ) : null}
          {!showWelcome && view === "dubcard" ? <DubCardView /> : null}
          {!showWelcome && view === "settings" ? (
            <SettingsView theme={theme} onToggleTheme={toggleTheme} />
          ) : null}
        </main>
      </div>

      {!showWelcome && layout === "estudio" ? (
        <StatusBar
          counters={snapshot.counters}
          selection={activeTake ? `Take ${activeTake.key}` : undefined}
          message={message}
          estimatedMinutes={Math.ceil(
            (snapshot.counters.effective * 60) / Math.max(1, roomRate),
          )}
        />
      ) : null}

      <CommandPalette open={paletteOpen} commands={commands} onClose={() => setPaletteOpen(false)} />

      <BackupDialog open={backupOpen} onClose={() => setBackupOpen(false)} />
      <ImportPreviewDialog
        preview={importPreview}
        onClose={() => setImportPreview(null)}
        onApply={applyImport}
      />

      <PautadoDialog
        open={pautadoMode !== null}
        initialMode={pautadoMode ?? "adaptive"}
        onClose={() => setPautadoMode(null)}
      />

      <ConfirmUnsavedDialog
        open={confirmOpen}
        projectTitle={snapshot.title}
        busy={confirmBusy}
        onSave={() => void handleConfirmSave()}
        onDiscard={handleConfirmDiscard}
        onCancel={handleConfirmCancel}
      />

      {saveState === "saving" ? (
        <div className="pointer-events-none fixed bottom-10 right-4 rounded-md border border-line bg-surface-2 px-3 py-2 text-[10px] text-ink-2 shadow-panel">
          Guardando proyecto…
        </div>
      ) : null}
    </div>
  );
}

export default function App() {
  return (
    <>
      <StudioProvider>
        <PlayerProvider>
          <StudioApp />
        </PlayerProvider>
      </StudioProvider>
      <SplashScreen />
    </>
  );
}
