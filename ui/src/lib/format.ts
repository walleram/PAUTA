export function formatNumber(value: number): string {
  return new Intl.NumberFormat("es-ES").format(value);
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function cx(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(" ");
}

export function timecodeParts(value: string): { hours: string; minutes: string; seconds: string; frames: string } {
  const [hours = "00", minutes = "00", seconds = "00", frames = "00"] = value.split(":");
  return { hours, minutes, seconds, frames };
}

export function estimatedEnd(startMinute: number, takes: number, takesPerHour: number): number | undefined {
  if (takesPerHour <= 0) return undefined;
  return startMinute + Math.ceil((takes * 60) / takesPerHour);
}

export function percent(part: number, total: number): number {
  if (!total) return 0;
  return Math.round((part / total) * 100);
}

