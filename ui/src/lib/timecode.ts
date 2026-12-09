export interface TimecodeOptions {
  fps: number;
  dropFrame: boolean;
}

export function fpsValue(raw: string | number | undefined): number {
  if (typeof raw === "number") return raw;
  if (!raw) return 25;
  const value = Number.parseFloat(raw);
  return Number.isFinite(value) && value > 0 ? value : 25;
}

function nominalFps(fps: number): number {
  return Math.round(fps);
}

export function parseTimecode(value: string | undefined, options: TimecodeOptions): number {
  if (!value) return 0;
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

export function formatTimecode(totalFrames: number, options: TimecodeOptions): string {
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
    .map((item, index) => String(item).padStart(index === 0 ? 2 : 2, "0"))
    .join(":");
}

export function timecodeToSeconds(value: string | undefined, options: TimecodeOptions): number {
  return parseTimecode(value, options) / Math.max(1, options.fps);
}

export function secondsToTimecode(seconds: number, options: TimecodeOptions): string {
  return formatTimecode(seconds * Math.max(1, options.fps), options);
}

export function addSecondsToTimecode(
  value: string | undefined,
  seconds: number,
  options: TimecodeOptions,
): string {
  return formatTimecode(parseTimecode(value, options) + seconds * nominalFps(options.fps), options);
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
