import { demoSettings } from "../data/demo";
import { chartColorForIndex, normalizeHexColor } from "../constants/chartColors";
import type {
  ActorTotal,
  AnalyzeRequest,
  CastMember,
  CharacterTake,
  ColorTotal,
  DubCardActor,
  EstadilloData,
  EstadilloRow,
  GraphData,
  GraphMark,
  GraphRow,
  ProjectCounters,
  ProjectSnapshot,
  RollTotal,
  ScriptLine,
  ScriptLineKind,
  TakeState,
  TakeSummary,
  TimeEstimate,
} from "../types";

interface DraftTake {
  key: string;
  base: number;
  tc: string;
  characters: string[];
  roll?: number;
  lines: ScriptLine[];
  state?: TakeState;
}

interface CharacterStats {
  takes: number;
  lines: number;
  words: number;
}

const takeHeader = /^TAKE\s*#?\s*(\d+)\s*$/i;
const timecode = /^\d{2}:\d{2}:\d{2}(?:[:;]\d{2})?$/;
const characterLine = /^\*([^*\t]+)\*(?:\t|\s+)?(.*)$/;
const rollMarker = /^-?\s*ROLLO\s*#?\s*(\d+)\s*-?$/i;

function wordCount(text: string): number {
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}

function lineKind(raw: string): ScriptLineKind {
  if (!raw.trim()) return "blank";
  if (/^-{3,}$/.test(raw.trim())) return "separator";
  if (/^--?\[CA-SE\]--?$/.test(raw.replace(/\s+/g, ""))) return "sequence";
  return "text";
}

