import { addSecondsToTimecode, isValidTimecode, parseTimecode } from "./timecode";

export type TakeMode = "SOLO TC" | "REPLACE TC" | "OFF";
export type ShortTcMode = "seconds" | "minutes";

export interface MacroContext {
  text: string;
  selectionStart: number;
  selectionEnd: number;
  currentTc: string;
  /** TC actual del vídeo, independiente del TC del take activo. */
  captureTc: string;
  fps: string;
  dropFrame: boolean;
  nextTake: number;
  lastCharacter: string;
  mode: TakeMode;
  /** La tecla `.` inserta `(SS)` o `(MM:SS)` según el botón AÑADIR minuto. */
  shortTcMode: ShortTcMode;
  insertMacros: Array<{ id: string; text: string; appendTab: boolean }>;
  /** Take activo seleccionado en el editor (aunque aún no tenga TC). */
  activeTakeKey?: string;
  activeTakeTc?: string;
  /** Índice 0-based de la línea de cabecera del take activo. */
  activeTakeHeaderLine?: number;
  nextTakeKey?: string;
  nextTakeHeaderLine?: number;
}

export type MacroAction =
  | { type: "seek"; tc: string }
  | { type: "clipboard"; text: string }
  | { type: "mode"; mode: TakeMode }
  | { type: "select-take"; key: string };

export interface MacroResult {
  text: string;
  selectionStart: number;
  selectionEnd: number;
  message: string;
  action?: MacroAction;
  mode?: TakeMode;
}

function videoTimecode(context: MacroContext): string {
  return context.captureTc || videoTimecode(context);
}

function replaceRange(text: string, start: number, end: number, value: string): {
  text: string;
  caret: number;
} {
  const next = `${text.slice(0, start)}${value}${text.slice(end)}`;
  return { text: next, caret: start + value.length };
}

/** Inicio absoluto de una línea 0-based. */
function lineStartAt(text: string, line: number): number {
  let position = 0;
  for (let index = 0; index < line; index += 1) {
    const next = text.indexOf("\n", position);
    if (next < 0) return text.length;
    position = next + 1;
  }
  return position;
}

/**
 * Captura el TC actual del vídeo en el take activo cuando todavía no tiene TC.
 * Inserta la línea de TC justo debajo de la cabecera `TAKE #N` y deja el cursor
 * en el siguiente take para encadenar la captura.
 */
