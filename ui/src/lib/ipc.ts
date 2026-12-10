import { invoke } from "@tauri-apps/api/core";
import type {
  AgendaPlan,
  CastMember,
  AnalyzeRequest,
  AppInfo,
  DubCardData,
  MediaStatus,
  ProjectSnapshot,
} from "../types";

export const isTauri =
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

/**
 * Envuelve `invoke` para que la UI también pueda abrirse en un navegador
 * (`npm run dev`) sin romper el arranque. En ese caso devuelve `null` y la capa
 * de estado usa el analizador local como fallback.
 */
export async function call<T>(command: string, args?: Record<string, unknown>): Promise<T | null> {
  if (!isTauri) {
    return null;
  }
  try {
    return await invoke<T>(command, args);
  } catch (error) {
    console.warn(`[PAU◉TA] comando IPC fallido: ${command}`, error);
    return null;
  }
}

export async function getAppInfo(): Promise<AppInfo | null> {
  return call<AppInfo>("app_info");
}

export async function getMediaStatus(): Promise<MediaStatus | null> {
  return call<MediaStatus>("media_status");
}

export interface ScriptFileDto {
  path: string;
  name: string;
  title: string;
  text: string;
  kind: string;
}

export async function projectSaveDialog(defaultName: string): Promise<string | null> {
  return call<string>("project_save_dialog", { defaultName });
}

export async function projectOpenDialog(): Promise<string | null> {
  return call<string>("project_open_dialog");
}

export async function scriptOpenDialog(): Promise<ScriptFileDto | null> {
  return call<ScriptFileDto>("script_open_dialog");
}

export async function scriptLoadPath(path: string): Promise<ScriptFileDto | null> {
  return call<ScriptFileDto>("script_load_path", { path });
}

export async function projectWrite(path: string, content: string): Promise<string | null> {
  return call<string>("project_write", { path, content });
}

export async function projectRead(path: string): Promise<string | null> {
  return call<string>("project_read", { path });
}

export interface ParsedScriptSummary {
  takes: number;
  characters: Record<string, number>;
  subtitles: number;
  warnings: Array<{ line: number; kind: string; message: string }>;
  canRoundTrip: boolean;
}

export async function parseScript(text: string, fps = "25"): Promise<ParsedScriptSummary | null> {
  return call<ParsedScriptSummary>("script_parse", { text, fps });
}

export async function projectAnalyze(request: AnalyzeRequest): Promise<ProjectSnapshot | null> {
  return call<ProjectSnapshot>("project_analyze", { request });
}

export interface AgendaRequest {
  projectTotal: number;
  convocations: Array<{
    id: string;
    date: string;
    shift: string;
    room: string;
    technician: string;
    assignments: Array<{
      actor: string;
      characters: string[];
      takes: number;
      startMinute: number;
      takesPerHour: number;
    }>;
  }>;
  defaultTakesPerHour?: number;
}

export async function agendaPlan(request: AgendaRequest): Promise<AgendaPlan | null> {
  return call<AgendaPlan>("agenda_plan", { request });
}

export interface DubCardRequest {
  title: string;
  subtitle?: string;
  studio?: string;
  actors: Array<{ actor: string; takes: number; characters: string[] }>;
  limit?: number;
  team: {
    director: string;
    assistant: string;
    translator: string;
    mixer: string;
  };
}

export async function dubcardBuild(request: DubCardRequest): Promise<DubCardData | null> {
  return call<DubCardData>("dubcard_build", { request });
}

export interface TimecodeDto {
  formatted: string;
  formattedSeconds: string;
  totalFrames: number;
  fps: string;
  dropFrame: boolean;
}

export async function timecodeParse(
  value: string,
  fps: string,
  dropFrame: boolean,
): Promise<TimecodeDto | null> {
  return call<TimecodeDto>("timecode_parse", { value, fps, dropFrame });
}

export async function timecodeFormat(
  totalFrames: number,
  fps: string,
  dropFrame: boolean,
): Promise<string | null> {
  return call<string>("timecode_format", { totalFrames, fps, dropFrame });
}

