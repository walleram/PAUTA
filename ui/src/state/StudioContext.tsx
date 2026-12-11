import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  demoAgenda,
  demoCast,
  demoProject,
  demoScript,
  demoTakeStates,
  insertMacros,
} from "../data/demo";
import { analyzeLocally, initialSnapshot, markKey, updateSnapshotMark } from "../lib/analysis";
import { normalizeHexColor } from "../constants/chartColors";
import {
  fpsValue,
  framesToTimecode,
  normalizeFpsInput,
  secondsToFrames,
  timecodeToFrames,
} from "../lib/timecode";
import { planAgendaLocally } from "../lib/agenda";
import { sanitizeScriptText } from "../lib/script";
import {
  agendaPlan,
  dubcardBuild,
  getMediaStatus,
  projectAnalyze,
  scriptRevisionCreate,
  scriptRevisionRemove,
  type ExportRequest,
  type StoredProject,
} from "../lib/ipc";
import type {
  AgendaAssignment,
  AgendaPlan,
  AnalyzeRequest,
  CastMember,
  Convocation,
  DubCardData,
  GraphMark,
  MediaStatus,
  ProjectSnapshot,
  ProjectTeam,
  SaveState,
  TakeState,
  TcOffsetSource,
  TimecodeReference,
  VideoMetadata,
} from "../types";

interface StudioContextValue {
  snapshot: ProjectSnapshot;
  scriptText: string;
  setScriptText: (value: string) => void;
  activeTakeKey: string;
  activeTake: ProjectSnapshot["takes"][number] | undefined;
  selectTake: (key: string) => void;
  currentTc: string;
  nextTakeNumber: number;
  lastCharacter: string;
  /** Offset de TC: `displayFrames = frameVídeo + tcOffsetFrames`. */
  tcOffsetFrames: number;
  tcOffsetSource: TcOffsetSource;
  /** Ruta del vídeo al que pertenece el offset calibrado. */
  videoPath: string;
  /** Último TC objetivo calibrado y segundo de vídeo de referencia. */
  tcReferenceTc: string;
  tcReferenceSeconds: number;
  setTimecodeOffset: (
    frames: number,
    source: TcOffsetSource,
    path?: string,
    reference?: TimecodeReference,
  ) => void;
  /** Aplica FPS y Start TC detectados en los metadatos del vídeo. */
  applyVideoMetadata: (metadata: VideoMetadata) => void;
  cast: CastMember[];
  setCast: (cast: CastMember[]) => void;
  setCastMember: (character: string, actor: string) => void;
  setCharacterColor: (character: string, color: string | null) => void;
  takeStates: Record<string, TakeState>;
  setTakeState: (key: string, state: TakeState) => void;
  marks: Record<string, GraphMark | "NONE">;
  applyMark: (character: string, take: string, mark: GraphMark | null) => void;
  /** Overrides de color por celda (`personaje\0take -> #RRGGBB`). */
  cellColors: Record<string, string>;
  setCellColor: (character: string, take: string, color: string | null) => void;
  /** Leyenda de colores (`#rrggbb -> nombre opcional`). */
  colorLabels: Record<string, string>;
  setColorLabel: (hex: string, label: string) => void;
  /** Deja toda la matriz sin color de convocatoria (personajes y celdas). */
  clearAllChartColors: () => void;
  agenda: Convocation[];
  setAgenda: (agenda: Convocation[]) => void;
  agendaPlan: AgendaPlan;
  addConvocation: () => string;
  updateConvocation: (id: string, patch: Partial<Convocation>) => void;
  deleteConvocation: (id: string) => void;
  assignActor: (id: string, assignment: AgendaAssignment) => string | null;
  removeAssignment: (id: string, actor: string) => void;
  actors: string[];
  totalTakes: number;
  mediaStatus: MediaStatus | null;
  dubCard: DubCardData | null;
  buildDubCard: (limit: number) => void;
  saveState: SaveState;
  /**
   * Bandera booleana centralizada de cambios sin guardar. Se deriva del estado
   * canónico `saveState` para que el indicador "• Sin guardar" de la barra
   * superior y la protección de cierre nunca puedan desincronizarse.
   */
  isDirty: boolean;
  save: () => void;
  hasProject: boolean;
  newProject: () => void;
  loadDemo: () => void;
  openProject: (text: string, fileName: string, title?: string) => void;
  closeProject: () => void;
  projectPath: string | null;
  setProjectPath: (path: string | null) => void;
  exportProject: () => string;
  importProject: (content: string, path?: string | null) => boolean;
  status: "loading" | "ready";
  message: string;
  notify: (message: string) => void;
  revisionPolicy: "latest" | "all" | "base";
  setRevisionPolicy: (policy: "latest" | "all" | "base") => void;
  /** Ritmo de sala configurable (takes/hora), por defecto 15. */
  roomRate: number;
  setRoomRate: (value: number) => void;
  refresh: () => void;
  macros: typeof insertMacros;
  settings: ProjectSnapshot["settings"];
  team: ProjectTeam;
  setTeam: (team: ProjectTeam) => void;
  projectTitle: string;
  setProjectTitle: (title: string) => void;
  projectSubtitle: string;
  setProjectSubtitle: (subtitle: string) => void;
  settingsContent: string;
  setSettingsContent: (content: string) => void;
  undoScript: () => void;
  redoScript: () => void;
  canUndo: boolean;
  canRedo: boolean;
  fps: string;
  setFps: (fps: string) => void;
  dropFrame: boolean;
  setDropFrame: (value: boolean) => void;
  buildStoredProject: () => StoredProject;
  loadStoredProject: (project: StoredProject) => void;
  buildExportRequest: (
    format: ExportRequest["format"],
    extra?: Partial<ExportRequest>,
  ) => ExportRequest;
  backups: BackupEntry[];
  createBackup: () => void;
  restoreBackup: (id: string) => void;
  createRevision: (duplicate: boolean) => void;
  deleteRevision: () => void;
}

export interface BackupEntry {
  id: string;
  savedAt: string;
  title: string;
  subtitle: string;
  script: string;
  cast: CastMember[];
  takeStates: Record<string, TakeState>;
  marks: Record<string, GraphMark | "NONE">;
  agenda: Convocation[];
  revisionPolicy: "latest" | "all" | "base";
  team: ProjectTeam;
  fps: string;
  dropFrame: boolean;
  settingsContent: string;
  cellColors: Record<string, string>;
  colorLabels: Record<string, string>;
  tcOffsetFrames: number;
  tcOffsetSource: TcOffsetSource;
  tcReferenceTc: string;
  tcReferenceSeconds: number;
  videoPath: string;
}