function captureTcInActiveTake(context: MacroContext): MacroResult | null {
  if (
    !context.activeTakeKey ||
    (context.activeTakeTc && isValidTimecode(context.activeTakeTc)) ||
    context.activeTakeHeaderLine === undefined
  ) {
    return null;
  }
  const headerStart = lineStartAt(context.text, context.activeTakeHeaderLine);
  const lineEnd = context.text.indexOf("\n", headerStart);
  const insertAt = lineEnd === -1 ? context.text.length : lineEnd + 1;
  const block = lineEnd === -1 ? `\n${context.captureTc}` : `${context.captureTc}\n`;
  const text = `${context.text.slice(0, insertAt)}${block}${context.text.slice(insertAt)}`;
  let caret = insertAt + block.length;
  if (context.nextTakeHeaderLine !== undefined && lineEnd !== -1) {
    caret = lineStartAt(context.text, context.nextTakeHeaderLine) + block.length;
  }
  return {
    text,
    selectionStart: caret,
    selectionEnd: caret,
    message: `TC ${context.captureTc} capturado en TAKE #${context.activeTakeKey}${
      context.nextTakeKey ? ` · siguiente: TAKE #${context.nextTakeKey}` : ""
    }`,
    action: context.nextTakeKey
      ? { type: "select-take", key: context.nextTakeKey }
      : undefined,
  };
}

function insertTakeBlock(context: MacroContext, sequence: boolean): MacroResult {
  const { text, selectionStart, selectionEnd } = context;
  const block = `\nTAKE #${context.nextTake}\n${videoTimecode(context)}\n${
    context.lastCharacter ? `*${context.lastCharacter}*\t` : ""
  }${sequence ? "--[CA-SE]--\n" : ""}`;
  const result = replaceRange(text, selectionStart, selectionEnd, block);
  return {
    text: result.text,
    selectionStart: result.caret,
    selectionEnd: result.caret,
    message: sequence ? "Take insertado con cambio de secuencia" : "Take insertado",
  };
}

function nextCharacterOffset(text: string, from: number): number {
  const match = /\n\*/.exec(text.slice(from));
  return match ? from + match.index + 1 : text.length;
}

function tcNearCursor(text: string, start: number, end: number): string | undefined {
  const lineStart = text.lastIndexOf("\n", start) + 1;
  const lineEnd = text.indexOf("\n", end);
  const line = text.slice(lineStart, lineEnd === -1 ? text.length : lineEnd);
  const match = /\d{2}:\d{2}:\d{2}(?:[:;]\d{2})?/.exec(line);
  return match?.[0];
}

/**
 * Reemplaza el TC seleccionado o el más cercano al cursor, tal como hace el
 * modo REPLACE TC del botón 0 de MR2. Si no hay TC, devuelve `null`.
 */
function replaceNearestTimecode(
  text: string,
  start: number,
  end: number,
  value: string,
): { text: string; caret: number } | null {
  const selected = text.slice(start, end).trim();
  if (/^\d{2}:\d{2}:\d{2}(?:[:;]\d{2})?$/.test(selected)) {
    return replaceRange(text, start, end, value);
  }
  const lineStart = text.lastIndexOf("\n", start) + 1;
  let lineEnd = text.indexOf("\n", start);
  if (lineEnd === -1) lineEnd = text.length;
  const line = text.slice(lineStart, lineEnd);
  const pattern = /\d{2}:\d{2}:\d{2}(?:[:;]\d{2})?/g;
  let match: RegExpExecArray | null;
  let target: { start: number; end: number } | null = null;
  while ((match = pattern.exec(line)) !== null) {
    const tcStart = lineStart + match.index;
    const tcEnd = tcStart + match[0].length;
    if (tcEnd >= start) {
      target = { start: tcStart, end: tcEnd };
      break;
    }
    target = { start: tcStart, end: tcEnd };
  }
  return target ? replaceRange(text, target.start, target.end, value) : null;
}

/** Formatea el TC corto de ajuste: `(SS)` o `(MM:SS)`, sin horas. */
function shortAdjustTimecode(value: string, mode: ShortTcMode, options: { fps: number; dropFrame: boolean }): string {
  const frames = parseTimecode(value, options);
  const totalSeconds = Math.floor(frames / Math.max(1, options.fps));
  const seconds = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60);
  if (mode === "seconds") return `(${String(seconds).padStart(2, "0")})`;
  return `(${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")})`;
}

export function runMacro(id: string, context: MacroContext): MacroResult {
  const options = { fps: Number.parseFloat(context.fps) || 25, dropFrame: context.dropFrame };
  const selected = context.text.slice(context.selectionStart, context.selectionEnd);

  if (id.startsWith("ctrl-")) {
    const macro = context.insertMacros.find((item) => item.id === id);
    if (!macro) {
      return { ...context, message: "Macro no configurada" };
    }
    const value = macro.appendTab ? `${macro.text}\t` : macro.text;
    const result = replaceRange(context.text, context.selectionStart, context.selectionEnd, value);
    return {
      text: result.text,
      selectionStart: result.caret,
      selectionEnd: result.caret,
      message: `Macro insertada: ${macro.text || "texto vacío"}`,
    };
  }

  switch (id) {
    case "F1": {
      const start = context.selectionStart;
      const end = nextCharacterOffset(context.text, Math.max(context.selectionEnd, start));
      const value = `/(${videoTimecode(context)})`;
      const result = replaceRange(context.text, start, end, value);
      return {
        text: result.text,
        selectionStart: result.caret,
        selectionEnd: result.caret,
        message: `Sustituido hasta el siguiente personaje por ${value}`,
      };
    }
    case "F2": {
      const next: TakeMode =
        context.mode === "SOLO TC" ? "REPLACE TC" : context.mode === "REPLACE TC" ? "OFF" : "SOLO TC";
      return {
        text: context.text,
        selectionStart: context.selectionStart,
        selectionEnd: context.selectionEnd,
        message: `Modo ${next}`,
        mode: next,
        action: { type: "mode", mode: next },
      };
    }
    case "F3": {
      const out = addSecondsToTimecode(videoTimecode(context), 2, options);
      const value = `\t${videoTimecode(context)} / ${out} / `;
      const result = replaceRange(context.text, context.selectionStart, context.selectionEnd, value);
      return {
        text: result.text,
        selectionStart: result.caret,
        selectionEnd: result.caret,
        message: `Subtítulo: ${videoTimecode(context)} / ${out}`,
      };
    }
    case "F4":
      return insertTakeBlock(context, true);
    case "F5": {
      const result = replaceRange(context.text, context.selectionStart, context.selectionEnd, "(ON) ");
      return {
        text: result.text,
        selectionStart: result.caret,
        selectionEnd: result.caret,
        message: "Marca (ON) insertada",
      };
    }
    case "F6": {
      const result = replaceRange(context.text, context.selectionStart, context.selectionEnd, "(OFF) ");
      return {
        text: result.text,
        selectionStart: result.caret,
        selectionEnd: result.caret,
        message: "Marca (OFF) insertada",
      };
    }
    case "F7": {
      const value = `*${context.lastCharacter || "PERSONAJE"}*\t`;
      return {
        text: context.text,
        selectionStart: context.selectionStart,
        selectionEnd: context.selectionEnd,
        message: "Personaje copiado al portapapeles",
        action: { type: "clipboard", text: value },
      };
    }
    case "F8":
      return insertTakeBlock(context, false);
    case "F9": {
      const value = selected.trim() ? `*${selected.replace(/\*/g, "").trim()}*` : "**";
      const result = replaceRange(context.text, context.selectionStart, context.selectionEnd, value);
      const caret = result.caret - (value.endsWith("*") ? 1 : 0);
      return {
        text: result.text,
        selectionStart: caret,
        selectionEnd: caret,
        message: "Asteriscos reparados",
      };
    }
    case "F10":
      return insertTakeBlock(context, false);
    case "F11": {
      const tc = tcNearCursor(context.text, context.selectionStart, context.selectionEnd);
      return {
        text: context.text,
        selectionStart: context.selectionStart,
        selectionEnd: context.selectionEnd,
        message: tc ? `Vídeo al TC ${tc}` : `Vídeo al TC ${videoTimecode(context)}`,
        action: { type: "seek", tc: tc ?? videoTimecode(context) },
      };
    }
    case "F12": {
      const value = "\n--[CA-SE]--\n";
      const result = replaceRange(context.text, context.selectionStart, context.selectionEnd, value);
      return {
        text: result.text,
        selectionStart: result.caret,
        selectionEnd: result.caret,
        message: "Cambio de secuencia insertado",
      };
    }
    case "insert-take": {
      const block = `\nTAKE #${context.nextTake}\n${videoTimecode(context)}\n`;
      const result = replaceRange(context.text, context.selectionStart, context.selectionEnd, block);
      return {
        text: result.text,
        selectionStart: result.caret,
        selectionEnd: result.caret,
        message: `Take #${context.nextTake} insertado`,
      };
    }
    case "0":
    case "numpad-0": {
      // Si el take activo aún no tiene TC, «0» captura el TC actual del vídeo
      // justo bajo su cabecera y salta al siguiente take.
      const captured = captureTcInActiveTake(context);
      if (captured) return captured;
      if (context.mode === "SOLO TC") {
        const result = replaceRange(
          context.text,
          context.selectionStart,
          context.selectionEnd,
          videoTimecode(context),
        );
        return {
          text: result.text,
          selectionStart: result.caret,
          selectionEnd: result.caret,
          message: `TC insertado sin cortar take · ${videoTimecode(context)}`,
        };
      }
      if (context.mode === "REPLACE TC") {
        const replaced = replaceNearestTimecode(
          context.text,
          context.selectionStart,
          context.selectionEnd,
          videoTimecode(context),
        );
        if (replaced) {
          return {
            text: replaced.text,
            selectionStart: replaced.caret,
            selectionEnd: replaced.caret,
            message: `TC reemplazado por ${videoTimecode(context)}`,
          };
        }
      }
      const block = `\nTAKE #${context.nextTake}\n${videoTimecode(context)}\n`;
      const result = replaceRange(context.text, context.selectionStart, context.selectionEnd, block);
      return {
        text: result.text,
        selectionStart: result.caret,
        selectionEnd: result.caret,
        message:
          context.mode === "REPLACE TC"
            ? "Sin TC cercano · take insertado"
            : "Take insertado",
      };
    }
    case "rollo": {
      const rolls = context.text
        .split("\n")
        .filter((line) => /^\s*ROLLO\s*#?\s*\d+/i.test(line)).length;
      const block = `\nROLLO #${rolls + 1}\nTAKE #${context.nextTake}\n${videoTimecode(context)}\n${
        context.lastCharacter ? `*${context.lastCharacter}*\t` : ""
      }`;
      const result = replaceRange(context.text, context.selectionStart, context.selectionEnd, block);
      return {
        text: result.text,
        selectionStart: result.caret,
        selectionEnd: result.caret,
        message: `Rollo #${rolls + 1} insertado`,
      };
    }
    case "numpad-decimal": {
      const value = shortAdjustTimecode(videoTimecode(context), context.shortTcMode, options);
      const result = replaceRange(context.text, context.selectionStart, context.selectionEnd, value);
      return {
        text: result.text,
        selectionStart: result.caret,
        selectionEnd: result.caret,
        message: `TC corto ${value} · ${context.shortTcMode === "seconds" ? "solo segundos" : "minutos y segundos"}`,
      };
    }
    default:
      return {
        text: context.text,
        selectionStart: context.selectionStart,
        selectionEnd: context.selectionEnd,
        message: "Acción sin macro asignada",
      };
  }
}

export function gotoFrame(tc: string, fps: string, dropFrame: boolean): number {
  return parseTimecode(tc, { fps: Number.parseFloat(fps) || 25, dropFrame });
}