export interface BreakdownRequest {
  text: string;
  targetLines: number;
  maxLinesPerCharacter?: number | null;
  respectCharacters: string;
  tolerant: boolean;
  longLineThreshold: number;
  shortLineThreshold: number;
  mode?: "adaptive" | "smart" | "character" | "repautar";
  startLine?: number;
}

export interface BreakdownResultDto {
  text: string;
  stats: {
    linesAdded: number;
    linesRemoved: number;
    totalLines: number;
    takes: number;
    characters: number;
  };
}

export async function breakdownPreview(request: BreakdownRequest): Promise<BreakdownResultDto | null> {
  return call<BreakdownResultDto>("breakdown_preview", { request });
}

export async function textTool(text: string, action: "repair" | "remove-empty" | "strip-takes") {
  return call<{ text: string; removedLines: number }>("text_tool", { request: { text, action } });
}

export interface ImportRequest {
  fps?: string;
  dropFrame?: boolean;
  character?: string;
  offsetFrames?: number;
  language?: "original" | "translation" | "both";
  separator?: string;
  knownCharacters?: string[];
}

export interface ImportDto {
  path: string;
  kind: string;
  original: string;
  text: string;
  imported: number;
  skipped: number;
  duplicates: number;
  warnings: string[];
  characters: Array<[string, number]>;
}

export async function importSrtDialog(request: ImportRequest): Promise<ImportDto | null> {
  return call<ImportDto>("import_srt_dialog", { request });
}

export async function importDocxDialog(request: ImportRequest): Promise<ImportDto | null> {
  return call<ImportDto>("import_docx_dialog", { request });
}

export type CastInput = Pick<CastMember, "character" | "actor" | "color" | "pending">;

export interface ExportRequest {
  script: string;
  settings?: string;
  fps?: string;
  dropFrame?: boolean;
  title: string;
  subtitle?: string;
  date?: string;
  team: { director: string; assistant: string; translator: string; mixer: string };
  cast: CastInput[];
  cellColors?: Record<string, string>;
  colorLabels?: Record<string, string>;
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
    | "estadillo-txt";
  kind?: string;
  includeTranslation?: boolean;
  pdfCharacter?: string;
  pdfTakeRange?: [number, number];
  pageSize?: "a4" | "letter" | "a3" | "half-letter";
  lineWidth?: number;
  csvSeparator?: string;
  csvCp1252?: boolean;
  actors?: Array<{ actor: string; takes: number; characters: string[] }>;
  convocatorias?: Array<{
    date: string;
    shift: string;
    room: string;
    technician: string;
    assignments: Array<{
      actor: string;
      characters: string[];
      takes: number;
      startMinute: number;
      takesPerHour: number;
    }>;
  }>;
}

export interface ExportDto {
  path: string;
  bytes: number;
  format: string;
}

export async function exportSave(request: ExportRequest): Promise<ExportDto | null> {
  return call<ExportDto>("export_save", { request });
}

export interface StoredCastMember {
  character: string;
  actor: string;
  color: string | null;
  pending: number;
  takes: number;
}

export interface StoredProject {
  id: string;
  title: string;
  subtitle: string;
  director: string;
  assistant: string;
  translator: string;
  mixer: string;
  fps: string;
  dropFrame: boolean;
  revisionPolicy: "latest" | "all" | "base";
  settings: string;
  script: string;
  cast: StoredCastMember[];
  takeStates: Record<string, string>;
  marks: Record<string, string>;
  cellColors?: Record<string, string>;
  colorLabels?: Record<string, string>;
  agendaJson: string;
  dubcardJson: string;
  tcOffsetFrames?: number;
  tcOffsetSource?: "none" | "embedded" | "manual";
  tcReferenceTc?: string;
  tcReferenceSeconds?: number;
  videoPath?: string;
  createdAt: string;
  updatedAt: string;
}