export function analyzeLocally(request: AnalyzeRequest): ProjectSnapshot {
  const rawLines = request.script.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  const takes: DraftTake[] = [];
  const allLines: ScriptLine[] = [];
  let current: DraftTake | null = null;
  let expectTc = false;
  let pendingRoll: number | undefined;

  for (let index = 0; index < rawLines.length; index += 1) {
    const raw = rawLines[index] ?? "";
    const trimmed = raw.trim();
    const header = takeHeader.exec(trimmed);
    if (header) {
      const base = Number(header[1] ?? "0");
      current = {
        key: String(base),
        base,
        tc: "",
        characters: [],
        roll: pendingRoll,
        lines: [],
      };
      pendingRoll = undefined;
      takes.push(current);
      expectTc = true;
      const line: ScriptLine = { index, kind: "take", text: `TAKE #${base}`, take: current.key };
      current.lines.push(line);
      allLines.push(line);
      continue;
    }

    if (current && expectTc) {
      expectTc = false;
      if (timecode.test(trimmed)) {
        current.tc = trimmed;
        const line: ScriptLine = { index, kind: "tc", text: trimmed, tc: trimmed, take: current.key };
        current.lines.push(line);
        allLines.push(line);
        const headerLine = current.lines.find((item) => item.kind === "take");
        if (headerLine) headerLine.tc = trimmed;
        continue;
      }
    }

    const roll = rollMarker.exec(trimmed);
    if (roll) {
      pendingRoll = Number(roll[1] ?? "0");
      const line: ScriptLine = { index, kind: "roll", text: trimmed };
      allLines.push(line);
      current?.lines.push(line);
      continue;
    }

    const character = characterLine.exec(raw.trimStart());
    if (character) {
      const name = (character[1] ?? "").trim();
      const text = character[2] ?? "";
      const line: ScriptLine = { index, kind: "character", text, character: name, take: current?.key };
      current?.lines.push(line);
      allLines.push(line);
      if (current && !current.characters.includes(name)) current.characters.push(name);
      continue;
    }

    const kind = lineKind(raw);
    const line: ScriptLine = { index, kind, text: raw, take: current?.key };
    current?.lines.push(line);
    allLines.push(line);
  }

  const charactersInOrder: string[] = [];
  for (const take of takes) {
    for (const character of take.characters) {
      if (!charactersInOrder.includes(character)) charactersInOrder.push(character);
    }
  }

  const castMap = new Map<string, CastMember>();
  for (const member of request.cast) castMap.set(member.character, member);
  for (const character of charactersInOrder) {
    if (!castMap.has(character)) {
      castMap.set(character, {
        character,
        actor: "",
        color: chartColorForIndex(castMap.size),
        pending: 0,
      });
    }
  }

  const stats = new Map<string, CharacterStats>();
  for (const character of charactersInOrder) stats.set(character, { takes: 0, lines: 0, words: 0 });
  for (const take of takes) {
    for (const character of take.characters) {
      const entry = stats.get(character);
      if (entry) entry.takes += 1;
    }
  }
  let dialogue = 0;
  let dialogueWords = 0;
  let actionWords = 0;
  for (const line of allLines) {
    if (line.kind === "character" && line.character) {
      const entry = stats.get(line.character);
      const words = wordCount(line.text);
      if (entry) {
        entry.lines += 1;
        entry.words += words;
      }
      dialogueWords += words;
      if (line.text.trim()) dialogue += 1;
    }
    if (line.kind === "text") actionWords += wordCount(line.text);
  }

  const takeSummaries: TakeSummary[] = takes.map((take) => {
    const state: TakeState =
      request.takeStates[take.key] ?? take.state ?? (take.tc ? "recorded" : "missing-tc");
    return {
      key: take.key,
      base: take.base,
      tc: take.tc,
      characters: take.characters,
      state,
      roll: take.roll,
      lineCount: take.lines.length,
      lines: take.lines,
    };
  });

  const counters: ProjectCounters = {
    takes: takes.length,
    effective: takes.length,
    revisions: 0,
    lines: rawLines.length,
    dialogue,
    characters: charactersInOrder.length,
    missingTc: takes.filter((take) => !take.tc).length,
    words: dialogueWords + actionWords,
  };

  const graph = buildGraph(takeSummaries, charactersInOrder, castMap, request.marks, request.cellColors);
  const estadillo = buildEstadillo(
    takeSummaries,
    charactersInOrder,
    castMap,
    stats,
    demoSettings,
    request.cellColors,
    request.colorLabels,
  );
  const characters: CharacterTake[] = charactersInOrder.map((character) => {
    const entry = stats.get(character) ?? { takes: 0, lines: 0, words: 0 };
    const member = castMap.get(character);
    return {
      character,
      takes: entry.takes,
      actor: member?.actor ?? "",
      color: normalizeHexColor(member?.color),
      pending: member?.pending ?? 0,
      lines: entry.lines,
      words: entry.words,
    };
  });

  const castForDubCard = Array.from(castMap.values());
  const dubCardActors = buildDubCardActors(castForDubCard, stats);

  return {
    title: request.title?.trim() || "PROYECTO SIN TÍTULO",
    subtitle: request.subtitle ?? "",
    director: request.team.director,
    assistant: request.team.assistant,
    translator: request.team.translator,
    mixer: request.team.mixer,
    fps: request.fps ?? "25",
    dropFrame: request.dropFrame ?? false,
    revisionPolicy: request.revisionPolicy,
    counters,
    takes: takeSummaries,
    scriptLines: allLines,
    graph,
    estadillo,
    colorLabels: request.colorLabels ?? {},
    characters,
    dubCardActors,
    settings: demoSettings,
    warnings: [],
    canRoundTrip: true,
  };
}

function markCounts(mark: GraphMark | undefined): boolean {
  return mark === "X" || mark === "O";
}