const StudioContext = createContext<StudioContextValue | null>(null);

function marksToRequest(marks: Record<string, GraphMark | "NONE">): AnalyzeRequest["marks"] {
  return Object.entries(marks).flatMap(([key, mark]) => {
    const [character, take] = key.split("\u0000");
    if (!character || !take) return [];
    return [{ character, take, mark: mark === "NONE" ? ("" as const) : mark }];
  });
}

function cellColorsToRequest(cellColors: Record<string, string>): AnalyzeRequest["cellColors"] {
  return Object.entries(cellColors).flatMap(([key, color]) => {
    const [character, take] = key.split("\u0000");
    if (!character || !take || !color) return [];
    return [{ character, take, color }];
  });
}

export function StudioProvider({ children }: { children: ReactNode }) {
  const [snapshot, setSnapshot] = useState<ProjectSnapshot>(initialSnapshot);
  const [scriptText, setScriptTextState] = useState("");
  const [projectTitle, setProjectTitle] = useState("SIN PROYECTO");
  const [projectSubtitle, setProjectSubtitle] = useState("");
  const [team, setTeam] = useState<ProjectTeam>({
    director: "",
    assistant: "",
    translator: "",
    mixer: "",
  });
  const [fps, setFpsState] = useState("25");
  const [dropFrame, setDropFrameState] = useState(false);
  const [roomRate, setRoomRateState] = useState(() => {
    if (typeof localStorage === "undefined") return 15;
    const raw = Number(localStorage.getItem("pauta.roomRate"));
    return Number.isFinite(raw) && raw >= 1 ? raw : 15;
  });
  const [settingsContent, setSettingsContent] = useState("");
  const [tcOffsetFrames, setTcOffsetFramesState] = useState(0);
  const [tcOffsetSource, setTcOffsetSource] = useState<TcOffsetSource>("none");
  const [tcReferenceTc, setTcReferenceTc] = useState("");
  const [tcReferenceSeconds, setTcReferenceSeconds] = useState(0);
  const [videoPath, setVideoPath] = useState("");
  const [cast, setCast] = useState<CastMember[]>([]);
  const [takeStates, setTakeStates] = useState<Record<string, TakeState>>({});
  const [marks, setMarks] = useState<Record<string, GraphMark | "NONE">>({});
  const [cellColors, setCellColors] = useState<Record<string, string>>({});
  const [colorLabels, setColorLabels] = useState<Record<string, string>>({});
  const [revisionPolicy, setRevisionPolicy] = useState<"latest" | "all" | "base">("latest");
  const [activeTakeKey, setActiveTakeKey] = useState("");
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState<"loading" | "ready">("ready");
  const [mediaStatus, setMediaStatus] = useState<MediaStatus | null>(null);
  const [dubCard, setDubCard] = useState<DubCardData | null>(null);
  const [agenda, setAgenda] = useState<Convocation[]>([]);
  const [projectPath, setProjectPath] = useState<string | null>(null);
  const [hasProject, setHasProject] = useState(false);
  const [backups, setBackups] = useState<BackupEntry[]>(loadBackups);
  const [agendaPlanState, setAgendaPlanState] = useState<AgendaPlan>(() =>
    planAgendaLocally([], 0),
  );
  const requestRef = useRef(0);
  const messageTimer = useRef<number | undefined>(undefined);
  const backupRef = useRef<() => void>(() => {});
  const historyRef = useRef<string[]>([""]);
  const historyIndexRef = useRef(0);
  const lastHistoryAtRef = useRef(0);
  const [historyVersion, setHistoryVersion] = useState(0);

  const notify = useCallback((text: string) => {
    setMessage(text);
    if (messageTimer.current !== undefined) window.clearTimeout(messageTimer.current);
    messageTimer.current = window.setTimeout(() => setMessage(""), 4600);
  }, []);

  useEffect(
    () => () => {
      if (messageTimer.current !== undefined) window.clearTimeout(messageTimer.current);
    },
    [],
  );

  const setRoomRate = useCallback((value: number) => {
    const next = Math.max(1, Math.min(240, Math.round(Number(value) || 15)));
    setRoomRateState(next);
    if (typeof localStorage !== "undefined") {
      localStorage.setItem("pauta.roomRate", String(next));
    }
  }, []);

  useEffect(() => {
    void getMediaStatus().then((value) => setMediaStatus(value));
  }, []);

  const request = useMemo<AnalyzeRequest>(
    () => ({
      script: scriptText,
      settings: settingsContent || undefined,
      fps,
      dropFrame,
      title: projectTitle,
      subtitle: projectSubtitle,
      team,
      cast: cast.map((member) => ({ ...member, color: member.color ?? "" })),
      marks: marksToRequest(marks),
      cellColors: cellColorsToRequest(cellColors),
      colorLabels,
      takeStates,
      revisionPolicy,
    }),
    [scriptText, settingsContent, fps, dropFrame, projectTitle, projectSubtitle, team, cast, marks, cellColors, colorLabels, takeStates, revisionPolicy],
  );

  const localSnapshot = useMemo(() => analyzeLocally(request), [request]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const requestId = requestRef.current + 1;
      requestRef.current = requestId;
      setSnapshot(localSnapshot);
      setStatus(isTauriAvailable() ? "loading" : "ready");
      void projectAnalyze(request).then((remote) => {
        if (!remote || requestRef.current !== requestId) {
          setStatus("ready");
          return;
        }
        setSnapshot(remote);
        setStatus("ready");
      });
    }, 220);
    return () => window.clearTimeout(timer);
  }, [localSnapshot, request]);

  useEffect(() => {
    setSnapshot((current) => (current.takes.some((take) => take.key === activeTakeKey) ? current : localSnapshot));
    if (!localSnapshot.takes.some((take) => take.key === activeTakeKey)) {
      setActiveTakeKey(localSnapshot.takes[0]?.key ?? "1");
    }
  }, [localSnapshot, activeTakeKey]);

  const totalTakes = snapshot.estadillo.totalTakes;

  useEffect(() => {
    const local = planAgendaLocally(agenda, totalTakes, roomRate);
    setAgendaPlanState(local);
    let cancelled = false;
    void agendaPlan({
      projectTotal: totalTakes,
      defaultTakesPerHour: roomRate,
      convocations: agenda.map((convocation) => ({
        id: convocation.id,
        date: convocation.date,
        shift: convocation.shift,
        room: convocation.room,
        technician: convocation.technician,
        assignments: convocation.assignments.map((assignment) => ({
          actor: assignment.actor,
          characters: assignment.characters,
          takes: assignment.takes,
          startMinute: assignment.startMinute,
          takesPerHour: assignment.takesPerHour,
        })),
      })),
    }).then((remote) => {
      if (!cancelled && remote) setAgendaPlanState(remote);
    });
    return () => {
      cancelled = true;
    };
  }, [agenda, roomRate, totalTakes]);

  const pushHistory = useCallback(
    (value: string, coalesce: boolean) => {
      const normalized = sanitizeScriptText(value);
      if (normalized === scriptText) return;
      let stack = historyRef.current;
      let index = historyIndexRef.current;
      if (index < stack.length - 1) {
        stack = stack.slice(0, index + 1);
      }
      const now = Date.now();
      if (coalesce && index > 0 && now - lastHistoryAtRef.current < 450) {
        stack[index] = normalized;
      } else {
        stack.push(normalized);
        index += 1;
      }
      if (stack.length > 100) {
        stack = stack.slice(stack.length - 100);
        index = stack.length - 1;
      }
      historyRef.current = stack;
      historyIndexRef.current = index;
      lastHistoryAtRef.current = now;
      setScriptTextState(normalized);
      setSaveState("dirty");
      setHistoryVersion((version) => version + 1);
    },
    [scriptText],
  );

  const setScriptText = useCallback(
    (value: string) => pushHistory(value, true),
    [pushHistory],
  );

  /**
   * Recalcula el offset con el nuevo FPS/DF usando el último punto calibrado.
   *
   * Para Start TC embebido la referencia es el inicio del vídeo (`0 s`). Para
   * calibración manual se conserva el segundo de vídeo donde se calibró.
   */
  const recalibrateTimecode = useCallback(
    (nextFps: string, nextDropFrame: boolean) => {
      if (tcOffsetSource === "none") return;
      const oldOptions = { fps: fpsValue(fps), dropFrame };
      const reference =
        tcReferenceTc.trim() ||
        (tcOffsetSource === "embedded" && tcOffsetFrames > 0
          ? framesToTimecode(tcOffsetFrames, oldOptions)
          : "");
      if (!reference) return;
      const nextOptions = { fps: fpsValue(nextFps), dropFrame: nextDropFrame };
      const target = timecodeToFrames(reference, nextOptions);
      const video = secondsToFrames(tcReferenceSeconds, nextOptions);
      setTcOffsetFramesState(target - video);
    },
    [dropFrame, fps, tcOffsetFrames, tcOffsetSource, tcReferenceSeconds, tcReferenceTc],
  );

  /**
   * Fija el offset de TC del vídeo. El offset pertenece al proyecto (se guarda
   * en `.mr2x`/`.PTA`) y lo consume el reproductor para calcular el TC visible.
   */
  const setTimecodeOffset = useCallback(
    (
      frames: number,
      source: TcOffsetSource,
      path?: string,
      reference?: TimecodeReference,
    ) => {
      setTcOffsetFramesState(Math.round(frames));
      setTcOffsetSource(source);
      if (path !== undefined) setVideoPath(path);
      if (reference) {
        setTcReferenceTc(reference.tc);
        setTcReferenceSeconds(reference.seconds);
      } else {
        setTcReferenceTc("");
        setTcReferenceSeconds(0);
      }
      setSaveState("dirty");
    },
    [],
  );

  /**
   * Aplica FPS y Start TC detectados al abrir un vídeo.
   *
   * Si no hay Start TC se inicializa a 0 (`SIN TC EMBEBIDO · CALIBRAR`), salvo
   * que el proyecto ya tuviera una calibración manual para ese mismo archivo.
   */
  const applyVideoMetadata = useCallback(
    (metadata: VideoMetadata) => {
      const nextFps = metadata.fps
        ? normalizeFpsInput(metadata.fps) ?? metadata.fps
        : fps;
      const keepManual =
        tcOffsetSource === "manual" &&
        Boolean(metadata.path) &&
        videoPath === metadata.path;
      const nextDropFrame = keepManual
        ? dropFrame
        : metadata.dropFrame ?? dropFrame;

      if (metadata.fps) setFpsState(nextFps);
      if (!keepManual && metadata.dropFrame !== undefined) {
        setDropFrameState(nextDropFrame);
      }

      if (keepManual) {
        setVideoPath(metadata.path);
        if (tcReferenceTc.trim()) {
          const options = { fps: fpsValue(nextFps), dropFrame: nextDropFrame };
          const target = timecodeToFrames(tcReferenceTc, options);
          const video = secondsToFrames(tcReferenceSeconds, options);
          setTcOffsetFramesState(target - video);
        }
        setSaveState("dirty");
        return;
      }

      if (metadata.startTc) {
        const options = { fps: fpsValue(nextFps), dropFrame: nextDropFrame };
        setTcOffsetFramesState(timecodeToFrames(metadata.startTc, options));
        setTcOffsetSource("embedded");
        setTcReferenceTc(metadata.startTc);
        setTcReferenceSeconds(0);
        setVideoPath(metadata.path);
        setSaveState("dirty");
        return;
      }

      if (metadata.startFrames !== null) {
        setTcOffsetFramesState(Math.round(metadata.startFrames));
        setTcOffsetSource("embedded");
        setTcReferenceTc("");
        setTcReferenceSeconds(0);
        setVideoPath(metadata.path);
        setSaveState("dirty");
        return;
      }

      setTcOffsetFramesState(0);
      setTcOffsetSource("none");
      setTcReferenceTc("");
      setTcReferenceSeconds(0);
      setVideoPath(metadata.path);
      setSaveState("dirty");
    },
    [dropFrame, fps, tcOffsetSource, tcReferenceSeconds, tcReferenceTc, videoPath],
  );

  const resetHistory = useCallback((value: string) => {
    historyRef.current = [value];
    historyIndexRef.current = 0;
    lastHistoryAtRef.current = 0;
    setHistoryVersion((version) => version + 1);
  }, []);

  const undoScript = useCallback(() => {
    const index = historyIndexRef.current;
    if (index <= 0) {
      notify("No hay más deshacer");
      return;
    }
    historyIndexRef.current = index - 1;
    setScriptTextState(historyRef.current[index - 1] ?? "");
    setSaveState("dirty");
    lastHistoryAtRef.current = 0;
    setHistoryVersion((version) => version + 1);
    notify("Deshecho");
  }, [notify]);

  const redoScript = useCallback(() => {
    const index = historyIndexRef.current;
    if (index >= historyRef.current.length - 1) {
      notify("No hay más rehacer");
      return;
    }
    historyIndexRef.current = index + 1;
    setScriptTextState(historyRef.current[index + 1] ?? "");
    setSaveState("dirty");
    lastHistoryAtRef.current = 0;
    setHistoryVersion((version) => version + 1);
    notify("Rehecho");
  }, [notify]);

  const canUndo = historyVersion >= 0 && historyIndexRef.current > 0;
  const canRedo =
    historyVersion >= 0 && historyIndexRef.current < historyRef.current.length - 1;

  const selectTake = useCallback((key: string) => {
    setActiveTakeKey(key);
  }, []);

  const activeTake = useMemo(
    () => snapshot.takes.find((take) => take.key === activeTakeKey) ?? snapshot.takes[0],
    [snapshot.takes, activeTakeKey],
  );

  const currentTc = activeTake?.tc || snapshot.takes[0]?.tc || "00:00:00:00";

  const nextTakeNumber = useMemo(
    () => snapshot.takes.reduce((max, take) => Math.max(max, take.base), 0) + 1,
    [snapshot.takes],
  );

  const lastCharacter = useMemo(() => {
    const line = [...snapshot.scriptLines].reverse().find((item) => item.kind === "character");
    return line?.character ?? snapshot.characters[0]?.character ?? "PERSONAJE";
  }, [snapshot.scriptLines, snapshot.characters]);

  const setCastMember = useCallback((character: string, actor: string) => {
    setCast((current) => {
      const existing = current.find((member) => member.character === character);
      if (existing) {
        return current.map((member) =>
          member.character === character ? { ...member, actor } : member,
        );
      }
      return [
        ...current,
        {
          character,
          actor,
          color: null,
          pending: 0,
        },
      ];
    });
    setSaveState("dirty");
  }, []);

  const setCharacterColor = useCallback((character: string, color: string | null) => {
    const normalized = color ? normalizeHexColor(color) : null;
    setCast((current) =>
      current.map((member) => (member.character === character ? { ...member, color: normalized } : member)),
    );
    setCellColors((current) => {
      const next = { ...current };
      for (const key of Object.keys(next)) {
        if (key.startsWith(`${character}\u0000`)) delete next[key];
      }
      return next;
    });
    setSnapshot((current) => ({
      ...current,
      characters: current.characters.map((member) =>
        member.character === character ? { ...member, color: normalized } : member,
      ),
      graph: {
        ...current.graph,
        rows: current.graph.rows.map((row) =>
          row.character === character ? { ...row, color: normalized, cellColors: {} } : row,
        ),
      },
      estadillo: {
        ...current.estadillo,
        rows: current.estadillo.rows.map((row) =>
          row.character === character ? { ...row, color: normalized } : row,
        ),
      },
    }));
    setSaveState("dirty");
  }, []);

  const setCellColor = useCallback((character: string, take: string, color: string | null) => {
    const key = markKey(character, take);
    const normalized = color ? normalizeHexColor(color) : null;
    setCellColors((current) => {
      const next = { ...current };
      if (normalized) next[key] = normalized;
      else delete next[key];
      return next;
    });
    setSnapshot((current) => ({
      ...current,
      graph: {
        ...current.graph,
        rows: current.graph.rows.map((row) => {
          if (row.character !== character) return row;
          const cellColors = { ...row.cellColors };
          if (normalized) cellColors[take] = normalized;
          else delete cellColors[take];
          return { ...row, cellColors };
        }),
      },
    }));
    setSaveState("dirty");
  }, []);

  const setColorLabel = useCallback((hex: string, label: string) => {
    const normalized = normalizeHexColor(hex);
    if (!normalized) return;
    const hasText = label.trim().length > 0;
    setColorLabels((current) => {
      const next = { ...current };
      // Se conserva el texto tal cual (incluidos espacios intermedios) para
      // que el campo de leyenda no pierda caracteres mientras se escribe.
      if (hasText) next[normalized] = label;
      else delete next[normalized];
      return next;
    });
    setSnapshot((current) => ({
      ...current,
      colorLabels: hasText
        ? { ...current.colorLabels, [normalized]: label }
        : Object.fromEntries(
            Object.entries(current.colorLabels).filter(([key]) => key !== normalized),
          ),
    }));
    setSaveState("dirty");
  }, []);

  const clearAllChartColors = useCallback(() => {
    setCast((current) => current.map((member) => ({ ...member, color: null })));
    setCellColors({});
    setColorLabels({});
    setSnapshot((current) => ({
      ...current,
      colorLabels: {},
      characters: current.characters.map((member) => ({ ...member, color: null })),
      graph: {
        ...current.graph,
        rows: current.graph.rows.map((row) => ({
          ...row,
          color: null,
          cellColors: {},
        })),
      },
      estadillo: {
        ...current.estadillo,
        rows: current.estadillo.rows.map((row) => ({ ...row, color: null })),
        colors: [],
      },
    }));
    setSaveState("dirty");
  }, []);

  const setTakeState = useCallback((key: string, state: TakeState) => {
    setTakeStates((current) => ({ ...current, [key]: state }));
    setSaveState("dirty");
  }, []);

  const applyMark = useCallback((character: string, take: string, mark: GraphMark | null) => {
    setMarks((current) => {
      const next = { ...current };
      const key = markKey(character, take);
      if (mark) next[key] = mark;
      else next[key] = "NONE";
      return next;
    });
    setSnapshot((current) => updateSnapshotMark(current, character, take, mark));
    setSaveState("dirty");
  }, []);

  const addConvocation = useCallback(() => {
    const index = agenda.length;
    const date = `0${Math.min(9, 8 + Math.floor(index / 2))}/08/2026`;
    const convocation: Convocation = {
      id: `conv-${Date.now()}`,
      date,
      shift: index % 2 === 0 ? "Mañana" : "Tarde",
      room: index % 2 === 0 ? "Sala 1" : "Sala 2",
      technician: index % 2 === 0 ? "Nico" : "Lucía",
      assignments: [],
    };
    setAgenda((current) => [...current, convocation]);
    setSaveState("dirty");
    notify(`Nueva convocatoria ${convocation.date} · ${convocation.shift}`);
    return convocation.id;
  }, [agenda.length, notify]);

  const updateConvocation = useCallback((id: string, patch: Partial<Convocation>) => {
    setAgenda((current) =>
      current.map((convocation) => (convocation.id === id ? { ...convocation, ...patch } : convocation)),
    );
    setSaveState("dirty");
  }, []);

  const deleteConvocation = useCallback(
    (id: string) => {
      setAgenda((current) => current.filter((convocation) => convocation.id !== id));
      setSaveState("dirty");
      notify("Convocatoria eliminada");
    },
    [notify],
  );

  const assignActor = useCallback(
    (id: string, assignment: AgendaAssignment) => {
      const existing = agenda.find((convocation) =>
        convocation.assignments.some((item) => item.actor === assignment.actor),
      );
      if (existing) {
        const text = `${assignment.actor} ya está en ${existing.date} · ${existing.shift} · ${existing.room}`;
        notify(text);
        return text;
      }
      setAgenda((current) =>
        current.map((convocation) =>
          convocation.id === id
            ? {
                ...convocation,
                assignments: [...convocation.assignments, { ...assignment, status: "confirmed" }],
              }
            : convocation,
        ),
      );
      setSaveState("dirty");
      notify(`${assignment.actor} convocado · ${assignment.takes} takes`);
      return null;
    },
    [agenda, notify],
  );

  const removeAssignment = useCallback((id: string, actor: string) => {
    setAgenda((current) =>
      current.map((convocation) =>
        convocation.id === id
          ? { ...convocation, assignments: convocation.assignments.filter((item) => item.actor !== actor) }
          : convocation,
      ),
    );
    setSaveState("dirty");
  }, []);

  const actors = useMemo(
    () => Array.from(new Set(cast.map((member) => member.actor).filter(Boolean))).sort(),
    [cast],
  );

  const buildDubCard = useCallback(
    (limit: number) => {
      void dubcardBuild({
        title: snapshot.title,
        subtitle: snapshot.subtitle,
        studio: "PAU◉TA Studio",
        actors: snapshot.dubCardActors,
        limit,
        team: {
          director: snapshot.director,
          assistant: snapshot.assistant,
          translator: snapshot.translator,
          mixer: snapshot.mixer,
        },
      }).then((card) => {
        if (card) {
          setDubCard(card);
          return;
        }
        setDubCard({
          title: snapshot.title,
          subtitle: snapshot.subtitle,
          studio: "PAU◉TA Studio",
          director: snapshot.director,
          assistant: snapshot.assistant,
          translator: snapshot.translator,
          mixer: snapshot.mixer,
          actors: snapshot.dubCardActors.slice(0, limit),
          canExport: snapshot.dubCardActors.length >= 4,
          message:
            snapshot.dubCardActors.length < 4
              ? "La DubCard necesita al menos 4 actores."
              : "",
        });
      });
    },
    [snapshot],
  );

  const resetProject = useCallback((title: string, subtitle: string, script: string) => {
    const normalized = sanitizeScriptText(script);
    setProjectTitle(title);
    setProjectSubtitle(subtitle);
    setScriptTextState(normalized);
    setTeam({ director: "", assistant: "", translator: "", mixer: "" });
    setFpsState("25");
    setDropFrameState(false);
    setSettingsContent("");
    setCast([]);
    setTakeStates({});
    setMarks({});
    setCellColors({});
    setColorLabels({});
    setAgenda([]);
    setActiveTakeKey("1");
    setTcOffsetFramesState(0);
    setTcOffsetSource("none");
    setTcReferenceTc("");
    setTcReferenceSeconds(0);
    setVideoPath("");
    setProjectPath(null);
    setSaveState("saved");
    setHasProject(true);
    resetHistory(normalized);
  }, [resetHistory]);

  const newProject = useCallback(() => {
    resetProject("PROYECTO SIN TÍTULO", "", "");
    notify("Proyecto nuevo creado");
  }, [notify, resetProject]);

  const loadDemo = useCallback(() => {
    setProjectTitle(demoProject.title);
    setProjectSubtitle(demoProject.subtitle);
    setScriptTextState(sanitizeScriptText(demoScript));
    setTeam(demoProject.team);
    setFpsState(demoProject.fps);
    setDropFrameState(demoProject.dropFrame);
    setSettingsContent("");
    setCast(demoCast);
    setTakeStates(demoTakeStates);
    setMarks({});
    setCellColors({});
    setColorLabels({});
    setRevisionPolicy("latest");
    setAgenda(demoAgenda);
    setActiveTakeKey("1");
    setTcOffsetFramesState(0);
    setTcOffsetSource("none");
    setTcReferenceTc("");
    setTcReferenceSeconds(0);
    setVideoPath("");
    setProjectPath(null);
    setSaveState("saved");
    setHasProject(true);
    resetHistory(sanitizeScriptText(demoScript));
    notify("Proyecto de ejemplo cargado · listo para probar sin afectar a tu trabajo");
  }, [notify, resetHistory]);

  const openProject = useCallback(
    (text: string, fileName: string, titleOverride?: string) => {
      const title =
        titleOverride?.trim() || fileName.replace(/\.[^.]+$/, "").trim() || "PROYECTO ABIERTO";
      resetProject(title, "Proyecto abierto", text);
      // Un proyecto recién abierto (o un guion inicial limpio) no tiene
      // cambios pendientes: el indicador arranca en "Guardado".
      setSaveState("saved");
      notify(`Proyecto abierto: ${fileName}`);
    },
    [notify, resetProject],
  );

  const closeProject = useCallback(() => {
    resetProject("SIN PROYECTO", "", "");
    setHasProject(false);
    localStorage.removeItem("pauta.project.v1");
    notify("Proyecto cerrado");
  }, [notify, resetProject]);

  const exportProject = useCallback(
    () =>
      JSON.stringify(
        {
          format: "PAU◉TA-PROJECT",
          version: 1,
          title: projectTitle,
          subtitle: projectSubtitle,
          team,
          fps,
          dropFrame,
          settings: settingsContent,
          script: scriptText,
          cast,
          takeStates,
          marks,
          cellColors,
          colorLabels,
          agenda,
          revisionPolicy,
          tcOffsetFrames,
          tcOffsetSource,
          tcReferenceTc,
          tcReferenceSeconds,
          videoPath,
        },
        null,
        2,
      ),
    [agenda, cast, fps, dropFrame, marks, cellColors, colorLabels, projectSubtitle, projectTitle, revisionPolicy, scriptText, settingsContent, takeStates, team, tcOffsetFrames, tcOffsetSource, tcReferenceTc, tcReferenceSeconds, videoPath],
  );

  const importProject = useCallback(
    (content: string, path: string | null = null) => {
      try {
        const data = JSON.parse(content) as Record<string, unknown>;
        if (typeof data.script !== "string") {
          notify("El archivo .PTA no contiene un guion válido");
          return false;
        }
        setProjectTitle(typeof data.title === "string" && data.title.trim() ? data.title : "PROYECTO IMPORTADO");
        setProjectSubtitle(typeof data.subtitle === "string" ? data.subtitle : "");
        if (data.team && typeof data.team === "object") {
          setTeam(data.team as ProjectTeam);
        }
        if (typeof data.fps === "string") setFpsState(data.fps);
        if (typeof data.dropFrame === "boolean") setDropFrameState(data.dropFrame);
        if (typeof data.settings === "string") setSettingsContent(data.settings);
        setScriptTextState(sanitizeScriptText(data.script));
        setCast(
          Array.isArray(data.cast)
            ? (data.cast as CastMember[]).map((member) => ({
                ...member,
                color: normalizeHexColor(member.color),
              }))
            : [],
        );
        setTakeStates(
          data.takeStates && typeof data.takeStates === "object"
            ? (data.takeStates as Record<string, TakeState>)
            : {},
        );
        setMarks(
          data.marks && typeof data.marks === "object"
            ? (data.marks as Record<string, GraphMark | "NONE">)
            : {},
        );
        setCellColors(loadCellColors(data.cellColors));
        setColorLabels(loadColorLabels(data.colorLabels));
        setAgenda(Array.isArray(data.agenda) ? (data.agenda as Convocation[]) : []);
        setRevisionPolicy(
          data.revisionPolicy === "all" || data.revisionPolicy === "base" ? data.revisionPolicy : "latest",
        );
        const loadedOffset =
          typeof data.tcOffsetFrames === "number" && Number.isFinite(data.tcOffsetFrames)
            ? Math.round(data.tcOffsetFrames)
            : 0;
        const loadedSource: TcOffsetSource =
          data.tcOffsetSource === "embedded" || data.tcOffsetSource === "manual"
            ? data.tcOffsetSource
            : data.tcOffsetFrames
              ? "manual"
              : "none";
        const loadedFps = typeof data.fps === "string" ? data.fps : "25";
        const loadedDrop = typeof data.dropFrame === "boolean" ? data.dropFrame : false;
        const referenceTc =
          typeof data.tcReferenceTc === "string" ? data.tcReferenceTc.trim() : "";
        setTcOffsetFramesState(loadedOffset);
        setTcOffsetSource(loadedSource);
        setTcReferenceTc(
          referenceTc ||
            (loadedSource === "embedded" && loadedOffset > 0
              ? framesToTimecode(loadedOffset, {
                  fps: fpsValue(loadedFps),
                  dropFrame: loadedDrop,
                })
              : ""),
        );
        setTcReferenceSeconds(
          typeof data.tcReferenceSeconds === "number" &&
            Number.isFinite(data.tcReferenceSeconds)
            ? data.tcReferenceSeconds
            : 0,
        );
        setVideoPath(typeof data.videoPath === "string" ? data.videoPath : "");
        setProjectPath(path);
        setSaveState("saved");
        setHasProject(true);
        resetHistory(sanitizeScriptText(data.script));
        notify(path ? `Proyecto cargado: ${path}` : "Proyecto cargado");
        return true;
      } catch (error) {
        console.warn("[PAU◉TA] no se pudo importar el proyecto", error);
        notify("No se pudo leer el archivo .PTA");
        return false;
      }
    },
    [notify],
  );

  const createBackup = useCallback(() => {
    const entry: BackupEntry = {
      id: `backup-${Date.now()}`,
      savedAt: new Date().toISOString(),
      title: projectTitle,
      subtitle: projectSubtitle,
      script: scriptText,
      cast,
      takeStates,
      marks,
      cellColors,
      colorLabels,
      agenda,
      revisionPolicy,
      team,
      fps,
      dropFrame,
      settingsContent,
      tcOffsetFrames,
      tcOffsetSource,
      tcReferenceTc,
      tcReferenceSeconds,
      videoPath,
    };
    setBackups((current) => {
      const next = [entry, ...current].slice(0, 12);
      try {
        localStorage.setItem("pauta.backups.v1", JSON.stringify(next));
      } catch (error) {
        console.warn("[PAU◉TA] no se pudo persistir el backup", error);
      }
      return next;
    });
  }, [
    agenda,
    cast,
    dropFrame,
    fps,
    marks,
    cellColors,
    colorLabels,
    projectSubtitle,
    projectTitle,
    revisionPolicy,
    scriptText,
    settingsContent,
    takeStates,
    team,
    tcOffsetFrames,
    tcOffsetSource,
    tcReferenceTc,
    tcReferenceSeconds,
    videoPath,
  ]);

  useEffect(() => {
    backupRef.current = createBackup;
  }, [createBackup]);

  useEffect(() => {
    const seconds = Math.max(20, Math.min(300, snapshot.settings.backupIntervalSeconds || 60));
    const timer = window.setInterval(() => {
      if (saveState === "dirty") backupRef.current();
    }, seconds * 1000);
    return () => window.clearInterval(timer);
  }, [saveState, snapshot.settings.backupIntervalSeconds]);

  const restoreBackup = useCallback(
    (id: string) => {
      const entry = backups.find((backup) => backup.id === id);
      if (!entry) {
        notify("El backup ya no existe");
        return;
      }
      setProjectTitle(entry.title);
      setProjectSubtitle(entry.subtitle);
      setScriptTextState(sanitizeScriptText(entry.script));
      setCast(entry.cast);
      setTakeStates(entry.takeStates);
      setMarks(entry.marks);
      setCellColors(loadCellColors(entry.cellColors));
      setColorLabels(loadColorLabels(entry.colorLabels));
      setAgenda(entry.agenda);
      setRevisionPolicy(entry.revisionPolicy);
      setTeam(entry.team);
      setFpsState(entry.fps);
      setDropFrameState(entry.dropFrame);
      setSettingsContent(entry.settingsContent || "");
      const loadedOffset = entry.tcOffsetFrames ?? 0;
      const loadedSource = entry.tcOffsetSource ?? "none";
      setTcOffsetFramesState(loadedOffset);
      setTcOffsetSource(loadedSource);
      setTcReferenceTc(
        (entry.tcReferenceTc ?? "").trim() ||
          (loadedSource === "embedded" && loadedOffset > 0
            ? framesToTimecode(loadedOffset, {
                fps: fpsValue(entry.fps),
                dropFrame: entry.dropFrame,
              })
            : ""),
      );
      setTcReferenceSeconds(entry.tcReferenceSeconds ?? 0);
      setVideoPath(entry.videoPath ?? "");
      setHasProject(true);
      setSaveState("dirty");
      resetHistory(sanitizeScriptText(entry.script));
      notify(`Backup restaurado · ${new Date(entry.savedAt).toLocaleString()}`);
    },
    [backups, notify],
  );

  const save = useCallback(() => {
    setSaveState("saving");
    try {
      localStorage.setItem(
        "pauta.project.v1",
        JSON.stringify({
          version: 1,
          savedAt: new Date().toISOString(),
          title: projectTitle,
          subtitle: projectSubtitle,
          script: scriptText,
          cast,
          takeStates,
          marks,
          cellColors,
          colorLabels,
          agenda,
          revisionPolicy,
          tcOffsetFrames,
          tcOffsetSource,
          tcReferenceTc,
          tcReferenceSeconds,
          videoPath,
        }),
      );
    } catch (error) {
      console.warn("[PAU◉TA] no se pudo persistir el proyecto", error);
    }
    createBackup();
    window.setTimeout(() => {
      // No se pisa un `dirty` que haya aparecido mientras se guardaba: el
      // snapshot escrito ya sería antiguo y hay cambios reales pendientes.
      setSaveState((current) => (current === "saving" ? "saved" : current));
      notify("Proyecto guardado · snapshot local creado");
    }, 420);
  }, [agenda, cast, createBackup, fps, dropFrame, marks, cellColors, colorLabels, notify, projectSubtitle, projectTitle, revisionPolicy, scriptText, settingsContent, takeStates, team, tcOffsetFrames, tcOffsetSource, tcReferenceTc, tcReferenceSeconds, videoPath]);

  const buildStoredProject = useCallback((): StoredProject => {
    const now = new Date().toISOString();
    const storedMarks: Record<string, string> = {};
    for (const [key, mark] of Object.entries(marks)) {
      if (mark !== "NONE") storedMarks[key] = mark;
    }
    return {
      id: slugifyId(projectTitle),
      title: projectTitle,
      subtitle: projectSubtitle,
      director: team.director,
      assistant: team.assistant,
      translator: team.translator,
      mixer: team.mixer,
      fps,
      dropFrame,
      revisionPolicy,
      settings: settingsContent,
      script: scriptText,
      cast: cast.map((member) => ({
        character: member.character,
        actor: member.actor,
        color: member.color ?? "",
        pending: member.pending,
        takes:
          snapshot.characters.find((item) => item.character === member.character)?.takes ??
          member.takes ??
          0,
      })),
      takeStates,
      marks: storedMarks,
      cellColors,
      colorLabels,
      agendaJson: JSON.stringify(agenda),
      dubcardJson: dubCard ? JSON.stringify(dubCard) : "",
      tcOffsetFrames,
      tcOffsetSource,
      tcReferenceTc,
      tcReferenceSeconds,
      videoPath,
      createdAt: now,
      updatedAt: now,
    };
  }, [
    agenda,
    cast,
    dropFrame,
    dubCard,
    fps,
    marks,
    cellColors,
    colorLabels,
    projectSubtitle,
    projectTitle,
    revisionPolicy,
    scriptText,
    settingsContent,
    snapshot.characters,
    takeStates,
    team,
    tcOffsetFrames,
    tcOffsetSource,
    tcReferenceTc,
    tcReferenceSeconds,
    videoPath,
  ]);

  const loadStoredProject = useCallback((project: StoredProject) => {
    setProjectTitle(project.title || "PROYECTO");
    setProjectSubtitle(project.subtitle || "");
    setTeam({
      director: project.director || "",
      assistant: project.assistant || "",
      translator: project.translator || "",
      mixer: project.mixer || "",
    });
    setFpsState(project.fps || "25");
    setDropFrameState(Boolean(project.dropFrame));
    setScriptTextState(sanitizeScriptText(project.script || ""));
    setSettingsContent(project.settings || "");
    setCast(
      (project.cast || []).map((member) => ({
        character: member.character,
        actor: member.actor || "",
        color: normalizeHexColor(member.color),
        pending: member.pending || 0,
        takes: member.takes,
      })),
    );
    const states: Record<string, TakeState> = {};
    for (const [key, value] of Object.entries(project.takeStates || {})) {
      if (value === "pending" || value === "recorded" || value === "revision" || value === "missing-tc") {
        states[key] = value;
      }
    }
    setTakeStates(states);
    const loadedMarks: Record<string, GraphMark | "NONE"> = {};
    for (const [key, value] of Object.entries(project.marks || {})) {
      if (value === "X" || value === "ST" || value === "VO" || value === "R" || value === "S" || value === "O") {
        loadedMarks[key] = value;
      }
    }
    setMarks(loadedMarks);
    setCellColors(loadCellColors(project.cellColors));
    setColorLabels(loadColorLabels(project.colorLabels));
    try {
      const parsed = JSON.parse(project.agendaJson || "[]");
      setAgenda(Array.isArray(parsed) ? (parsed as Convocation[]) : []);
    } catch {
      setAgenda([]);
    }
    setRevisionPolicy(
      project.revisionPolicy === "all" || project.revisionPolicy === "base"
        ? project.revisionPolicy
        : "latest",
    );
    const loadedOffset =
      typeof project.tcOffsetFrames === "number" && Number.isFinite(project.tcOffsetFrames)
        ? Math.round(project.tcOffsetFrames)
        : 0;
    const loadedSource = project.tcOffsetSource ?? (project.tcOffsetFrames ? "manual" : "none");
    const loadedFps = project.fps || "25";
    const loadedDrop = Boolean(project.dropFrame);
    setTcOffsetFramesState(loadedOffset);
    setTcOffsetSource(loadedSource);
    setTcReferenceTc(
      (project.tcReferenceTc ?? "").trim() ||
        (loadedSource === "embedded" && loadedOffset > 0
          ? framesToTimecode(loadedOffset, {
              fps: fpsValue(loadedFps),
              dropFrame: loadedDrop,
            })
          : ""),
    );
    setTcReferenceSeconds(project.tcReferenceSeconds ?? 0);
    setVideoPath(project.videoPath ?? "");
    setActiveTakeKey("1");
    setSaveState("saved");
    setHasProject(true);
    resetHistory(sanitizeScriptText(project.script || ""));
  }, [resetHistory]);

  const buildExportRequest = useCallback(
    (format: ExportRequest["format"], extra: Partial<ExportRequest> = {}): ExportRequest => ({
      script: scriptText,
      settings: settingsContent || undefined,
      fps,
      dropFrame,
      title: projectTitle || "PROYECTO",
      subtitle: projectSubtitle,
      date: new Date().toISOString().slice(0, 10),
      team: {
        director: team.director,
        assistant: team.assistant,
        translator: team.translator,
        mixer: team.mixer,
      },
      cast: cast.map((member) => ({
        character: member.character,
        actor: member.actor,
        color: member.color ?? "",
        pending: member.pending,
        takes: member.takes,
      })),
      cellColors,
      colorLabels,
      format,
      actors: snapshot.dubCardActors.map((actor) => ({
        actor: actor.actor,
        takes: actor.takes,
        characters: actor.characters,
      })),
      convocatorias: agenda.map((convocation) => ({
        date: convocation.date,
        shift: convocation.shift,
        room: convocation.room,
        technician: convocation.technician,
        assignments: convocation.assignments.map((assignment) => ({
          actor: assignment.actor,
          characters: assignment.characters,
          takes: assignment.takes,
          startMinute: assignment.startMinute,
          takesPerHour: assignment.takesPerHour,
        })),
      })),
      ...extra,
    }),
    [agenda, cast, cellColors, colorLabels, dropFrame, fps, projectSubtitle, projectTitle, scriptText, settingsContent, snapshot.dubCardActors, team],
  );

  const createRevision = useCallback(
    (duplicate: boolean) => {
      if (!isTauriAvailable()) {
        notify("Las revisiones se crean en la app de escritorio");
        return;
      }
      void scriptRevisionCreate(scriptText, activeTakeKey, duplicate, fps).then((result) => {
        if (!result) {
          notify("No se pudo crear la revisión");
          return;
        }
        setScriptText(result.text);
        setActiveTakeKey(result.key);
        notify(`Revisión ${result.key} creada${duplicate ? " con el texto del take" : " en blanco"}`);
      });
    },
    [activeTakeKey, fps, notify, scriptText, setScriptText],
  );

  const deleteRevision = useCallback(() => {
    if (!isTauriAvailable()) {
      notify("Las revisiones se eliminan en la app de escritorio");
      return;
    }
    void scriptRevisionRemove(scriptText, activeTakeKey, fps).then((result) => {
      if (!result) {
        notify("Solo se pueden eliminar takes de revisión (14A, 14B…)");
        return;
      }
      setScriptText(result.text);
      notify(`Revisión ${activeTakeKey} eliminada`);
    });
  }, [activeTakeKey, fps, notify, scriptText, setScriptText]);

  const refresh = useCallback(() => {
    setStatus("loading");
    setSnapshot(localSnapshot);
    void projectAnalyze(request).then((remote) => {
      if (remote) setSnapshot(remote);
      setStatus("ready");
      notify("Vistas recalculadas desde el motor");
    });
  }, [localSnapshot, request, notify]);

  // Fuente única de verdad: cualquier mutación real del proyecto llama a
  // `setSaveState("dirty")`; guardar/abrir/crear lo devuelve a `saved`.
  const isDirty = saveState === "dirty";

  const value: StudioContextValue = {
    snapshot,
    scriptText,
    setScriptText,
    activeTakeKey,
    activeTake,
    selectTake,
    currentTc,
    nextTakeNumber,
    lastCharacter,
    tcOffsetFrames,
    tcOffsetSource,
    tcReferenceTc,
    tcReferenceSeconds,
    videoPath,
    setTimecodeOffset,
    applyVideoMetadata,
    cast,
    setCast: (value: CastMember[]) => {
      setCast(value);
      setSaveState("dirty");
    },
    setCastMember,
    setCharacterColor,
    takeStates,
    setTakeState,
    marks,
    applyMark,
    cellColors,
    setCellColor,
    colorLabels,
    setColorLabel,
    clearAllChartColors,
    agenda,
    setAgenda: (value: Convocation[]) => {
      setAgenda(value);
      setSaveState("dirty");
    },
    agendaPlan: agendaPlanState,
    addConvocation,
    updateConvocation,
    deleteConvocation,
    assignActor,
    removeAssignment,
    actors,
    totalTakes,
    mediaStatus,
    dubCard,
    buildDubCard,
    saveState,
    isDirty,
    save,
    hasProject,
    newProject,
    loadDemo,
    openProject,
    closeProject,
    projectPath,
    setProjectPath,
    exportProject,
    importProject,
    status,
    message,
    notify,
    revisionPolicy,
    setRevisionPolicy: (policy: "latest" | "all" | "base") => {
      setRevisionPolicy(policy);
      setSaveState("dirty");
    },
    roomRate,
    setRoomRate,
    refresh,
    macros: insertMacros,
    settings: snapshot.settings,
    team,
    setTeam: (value: ProjectTeam) => {
      setTeam(value);
      setSaveState("dirty");
    },
    projectTitle,
    setProjectTitle: (value: string) => {
      setProjectTitle(value);
      setSaveState("dirty");
    },
    projectSubtitle,
    setProjectSubtitle: (value: string) => {
      setProjectSubtitle(value);
      setSaveState("dirty");
    },
    settingsContent,
    setSettingsContent: (value: string) => {
      setSettingsContent(value);
      setSaveState("dirty");
    },
    undoScript,
    redoScript,
    canUndo,
    canRedo,
    fps,
    setFps: (value: string) => {
      const normalized = normalizeFpsInput(value) ?? value;
      recalibrateTimecode(normalized, dropFrame);
      setFpsState(normalized);
      setSaveState("dirty");
    },
    dropFrame,
    setDropFrame: (value: boolean) => {
      recalibrateTimecode(fps, value);
      setDropFrameState(value);
      setSaveState("dirty");
    },
    buildStoredProject,
    loadStoredProject,
    buildExportRequest,
    backups,
    createBackup,
    restoreBackup,
    createRevision,
    deleteRevision,
  };

  return <StudioContext.Provider value={value}>{children}</StudioContext.Provider>;
}

function isTauriAvailable(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function useStudio(): StudioContextValue {
  const value = useContext(StudioContext);
  if (!value) {
    throw new Error("useStudio debe usarse dentro de StudioProvider");
  }
  return value;
}

function slugifyId(title: string): string {
  const cleaned = title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase();
  return cleaned || "proyecto";
}

function loadCellColors(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object") return {};
  const colors: Record<string, string> = {};
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    if (!key.includes("\u0000") || typeof raw !== "string") continue;
    const normalized = normalizeHexColor(raw);
    if (normalized) colors[key] = normalized;
  }
  return colors;
}

function loadColorLabels(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object") return {};
  const labels: Record<string, string> = {};
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    const normalized = normalizeHexColor(key);
    if (!normalized || typeof raw !== "string") continue;
    const label = raw.trim();
    if (label) labels[normalized] = label;
  }
  return labels;
}

function loadBackups(): BackupEntry[] {
  try {
    const raw = localStorage.getItem("pauta.backups.v1");
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as BackupEntry[]) : [];
  } catch {
    return [];
  }
}
