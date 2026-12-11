export type ViewId =
  | "editor"
  | "graph"
  | "estadillo"
  | "convocatorias"
  | "dubcard"
  | "settings";

export type Theme = "dark" | "light";

export type LayoutMode = "estudio" | "clasica";

export type SaveState = "saved" | "dirty" | "saving" | "error";

/** Origen del offset de TC del vídeo. */
export type TcOffsetSource = "none" | "embedded" | "manual";

/** Punto de referencia estable para recalcular el offset al cambiar FPS. */
export interface TimecodeReference {
  tc: string;
  seconds: number;
}

/** Metadatos detectados al abrir un vídeo. */
export interface VideoMetadata {
  path: string;
  fps: string | null;
  startTc: string | null;
  startFrames: number | null;
  dropFrame?: boolean;
}

export interface AppInfo {
  name: string;
  version: string;
  specVersion: string;
  tauriVersion: string;
}

export interface ProjectTeam {
  director: string;
  assistant: string;
  translator: string;
  mixer: string;
}

/** Entrada del historial de proyectos recientes de la pantalla inicial. */
export interface RecentProject {
  path: string;
  title: string;
  openedAt: number;
}

export type ScriptLineKind =
  | "take"
  | "tc"
  | "character"
  | "action"
  | "text"
  | "sequence"
  | "blank"
  | "separator"
  | "roll";

export interface ScriptLine {
  index: number;
  kind: ScriptLineKind;
  text: string;
  character?: string;
  take?: string;
  tc?: string;
}

export type TakeState = "pending" | "recorded" | "revision" | "missing-tc";

export interface TakeSummary {
  key: string;
  base: number;
  tc: string;
  characters: string[];
  state: TakeState;
  roll?: number;
  lineCount: number;
  lines: ScriptLine[];
}

export interface ProjectCounters {
  takes: number;
  effective: number;
  revisions: number;
  lines: number;
  dialogue: number;
  characters: number;
  missingTc: number;
  words: number;
}

export type GraphMark = "X" | "ST" | "VO" | "R" | "S" | "O";

export interface GraphRow {
  character: string;
  actor: string;
  color: string | null;
  /** Overrides de color por celda (`take -> #RRGGBB`). */
  cellColors: Record<string, string>;
  marks: Record<string, GraphMark>;
  total: number;
  appearances: number;
}

export interface GraphData {
  takeKeys: string[];
  rows: GraphRow[];
  takeTotals: number[];
}

export interface EstadilloRow {
  character: string;
  actor: string;
  color: string | null;
  takes: number;
  pending: number;
  lines: number;
  rolls: number[];
}

export interface ActorTotal {
  actor: string;
  takes: number;
  lines: number;
  characters: string[];
}

export interface ColorTotal {
  color: string | null;
  /** Nombre opcional de la leyenda de convocatorias. */
  label?: string | null;
  takes: number;
  takeKeys: string[];
  characters: string[];
}

export interface RollTotal {
  roll: number;
  takes: number;
  characters: string[];
}

export interface TimeEstimate {
  takes: number;
  takesPerHour: number;
  minutes: number;
}

export interface EstadilloData {
  rows: EstadilloRow[];
  actors: ActorTotal[];
  colors: ColorTotal[];
  rolls: RollTotal[];
  totalTakes: number;
  totalPending: number;
  normal: TimeEstimate | null;
  bandaAparte: TimeEstimate | null;
}

export interface CharacterTake {
  character: string;
  takes: number;
  actor: string;
  color: string | null;
  pending: number;
  lines: number;
  words: number;
}

export interface DubCardActor {
  actor: string;
  takes: number;
  characters: string[];
}

export interface SettingsSummary {
  canonical: boolean;
  slots: number;
  secondsStep: number;
  minutesStep: number;
  backupIntervalSeconds: number;
  graphLines: number;
  takesPerHour: number;
  takesPerHourBandaAparte: number;
  dubcardActors: number;
  maxCharacterLength: number;
  subtitles: string[];
  officeHeader: string;
}

export interface ScriptWarning {
  line: number;
  kind: string;
  message: string;
}

export interface ProjectSnapshot {
  title: string;
  subtitle: string;
  director: string;
  assistant: string;
  translator: string;
  mixer: string;
  fps: string;
  dropFrame: boolean;
  revisionPolicy: "latest" | "all" | "base";
  counters: ProjectCounters;
  takes: TakeSummary[];
  scriptLines: ScriptLine[];
  graph: GraphData;
  estadillo: EstadilloData;
  /** Leyenda de colores (`#rrggbb -> nombre opcional`). */
  colorLabels: Record<string, string>;
  characters: CharacterTake[];
  dubCardActors: DubCardActor[];
  settings: SettingsSummary;
  warnings: ScriptWarning[];
  canRoundTrip: boolean;
}

export interface CastMember {
  character: string;
  actor: string;
  color: string | null;
  pending: number;
  /** Takes de una base legacy (cnv) cuando el guion aún no los aporta. */
  takes?: number;
}

export interface AnalyzeRequest {
  script: string;
  settings?: string;
  fps?: string;
  dropFrame?: boolean;
  title?: string;
  subtitle?: string;
  team: ProjectTeam;
  cast: CastMember[];
  marks: Array<{ character: string; take: string; mark: GraphMark | "" }>;
  cellColors: Array<{ character: string; take: string; color: string }>;
  /** Leyenda de colores (`#rrggbb -> nombre opcional`). */
  colorLabels: Record<string, string>;
  takeStates: Record<string, TakeState>;
  revisionPolicy: "latest" | "all" | "base";
}

export interface AgendaAssignment {
  actor: string;
  characters: string[];
  takes: number;
  startMinute: number;
  takesPerHour: number;
  endMinute?: number;
  status?: "confirmed" | "draft" | "conflict";
}

export interface Convocation {
  id: string;
  date: string;
  shift: "Mañana" | "Tarde";
  room: string;
  technician: string;
  assignments: AgendaAssignment[];
}

export interface AgendaConflict {
  actor: string;
  first: number;
  second: number;
}

export interface PlannedAssignment extends AgendaAssignment {
  status: "confirmed" | "conflict";
}

export interface AgendaConvocation extends Omit<Convocation, "assignments"> {
  assignments: PlannedAssignment[];
  totalTakes: number;
  endMinute: number | null;
  usagePercent: number;
}

export interface AgendaPlan {
  convocations: AgendaConvocation[];
  conflicts: AgendaConflict[];
  totalTakes: number;
  remainingTakes: number;
}

export interface MediaStatus {
  available: boolean;
  engine: string;
  waveform: boolean;
  vlcRuntime: boolean;
}

export interface MacroDef {
  id: string;
  key: string;
  label: string;
  hint: string;
  group: "edición" | "texto" | "tiempo" | "estructura" | "ajuste";
}

export interface DubCardData {
  title: string;
  subtitle: string;
  studio: string;
  director: string;
  assistant: string;
  translator: string;
  mixer: string;
  actors: DubCardActor[];
  canExport: boolean;
  message: string;
}