function buildGraph(
  takes: TakeSummary[],
  characters: string[],
  cast: Map<string, CastMember>,
  marks: AnalyzeRequest["marks"],
  cellColors: AnalyzeRequest["cellColors"],
): GraphData {
  const takeKeys = takes.map((take) => take.key);
  const rows: GraphRow[] = characters.map((character) => {
    const rowMarks: Record<string, GraphMark> = {};
    for (const take of takes) {
      if (take.characters.includes(character)) rowMarks[take.key] = "X";
    }
    return {
      character,
      actor: cast.get(character)?.actor ?? "",
      color: normalizeHexColor(cast.get(character)?.color),
      cellColors: {},
      marks: rowMarks,
      total: Object.values(rowMarks).filter(markCounts).length,
      appearances: Object.keys(rowMarks).length,
    };
  });

  for (const mark of marks) {
    const row = rows.find((item) => item.character === mark.character);
    if (!row || !takeKeys.includes(mark.take)) continue;
    if (mark.mark === "") {
      delete row.marks[mark.take];
    } else {
      row.marks[mark.take] = mark.mark;
    }
    row.total = Object.values(row.marks).filter(markCounts).length;
    row.appearances = Object.keys(row.marks).length;
  }

  for (const cell of cellColors) {
    const row = rows.find((item) => item.character === cell.character);
    if (!row || !takeKeys.includes(cell.take)) continue;
    const normalized = normalizeHexColor(cell.color);
    if (normalized) row.cellColors[cell.take] = normalized;
    else delete row.cellColors[cell.take];
  }

  const takeTotals = takeKeys.map(
    (key) => rows.filter((row) => row.marks[key] !== undefined).length,
  );

  return { takeKeys, rows, takeTotals };
}

function buildEstadillo(
  takes: TakeSummary[],
  characters: string[],
  cast: Map<string, CastMember>,
  stats: Map<string, CharacterStats>,
  settings: typeof demoSettings,
  cellColors: AnalyzeRequest["cellColors"],
  colorLabels: Record<string, string>,
): EstadilloData {
  const rows: EstadilloRow[] = characters
    .map((character) => {
      const member = cast.get(character);
      const entry = stats.get(character) ?? { takes: 0, lines: 0, words: 0 };
      const rolls = Array.from(
        new Set(
          takes
            .filter((take) => take.characters.includes(character) && take.roll !== undefined)
            .map((take) => take.roll as number),
        ),
      ).sort((left, right) => left - right);
      return {
        character,
        actor: member?.actor ?? "",
        color: normalizeHexColor(member?.color),
        takes: entry.takes,
        pending: member?.pending ?? 0,
        lines: entry.lines,
        rolls,
      };
    })
    .sort((left, right) => right.takes - left.takes || left.character.localeCompare(right.character));

  const actorGroups = new Map<
    string,
    { takes: number; lines: number; characters: Set<string> }
  >();
  for (const row of rows) {
    const actorKey = row.actor || "Sin asignar";
    const actorEntry = actorGroups.get(actorKey) ?? {
      takes: 0,
      lines: 0,
      characters: new Set<string>(),
    };
    actorEntry.takes += row.takes;
    actorEntry.lines += row.lines;
    actorEntry.characters.add(row.character);
    actorGroups.set(actorKey, actorEntry);
  }

  const colorGroups = new Map<
    string | null,
    { takes: number; characters: Set<string>; takeKeys: Set<string> }
  >();
  const addColor = (
    color: string | null,
    character: string,
    count: number,
    takeKey?: string,
  ) => {
    const entry = colorGroups.get(color) ?? {
      takes: 0,
      characters: new Set<string>(),
      takeKeys: new Set<string>(),
    };
    entry.takes += count;
    entry.characters.add(character);
    if (takeKey) entry.takeKeys.add(takeKey);
    colorGroups.set(color, entry);
  };
  const overrides = new Map<string, string | null>();
  for (const cell of cellColors) {
    overrides.set(`${cell.character}\u0000${cell.take}`, normalizeHexColor(cell.color));
  }
  const seenInScript = new Set<string>();
  for (const take of takes) {
    for (const character of take.characters) {
      seenInScript.add(character);
      const overrideKey = `${character}\u0000${take.key}`;
      const color = overrides.has(overrideKey)
        ? overrides.get(overrideKey) ?? null
        : normalizeHexColor(cast.get(character)?.color);
      addColor(color, character, 1, take.key);
    }
  }
  for (const row of rows) {
    if (seenInScript.has(row.character) || row.takes === 0) continue;
    addColor(row.color, row.character, row.takes);
  }

  const actors: ActorTotal[] = Array.from(actorGroups.entries())
    .map(([actor, entry]) => ({
      actor,
      takes: entry.takes,
      lines: entry.lines,
      characters: Array.from(entry.characters),
    }))
    .sort((left, right) => right.takes - left.takes || left.actor.localeCompare(right.actor));

  const colors: ColorTotal[] = Array.from(colorGroups.entries())
    .map(([color, entry]) => ({
      color,
      label: color ? colorLabels[color]?.trim() || null : null,
      takes: entry.takes,
      takeKeys: Array.from(entry.takeKeys),
      characters: Array.from(entry.characters),
    }))
    .sort((left, right) => right.takes - left.takes);

  const rollGroups = new Map<number, { takes: number; characters: Set<string> }>();
  for (const take of takes) {
    if (take.roll === undefined) continue;
    const entry = rollGroups.get(take.roll) ?? { takes: 0, characters: new Set<string>() };
    for (const character of take.characters) {
      entry.takes += 1;
      entry.characters.add(character);
    }
    rollGroups.set(take.roll, entry);
  }
  const rolls: RollTotal[] = Array.from(rollGroups.entries())
    .map(([roll, entry]) => ({ roll, takes: entry.takes, characters: Array.from(entry.characters) }))
    .sort((left, right) => left.roll - right.roll);

  const totalTakes = rows.reduce((sum, row) => sum + row.takes, 0);
  const totalPending = rows.reduce((sum, row) => sum + row.pending, 0);
  return {
    rows,
    actors,
    colors,
    rolls,
    totalTakes,
    totalPending,
    normal: estimate(totalTakes, settings.takesPerHour),
    bandaAparte: estimate(totalTakes, settings.takesPerHourBandaAparte),
  };
}

