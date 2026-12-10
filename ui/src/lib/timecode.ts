export interface TimecodeOptions {
  fps: number;
  dropFrame: boolean;
}

/** Estándares de doblaje admitidos por el selector de FPS. */
export const STANDARD_FPS = [
  "23.976",
  "24",
  "25",
  "29.97",
  "30",
  "50",
  "59.94",
  "60",
] as const;

export function fpsValue(raw: string | number | undefined): number {
  if (typeof raw === "number") return raw;
  if (!raw) return 25;
  const value = Number.parseFloat(raw);
  return Number.isFinite(value) && value > 0 ? value : 25;
}

/** Etiqueta canónica: 24000/1001 → 23.976, 30000/1001 → 29.97… */
export function formatFpsLabel(raw: string | number | undefined): string {
  const value = fpsValue(raw);
  if (Math.abs(value - 24000 / 1001) < 0.001) return "23.976";
  if (Math.abs(value - 30000 / 1001) < 0.001) return "29.97";
  if (Math.abs(value - 60000 / 1001) < 0.001) return "59.94";
  return Number.isInteger(value) ? String(value) : String(Math.round(value * 1000) / 1000);
}

/** Normaliza la entrada manual del selector de FPS. */
export function normalizeFpsInput(raw: string): string | null {
  const input = raw.trim().replace(",", ".");
  if (!input) return null;
  const value = Number.parseFloat(input);
  if (!Number.isFinite(value) || value < 1 || value > 240) return null;
  const candidates = [
    24000 / 1001,
    24,
    25,
    30000 / 1001,
    30,
    50,
    60000 / 1001,
    60,
  ];
  const standard = candidates.find((candidate) => Math.abs(candidate - value) < 0.01);
  return formatFpsLabel(standard ?? value);
}

function nominalFps(fps: number): number {
  return Math.round(fps);
}

/**
 * Fotogramas reales por segundo.
 *
 * Las bases NTSC se usan como fracción exacta (`24000/1001`, `30000/1001`,
 * `60000/1001`) para que `segundos ↔ frames` no acumule deriva.
 */
export function realFps(fps: number): number {
  if (!Number.isFinite(fps) || fps <= 0) return 25;
  if (Math.abs(fps - 24000 / 1001) < 0.01) return 24000 / 1001;
  if (Math.abs(fps - 30000 / 1001) < 0.01) return 30000 / 1001;
  if (Math.abs(fps - 60000 / 1001) < 0.01) return 60000 / 1001;
  return fps;
}

/** Comprueba si el texto tiene forma de timecode completo (`HH:MM:SS[:FF]`). */
export function isValidTimecode(value: string | undefined): boolean {
  return /^\d{2}:\d{2}:\d{2}(?:[:;]\d{2})?$/.test(value?.trim() ?? "");
}

/**
 * Normaliza la entrada rápida de calibración de TC.
 *
 * Acepta `01043715`, `01:04:37:15`, `01:04:37;15`, `01:04:37.15` y `010437`
 * (HH:MM:SS sin frames). Devuelve el TC canónico o `null` si no es válido.
 */
export function normalizeTimecodeInput(
  value: string,
  options: TimecodeOptions,
): string | null {
  const raw = value.trim();
  if (!raw) return null;
  const dropFrame = raw.includes(";");
  const hasSeparator = /[:;.]/.test(raw);
  let parts: string[];
  if (hasSeparator) {
    parts = raw.split(/[:;.]/).filter(Boolean);
  } else {
    const digits = raw.replace(/\D/g, "");
    if (digits.length === 8) parts = digits.match(/.{2}/g) ?? [];
    else if (digits.length === 6) parts = [...(digits.match(/.{2}/g) ?? []), "00"];
    else if (digits.length === 4) parts = ["00", "00", ...(digits.match(/.{2}/g) ?? [])];
    else return null;
  }
  if (parts.length === 3) parts = [...parts, "00"];
  if (parts.length !== 4) return null;
  const [hours, minutes, seconds, frames] = parts.map((part) => Number(part));
  if (
    ![hours, minutes, seconds, frames].every(Number.isFinite) ||
    (minutes ?? 0) > 59 ||
    (seconds ?? 0) > 59 ||
    (frames ?? 0) >= Math.max(1, Math.round(options.fps)) ||
    (hours ?? 0) > 99
  ) {
    return null;
  }
  const separator = dropFrame ? ";" : ":";
  return [hours, minutes, seconds]
    .map((part) => String(part ?? 0).padStart(2, "0"))
    .concat(String(frames ?? 0).padStart(2, "0"))
    .join(":")
    .replace(/:(\d{2})$/, `${separator}$1`);
}

/**
 * Conversión única TC → frames. La usan el editor y el reproductor VLC.
 * El TC se interpreta con el framerate nominal (24/25/30) y, si procede, se
 * descuentan los frames de drop-frame.
 */