export async function mr2xSaveDialog(defaultName: string): Promise<string | null> {
  return call<string>("mr2x_save_dialog", { defaultName });
}

export async function mr2xOpenDialog(): Promise<string | null> {
  return call<string>("mr2x_open_dialog");
}

export async function mr2xSave(path: string, project: StoredProject): Promise<{ path: string; bytes: number } | null> {
  return call<{ path: string; bytes: number }>("mr2x_save", { path, project });
}

export async function mr2xLoad(path: string): Promise<StoredProject | null> {
  return call<StoredProject>("mr2x_load", { path });
}

export async function mr2xIsProject(path: string): Promise<boolean | null> {
  return call<boolean>("mr2x_is_project", { path });
}

export interface LegacyFileDto {
  path: string;
  kind: string;
  content: string;
  canonical: boolean;
  slots: number;
}

export async function legacyOpenDialog(kind: string): Promise<LegacyFileDto | null> {
  return call<LegacyFileDto>("legacy_open_dialog", { kind });
}

export async function legacySaveDialog(kind: string, content: string): Promise<string | null> {
  return call<string>("legacy_save_dialog", { kind, content });
}

export async function legacyOpenPath(kind: string, path: string): Promise<LegacyFileDto | null> {
  return call<LegacyFileDto>("legacy_open_path", { kind, path });
}

export async function legacySavePath(kind: string, path: string, content: string): Promise<string | null> {
  return call<string>("legacy_save_path", { kind, path, content });
}

export async function scriptRevisionCreate(
  text: string,
  key: string,
  duplicate: boolean,
  fps = "25",
): Promise<{ text: string; key: string; takes: string[] } | null> {
  return call("script_revision_create", { text, key, duplicate, fps });
}

export async function scriptRevisionRemove(
  text: string,
  key: string,
  fps = "25",
): Promise<{ text: string; key: string; takes: string[] } | null> {
  return call("script_revision_remove", { text, key, fps });
}

export async function scriptRevisionPairs(
  text: string,
  fps = "25",
): Promise<Array<{ base: string; revisions: string[] }> | null> {
  return call("script_revision_pairs", { text, fps });
}

export interface MediaStateDto {
  open: boolean;
  path: string;
  playing: boolean;
  timeMs: number;
  lengthMs: number;
  position: number;
  rate: number;
  volume: number;
  muted: boolean;
  width: number;
  height: number;
  hasVideo: boolean;
  fps: number;
  frames: number;
  leftMute: boolean;
  rightMute: boolean;
  leftSolo: boolean;
  rightSolo: boolean;
  channel: number;
}

export async function mediaPickFile(): Promise<string | null> {
  return call<string>("media_pick_file");
}

export interface StartTimecodeDto {
  timecode: string | null;
  frames: number | null;
  dropFrame: boolean;
  frameRate: number | null;
  source: "ffprobe" | "mp4-tmcd" | "none";
}

export interface MediaMetadataDto {
  /** FPS real detectado (23.976, 24, 25, 29.97, 30, 50, 59.94, 60…). */
  fps: number | null;
  fpsSource: "ffprobe" | "mp4-stts" | "none";
  startTimecode: StartTimecodeDto;
}

/** Lee FPS y Start TC embebidos en el contenedor (ffprobe / átomos MP4). */
export async function mediaProbeMetadata(path: string): Promise<MediaMetadataDto | null> {
  return call<MediaMetadataDto>("media_probe_metadata", { path });
}

export async function mediaOpen(path: string): Promise<MediaStateDto | null> {
  return call<MediaStateDto>("media_open", { path });
}

export async function mediaClose(): Promise<null> {
  return call<null>("media_close");
}

export async function mediaState(): Promise<MediaStateDto | null> {
  return call<MediaStateDto>("media_state");
}

export async function mediaPlayPause(): Promise<MediaStateDto | null> {
  return call<MediaStateDto>("media_play_pause");
}

export async function mediaSeekTime(timeMs: number): Promise<MediaStateDto | null> {
  return call<MediaStateDto>("media_seek_time", { ms: timeMs });
}