function estimate(takes: number, takesPerHour: number): TimeEstimate | null {
  if (takesPerHour <= 0) return null;
  return {
    takes,
    takesPerHour,
    minutes: Math.ceil((takes * 60) / takesPerHour),
  };
}

export function buildDubCardActors(
  cast: CastMember[],
  stats: Map<string, CharacterStats>,
): DubCardActor[] {
  const grouped = new Map<string, { takes: number; characters: Set<string> }>();
  for (const member of cast) {
    if (!member.actor.trim()) continue;
    const entry = grouped.get(member.actor) ?? { takes: 0, characters: new Set<string>() };
    entry.takes += stats.get(member.character)?.takes ?? 0;
    entry.characters.add(member.character);
    grouped.set(member.actor, entry);
  }
  return Array.from(grouped.entries())
    .map(([actor, entry]) => ({
      actor,
      takes: entry.takes,
      characters: Array.from(entry.characters),
    }))
    .sort((left, right) => right.takes - left.takes || left.actor.localeCompare(right.actor));
}

export function updateSnapshotMark(
  snapshot: ProjectSnapshot,
  character: string,
  take: string,
  mark: GraphMark | null,
): ProjectSnapshot {
  const rows = snapshot.graph.rows.map((row) => {
    if (row.character !== character) return row;
    const marks = { ...row.marks };
    if (mark) marks[take] = mark;
    else delete marks[take];
    return {
      ...row,
      marks,
      total: Object.values(marks).filter(markCounts).length,
      appearances: Object.keys(marks).length,
    };
  });
  const takeTotals = snapshot.graph.takeKeys.map(
    (key) => rows.filter((row) => row.marks[key] !== undefined).length,
  );
  return { ...snapshot, graph: { ...snapshot.graph, rows, takeTotals } };
}

export function markKey(character: string, take: string): string {
  return `${character}\u0000${take}`;
}

export const initialSnapshot = analyzeLocally({
  script: "",
  fps: "25",
  dropFrame: false,
  title: "SIN PROYECTO",
  subtitle: "",
  team: { director: "", assistant: "", translator: "", mixer: "" },
  cast: [],
  marks: [],
  cellColors: [],
  colorLabels: {},
  takeStates: {},
  revisionPolicy: "latest",
});