export function timecodeToFrames(value: string | undefined, options: TimecodeOptions): number {  if (!value) return 0;
  const parts = value.replace(";", ":").split(":");
  if (parts.length < 3) return 0;
  const hours = Number(parts[0] ?? 0);
  const minutes = Number(parts[1] ?? 0);
  const seconds = Number(parts[2] ?? 0);
  const frames = parts.length > 3 ? Number(parts[3] ?? 0) : 0;
  if (![hours, minutes, seconds, frames].every(Number.isFinite)) return 0;
  const nominal = nominalFps(options.fps);
  let total = ((hours * 60 + minutes) * 60 + seconds) * nominal + frames;
  if (options.dropFrame && options.fps > 29) {
    const dropFrames = Math.round(options.fps * 0.066666);
    const totalMinutes = hours * 60 + minutes;
    total -= dropFrames * (totalMinutes - Math.floor(totalMinutes / 10));
  }
  return Math.max(0, total);
}

/**
 * Conversión única frames → TC. Inversa exacta de `timecodeToFrames` con el
 * mismo framerate y modo drop-frame.
 */
export function framesToTimecode(totalFrames: number, options: TimecodeOptions): string {
  const nominal = nominalFps(options.fps);
  let frames = Math.max(0, Math.round(totalFrames));
  if (options.dropFrame && options.fps > 29) {
    const dropFrames = Math.round(options.fps * 0.066666);
    const framesPerMinute = nominal * 60 - dropFrames;
    const framesPer10Minutes = nominal * 600 - dropFrames * 9;
    const tenMinuteChunks = Math.floor(frames / framesPer10Minutes);
    const remainder = frames % framesPer10Minutes;
    frames += dropFrames * 9 * tenMinuteChunks;
    if (remainder >= dropFrames) {
      frames += dropFrames * Math.floor((remainder - dropFrames) / framesPerMinute);
    }
  }
  const frame = frames % nominal;
  const totalSeconds = Math.floor(frames / nominal);
  const seconds = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60) % 60;
  const hours = Math.floor(totalSeconds / 3600) % 24;
  return [hours, minutes, seconds, frame]
    .map((item) => String(item).padStart(2, "0"))
    .join(":");
}

/** Alias histórico del editor. */
export function parseTimecode(value: string | undefined, options: TimecodeOptions): number {
  return timecodeToFrames(value, options);
}

/** Alias histórico del editor. */
export function formatTimecode(totalFrames: number, options: TimecodeOptions): string {
  return framesToTimecode(totalFrames, options);
}

/** Convierte frames a segundos reales de reproducción. */
export function framesToSeconds(frames: number, options: TimecodeOptions): number {
  return frames / realFps(options.fps);
}

/** Convierte segundos reales de reproducción a frames. */
export function secondsToFrames(seconds: number, options: TimecodeOptions): number {
  return Math.max(0, Math.round(seconds * realFps(options.fps)));
}

export function timecodeToSeconds(value: string | undefined, options: TimecodeOptions): number {
  return framesToSeconds(timecodeToFrames(value, options), options);
}

export function secondsToTimecode(seconds: number, options: TimecodeOptions): string {
  return framesToTimecode(secondsToFrames(seconds, options), options);
}

export function addSecondsToTimecode(
  value: string | undefined,
  seconds: number,
  options: TimecodeOptions,
): string {
  return framesToTimecode(
    timecodeToFrames(value, options) + secondsToFrames(seconds, options),
    options,
  );
}

export function shortTimecode(value: string | undefined, options: TimecodeOptions): string {
  const frames = parseTimecode(value, options);
  const seconds = Math.floor(frames / nominalFps(options.fps));
  return `(${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")})`;
}

export function formatMinutes(minutes: number | undefined): string {
  if (minutes === undefined || !Number.isFinite(minutes)) return "—";
  const hours = Math.floor(minutes / 60);
  const rest = Math.round(minutes % 60);
  return hours > 0 ? `${hours} h ${String(rest).padStart(2, "0")} min` : `${rest} min`;
}

export function formatClock(minutes: number | undefined): string {
  if (minutes === undefined || !Number.isFinite(minutes)) return "—";
  const hours = Math.floor(minutes / 60) % 24;
  const rest = Math.round(minutes % 60);
  return `${String(hours).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
}

export function clockToMinutes(value: string): number {
  const [hours, minutes] = value.split(":").map((part) => Number(part));
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return 0;
  return (hours ?? 0) * 60 + (minutes ?? 0);
}

export function minutesToClock(minutes: number): string {
  const hours = Math.floor(minutes / 60) % 24;
  const rest = Math.round(minutes % 60);
  return `${String(hours).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
}