export async function mediaSeekPosition(position: number): Promise<MediaStateDto | null> {
  return call<MediaStateDto>("media_seek_position", { position });
}

export async function mediaSetRate(rate: number): Promise<MediaStateDto | null> {
  return call<MediaStateDto>("media_set_rate", { rate });
}

export async function mediaSetVolume(volume: number): Promise<MediaStateDto | null> {
  return call<MediaStateDto>("media_set_volume", { volume });
}

export async function mediaSetMute(muted: boolean): Promise<MediaStateDto | null> {
  return call<MediaStateDto>("media_set_mute", { muted });
}

export async function mediaFrame(): Promise<ArrayBuffer | null> {
  if (!isTauri) return null;
  try {
    return await invoke<ArrayBuffer>("media_frame");
  } catch (error) {
    console.warn("[PAU◉TA] frame VLC fallido", error);
    return null;
  }
}

export interface SeriesRememberDto {
  series: string;
  characters: number;
  episodes: number;
}

export async function seriesCastLoad(series: string): Promise<Record<string, string> | null> {
  return call<Record<string, string>>("series_cast_load", { series });
}

export async function seriesCastRemember(
  series: string,
  episode: string,
  cast: Array<{ character: string; actor: string }>,
): Promise<SeriesRememberDto | null> {
  return call<SeriesRememberDto>("series_cast_remember", { series, episode, cast });
}

export async function seriesCastList(): Promise<string[] | null> {
  return call<string[]>("series_cast_list");
}

export interface LegacyProjectRequest {
  title: string;
  script: string;
  settings?: string;
  macros?: string;
  bank1?: string;
  bank2?: string;
  actors?: string;
  date?: string;
}

export async function legacyProjectSave(
  request: LegacyProjectRequest,
): Promise<{ directory: string; projectFile: string; textFile: string } | null> {
  return call("legacy_project_save", { request });
}

export interface AudioTrackDto {
  id: number;
  name: string;
  selected: boolean;
}

export async function mediaAudioTracks(): Promise<AudioTrackDto[] | null> {
  return call<AudioTrackDto[]>("media_audio_tracks");
}

export async function mediaSetAudioTrack(track: number): Promise<MediaStateDto | null> {
  return call<MediaStateDto>("media_set_audio_track", { track });
}

export async function mediaChannel(): Promise<number | null> {
  return call<number>("media_channel");
}

export async function mediaSetChannel(channel: number): Promise<number | null> {
  return call<number>("media_set_channel", { channel });
}

export async function takePendingOpen(): Promise<string | null> {
  return call<string>("take_pending_open");
}

export async function mediaPeaks(
  path: string,
  bars = 220,
): Promise<{ path: string; peaks: number[]; cached: boolean } | null> {
  return call("media_peaks", { path, bars });
}

export async function mediaSetChannelFlags(
  leftMute: boolean,
  rightMute: boolean,
  leftSolo: boolean,
  rightSolo: boolean,
): Promise<MediaStateDto | null> {
  return call<MediaStateDto>("media_set_channel_flags", {
    leftMute,
    rightMute,
    leftSolo,
    rightSolo,
  });
}

export interface CnvCastDto {
  character: string;
  actor: string;
  color: string | null;
  takes: number;
  pending: number;
}

export interface CnvAssignmentDto {
  actor: string;
  characters: string[];
  takes: number;
  startMinute: number;
  takesPerHour: number;
}

export interface CnvConvocationDto {
  date: string;
  shift: string;
  room: string;
  technician: string;
  assignments: CnvAssignmentDto[];
}

export interface CnvImportDto {
  path: string;
  title: string;
  subtitle: string;
  director: string;
  assistant: string;
  translator: string;
  mixer: string;
  cast: CnvCastDto[];
  agenda: CnvConvocationDto[];
  warnings: string[];
  engine: string;
}

export async function cnvImportDialog(): Promise<CnvImportDto | null> {
  return call<CnvImportDto>("cnv_import_dialog");
}
