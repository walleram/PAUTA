import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { Icon } from "../../components/Icons";
import { MacroBar } from "../../components/MacroBar";
import { VideoPanel } from "../../components/VideoPanel";
import { useStudio } from "../../state/StudioContext";
import { usePlayer } from "../../state/PlayerContext";
import { clamp, cx, formatNumber } from "../../lib/format";
import { getContrastTextColor } from "../../constants/chartColors";
import { runMacro, type MacroContext, type TakeMode } from "../../lib/macros";
import { formatTimecode, fpsValue, isValidTimecode, parseTimecode, timecodeToFrames } from "../../lib/timecode";
import { breakdownPreview, isTauri } from "../../lib/ipc";
import type { LayoutMode, TakeState, ViewId } from "../../types";

type EditorMode = "pautado" | "ajuste" | "lectura";

const modes: Array<{ id: EditorMode; label: string; icon: "editor" | "film" | "list" }> = [
  { id: "pautado", label: "Pautado", icon: "editor" },
  { id: "ajuste", label: "Ajuste", icon: "film" },
  { id: "lectura", label: "Lectura", icon: "list" },
];

const stateTone: Record<TakeState, string> = {
  recorded: "bg-success",
  pending: "bg-info",
  revision: "bg-revision",
  "missing-tc": "bg-warning",
};

function escapePattern(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Resalta acotaciones `(OFF)`, `(GS)`… dentro del papel de estudio. */
function renderPaperText(text: string): ReactNode {
  return text.split(/(\([^)]*\))/g).map((part, index) =>
    part.startsWith("(") && part.endsWith(")") ? (
      <span key={index} className="mr2-paper-direction">
        {part}
      </span>
    ) : (
      <span key={index}>{part}</span>
    ),
  );
}

const stateLabel: Record<TakeState, string> = {
  recorded: "grabado",
  pending: "pendiente",
  revision: "revisión",
  "missing-tc": "sin TC",
};

function initialClassicSplit(): number {
  // La Vista Clásica comparte el espacio con la barra lateral: 48 % vídeo +
  // 52 % guion mantiene ambos paneles utilizables en pantallas medianas.
  const raw = Number(localStorage.getItem("pauta.classicSplit.v2"));
  return Number.isFinite(raw) && raw >= 32 && raw <= 62 ? raw : 48;
}

function initialStudioVideoWidth(): number {
  const raw = Number(localStorage.getItem("pauta.studioVideoWidth"));
  if (Number.isFinite(raw) && raw >= 300 && raw <= 860) return raw;
  return typeof window !== "undefined" && window.innerWidth < 1280 ? 340 : 410;
}

function initialWaveformVisible(): boolean {
  return localStorage.getItem("pauta.showWaveform") !== "false";
}

interface EditorViewProps {
  layout: LayoutMode;
  onToggleLayout: () => void;
  onNavigate?: (view: ViewId) => void;
  /** Abre el diálogo de carga de guion (MR2/RTF/TXT/SRT). */
  onLoadScript?: () => void;
}

export function EditorView({ layout, onToggleLayout, onNavigate, onLoadScript }: EditorViewProps) {
  const {
    snapshot,
    scriptText,
    setScriptText,
    activeTake,
    activeTakeKey,
    selectTake,
    currentTc,
    nextTakeNumber,
    lastCharacter,
    macros,
    takeStates,
    setTakeState,
    notify,
    refresh,
    status,
    saveState,
    settings,
    createRevision,
    deleteRevision,
  } = useStudio();
  const { followCursor, autoScroll, setAutoScroll, currentFrame, currentTimecode, playing, seekToTc } =
    usePlayer();
  const [mode, setMode] = useState<EditorMode>("pautado");
  const [takeMode, setTakeMode] = useState<TakeMode>("SOLO TC");
  const [shortTcMinutes, setShortTcMinutes] = useState(
    () => localStorage.getItem("pauta.shortTcMinutes") !== "false",
  );
  const [filter, setFilter] = useState<"all" | "missing" | "pending" | "revisions">("all");
  const [query, setQuery] = useState("");
  const [cursorLine, setCursorLine] = useState(0);
  const [scrollTop, setScrollTop] = useState(0);
  const [scrollLeft, setScrollLeft] = useState(0);
  const [classicSplit, setClassicSplit] = useState(initialClassicSplit);
  const [studioVideoWidth, setStudioVideoWidth] = useState(initialStudioVideoWidth);
  const [waveformVisible, setWaveformVisible] = useState(initialWaveformVisible);
  const waveformWidthRef = useRef<number | null>(null);
  const studioVideoWidthRef = useRef(studioVideoWidth);
  const [findOpen, setFindOpen] = useState(false);
  const [findNeedle, setFindNeedle] = useState("");
  const [replaceNeedle, setReplaceNeedle] = useState("");
  const [matchCase, setMatchCase] = useState(false);
  const [scrollNonce, setScrollNonce] = useState(0);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const scriptPreRef = useRef<HTMLPreElement>(null);
  const findInputRef = useRef<HTMLInputElement>(null);
  const lineNumbersRef = useRef<HTMLDivElement>(null);
  const splitRef = useRef<HTMLDivElement>(null);
  const lastEditRef = useRef(0);
  const editResumeTimerRef = useRef<number | undefined>(undefined);
  const lastAutoScrollKeyRef = useRef("");
  const activeTakeKeyRef = useRef(activeTakeKey);
  const suppressFollowUntilRef = useRef(0);
  const classic = layout === "clasica";

  const visibleTakes = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return snapshot.takes.filter((take) => {
      if (filter === "missing" && take.state !== "missing-tc") return false;
      if (filter === "pending" && take.state !== "pending") return false;
      if (filter === "revisions" && take.state !== "revision") return false;
      if (!needle) return true;
      return (
        take.key.toLowerCase().includes(needle) ||
        take.tc.toLowerCase().includes(needle) ||
        take.characters.some((character) => character.toLowerCase().includes(needle))
      );
    });
  }, [snapshot.takes, filter, query]);

  const characterColors = useMemo(
    () => new Map(snapshot.characters.map((item) => [item.character, item.color])),
    [snapshot.characters],
  );

  const lineCount = scriptText.split("\n").length;

  const activeLineSet = useMemo(
    () => new Set(activeTake?.lines.map((line) => line.index) ?? []),
    [activeTake],
  );

  const lineTakeKey = useMemo(() => {
    const map = new Map<number, string>();
    for (const take of snapshot.takes) {
      for (const line of take.lines) map.set(line.index, take.key);
    }
    return map;
  }, [snapshot.takes]);

  const highlightedScript = useMemo(() => {
    const blocks: ReactNode[] = [];
    let blockTake: string | undefined;
    let blockStart = 0;
    let blockLines: ReactNode[] = [];
    const flush = () => {
      if (blockLines.length === 0) return;
      blocks.push(
        <div key={`${blockTake ?? "previo"}-${blockStart}`} data-take-id={blockTake}>
          {blockLines}
        </div>,
      );
      blockLines = [];
    };

    scriptText.split("\n").forEach((line, index) => {
      const takeId = lineTakeKey.get(index);
      if (takeId !== blockTake) {
        flush();
        blockTake = takeId;
        blockStart = index;
      }
      const key = `${index}-${line.slice(0, 12)}`;
      const paper = classic;
      const active = activeLineSet.has(index);
      const lineClass = cx(
        "block",
        active && (paper ? "mr2-paper-active" : "bg-brass/10"),
        active && !paper && "shadow-[inset_2px_0_0_var(--pt-accent)]",
      );
      let body: ReactNode;
      if (/^\s*TAKE\s*#?\s*\d+/i.test(line)) {
        body = (
          <span className={paper ? "mr2-paper-take" : "font-semibold text-brass"}>{line || " "}</span>
        );
      } else if (/^\s*\d{2}:\d{2}:\d{2}(?:[:;]\d{2})?/.test(line)) {
        body = <span className={paper ? "mr2-paper-tc" : "text-info"}>{line}</span>;
      } else if (/^\s*--?\s*\[CA-SE\]/i.test(line)) {
        body = (
          <span className={paper ? "mr2-paper-revision" : "font-semibold text-revision"}>{line}</span>
        );
      } else if (/^\s*ROLLO\s*#?\s*\d+/i.test(line)) {
        body = (
          <span
            className={cx(
              "font-bold uppercase tracking-wide",
              paper ? "mr2-paper-roll" : "text-brass",
            )}
          >
            {line}
          </span>
        );
      } else {
        const character = /^(\s*)(\*[^*]+\*)(.*)$/.exec(line);
        if (character) {
          const token = character[2] ?? "";
          const name = token.replace(/\*/g, "");
          const color = characterColors.get(name) ?? null;
          body = (
            <>
              <span>{character[1]}</span>
              <span
                className={cx(
                  "rounded px-0.5",
                  paper ? "mr2-paper-character" : "font-semibold",
                  !color && (paper ? "text-brass" : "text-brass"),
                )}
                style={
                  color
                    ? { backgroundColor: color, color: getContrastTextColor(color) }
                    : undefined
                }
              >
                {token}
              </span>
              <span className={paper ? "mr2-paper-line" : "text-ink"}>
                {paper ? renderPaperText(character[3] ?? "") : character[3]}
              </span>
            </>
          );
        } else {
          body = (
            <span className={line.trim() ? (paper ? "mr2-paper-line" : "text-ink-2") : "text-transparent"}>
              {paper ? renderPaperText(line) : line || " "}
            </span>
          );
        }
      }
      blockLines.push(
        <div key={key} className={lineClass} data-script-line={index}>
          {body}
        </div>,
      );
    });
    flush();
    return blocks;
  }, [scriptText, characterColors, classic, activeLineSet, lineTakeKey]);

  const handleSelectTake = (key: string) => {
    activeTakeKeyRef.current = key;
    selectTake(key);
    const take = snapshot.takes.find((item) => item.key === key);
    if (take && isValidTimecode(take.tc) && followCursor) seekToTc(take.tc);
  };

  const markEditing = useCallback(() => {
    lastEditRef.current = Date.now();
    if (editResumeTimerRef.current !== undefined) {
      window.clearTimeout(editResumeTimerRef.current);
    }
    editResumeTimerRef.current = window.setTimeout(() => {
      lastEditRef.current = 0;
      setScrollNonce((value) => value + 1);
    }, 1200);
  }, []);

  useEffect(
    () => () => {
      if (editResumeTimerRef.current !== undefined) {
        window.clearTimeout(editResumeTimerRef.current);
      }
    },
    [],
  );

  const activateAutoScroll = useCallback(() => {
    lastEditRef.current = 0;
    suppressFollowUntilRef.current = 0;
    lastAutoScrollKeyRef.current = "";
    setScrollNonce((value) => value + 1);
  }, []);

  useEffect(() => {
    if (playing) activateAutoScroll();
  }, [activateAutoScroll, playing]);

  useEffect(() => {
    if (autoScroll) activateAutoScroll();
  }, [activateAutoScroll, autoScroll]);

  useEffect(() => {
    window.addEventListener("pauta:video-seek", activateAutoScroll);
    return () => window.removeEventListener("pauta:video-seek", activateAutoScroll);
  }, [activateAutoScroll]);

  const lineFromCursor = (textarea: HTMLTextAreaElement) =>
    scriptText.slice(0, textarea.selectionStart).split("\n").length - 1;

  const syncCursor = () => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const line = lineFromCursor(textarea);
    setCursorLine(line);
    const take = snapshot.takes.find((item) => item.lines.some((entry) => entry.index === line));
    if (take && take.key !== activeTakeKey) {
      activeTakeKeyRef.current = take.key;
      selectTake(take.key);
    }
  };

  /**
   * Guion → Vídeo: al pulsar el encabezado de un take o cualquier línea de
   * diálogo con TC válido, se hace seek inmediato al frame de ese TC. Es
   * independiente de «Auto-seguir TC»; solo lo desactiva «Seguir cursor».
   */
  const seekFromCursor = () => {
    if (!followCursor) return;
    const textarea = textareaRef.current;
    if (!textarea) return;
    const line = lineFromCursor(textarea);
    const take = snapshot.takes.find((item) => item.lines.some((entry) => entry.index === line));
    if (!take || !isValidTimecode(take.tc)) return;
    if (take.key !== activeTakeKey) {
      activeTakeKeyRef.current = take.key;
      selectTake(take.key);
    }
    seekToTc(take.tc);
  };

  const handleScriptClick = () => {
    syncCursor();
    seekFromCursor();
  };

  const applyText = (result: ReturnType<typeof runMacro>) => {
    setScriptText(result.text);
    if (result.mode) setTakeMode(result.mode);
    if (result.action?.type === "seek") {
      seekToTc(result.action.tc);
    }
    if (result.action?.type === "clipboard") {
      void navigator.clipboard
        .writeText(result.action.text)
        .catch(() => notify("No se pudo acceder al portapapeles"));
    }
    if (result.action?.type === "select-take") {
      suppressFollowUntilRef.current = Date.now() + 1800;
      activeTakeKeyRef.current = result.action.key;
      selectTake(result.action.key);
    }
    notify(result.message);
    window.requestAnimationFrame(() => {
      const textarea = textareaRef.current;
      if (!textarea) return;
      textarea.focus();
      textarea.setSelectionRange(result.selectionStart, result.selectionEnd);
    });
  };

  useEffect(() => {
    activeTakeKeyRef.current = activeTakeKey;
  }, [activeTakeKey]);

  /**
   * Vídeo → Guion: con el frame actual del reproductor (que ya incluye el
   * offset de inicio de película) se busca el último take cuyo `startFrame`
   * sea menor o igual. Ese take queda marcado como activo y el guion se
   * desplaza hasta él, salvo que el operador haya apagado «Auto-seguir TC».
   */
  const takeFrames = useMemo(() => {
    const options = { fps: fpsValue(snapshot.fps), dropFrame: snapshot.dropFrame };
    return snapshot.takes
      .filter(
        (take) =>
          take.state !== "pending" &&
          take.state !== "missing-tc" &&
          isValidTimecode(take.tc),
      )
      .map((take) => ({ take, startFrame: timecodeToFrames(take.tc, options) }));
  }, [snapshot.takes, snapshot.fps, snapshot.dropFrame]);

  useEffect(() => {
    if (!autoScroll || takeFrames.length === 0) return;
    if (Date.now() < suppressFollowUntilRef.current) return;
    // `currentFrame` de PlayerContext ya es displayFrames:
    // frames del archivo + tcOffsetFrames (Start TC o calibración manual).
    const active = takeFrames.reduce<(typeof takeFrames)[number] | null>((best, item) => {
      if (item.startFrame > currentFrame) return best;
      if (!best || item.startFrame > best.startFrame) return item;
      return best;
    }, null);
    if (active && active.take.key !== activeTakeKeyRef.current) {
      activeTakeKeyRef.current = active.take.key;
      selectTake(active.take.key);
    }
  }, [autoScroll, currentFrame, takeFrames, selectTake]);

  /**
   * Auto-scroll del guion. Se dispara solo cuando cambia el take activo (o
   * cuando Play/timeline reactiva la sincronización), nunca en cada tick de
   * VLC. El destino se calcula relativo al textarea scrollable, así funciona
   * igual en Vista Clásica y Estudio.
   */
  useEffect(() => {
    if (!autoScroll || !activeTake) return;
    if (activeTake.key === lastAutoScrollKeyRef.current) return;
    if (Date.now() - lastEditRef.current < 1200) return;
    const container = textareaRef.current;
    const pre = scriptPreRef.current;
    if (!container || !pre) return;

    const block = Array.from(pre.querySelectorAll<HTMLElement>("[data-take-id]")).find(
      (node) => node.dataset.takeId === activeTake.key,
    );
    let top: number;
    if (block) {
      top =
        block.getBoundingClientRect().top -
        container.getBoundingClientRect().top +
        container.scrollTop;
    } else {
      const firstLine = activeTake.lines[0]?.index ?? 0;
      const node = pre.querySelector<HTMLElement>(`[data-script-line="${firstLine}"]`);
      if (node) {
        top =
          node.getBoundingClientRect().top -
          container.getBoundingClientRect().top +
          container.scrollTop;
      } else {
        const style = window.getComputedStyle(container);
        const lineHeight = Number.parseFloat(style.lineHeight) || 22;
        const paddingTop = Number.parseFloat(style.paddingTop) || 10;
        top = paddingTop + firstLine * lineHeight;
      }
    }
    container.scrollTo({ top: Math.max(0, top - 40), behavior: "smooth" });
    lastAutoScrollKeyRef.current = activeTake.key;
  }, [activeTake?.key, autoScroll, scrollNonce, classic]);

  const findMatches = useMemo(() => {
    if (!findNeedle) return 0;
    const pattern = new RegExp(escapePattern(findNeedle), matchCase ? "g" : "gi");
    return (scriptText.match(pattern) ?? []).length;
  }, [findNeedle, matchCase, scriptText]);

  const findNext = () => {
    const textarea = textareaRef.current;
    if (!findNeedle) return;
    const haystack = matchCase ? scriptText : scriptText.toLowerCase();
    const needle = matchCase ? findNeedle : findNeedle.toLowerCase();
    const from = textarea?.selectionEnd ?? 0;
    let index = haystack.indexOf(needle, from);
    if (index < 0) index = haystack.indexOf(needle);
    if (index < 0) {
      notify(`Sin coincidencias para «${findNeedle}»`);
      return;
    }
    const line = scriptText.slice(0, index).split("\n").length;
    textarea?.focus();
    textarea?.setSelectionRange(index, index + findNeedle.length);
    notify(`Coincidencia en L${line} · ${findMatches} en el guion`);
  };

  const replaceCurrent = () => {
    const textarea = textareaRef.current;
    if (!findNeedle) return;
    if (!textarea) return;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selected = scriptText.slice(start, end);
    const matches = matchCase
      ? selected === findNeedle
      : selected.toLowerCase() === findNeedle.toLowerCase();
    if (!matches) {
      findNext();
      return;
    }
    const next = `${scriptText.slice(0, start)}${replaceNeedle}${scriptText.slice(end)}`;
    setScriptText(next);
    notify(`Reemplazado en L${scriptText.slice(0, start).split("\n").length}`);
    window.requestAnimationFrame(() => {
      textarea.focus();
      const position = start + replaceNeedle.length;
      textarea.setSelectionRange(position, position);
    });
  };

  const replaceAll = () => {
    if (!findNeedle) return;
    const pattern = new RegExp(escapePattern(findNeedle), matchCase ? "g" : "gi");
    const count = (scriptText.match(pattern) ?? []).length;
    if (count === 0) {
      notify(`Sin coincidencias para «${findNeedle}»`);
      return;
    }
    setScriptText(scriptText.replace(pattern, replaceNeedle));
    notify(`${count} coincidencias reemplazadas`);
  };

  useEffect(() => {
    const open = () => setFindOpen(true);
    window.addEventListener("pauta:find", open);
    return () => window.removeEventListener("pauta:find", open);
  }, []);

  useEffect(() => {
    if (!findOpen) return;
    const timer = window.setTimeout(() => findInputRef.current?.select(), 30);
    return () => window.clearTimeout(timer);
  }, [findOpen]);

  const runMacroById = (id: string) => {
    const textarea = textareaRef.current;
    const selectionStart = textarea?.selectionStart ?? scriptText.length;
    const selectionEnd = textarea?.selectionEnd ?? scriptText.length;
    const activeIndex = snapshot.takes.findIndex((take) => take.key === activeTake?.key);
    const nextTake = activeIndex >= 0 ? snapshot.takes[activeIndex + 1] : undefined;
    const context: MacroContext = {
      text: scriptText,
      selectionStart,
      selectionEnd,
      currentTc,
      captureTc: currentTimecode,
      fps: snapshot.fps,
      dropFrame: snapshot.dropFrame,
      nextTake: nextTakeNumber,
      lastCharacter,
      mode: takeMode,
      shortTcMode: shortTcMinutes ? "minutes" : "seconds",
      insertMacros: macros,
      activeTakeKey: activeTake?.key,
      activeTakeTc: activeTake?.tc,
      activeTakeHeaderLine: activeTake?.lines[0]?.index,
      nextTakeKey: nextTake?.key,
      nextTakeHeaderLine: nextTake?.lines[0]?.index,
    };
    applyText(runMacro(id, context));
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        target?.isContentEditable;
      if (event.metaKey || event.ctrlKey) {
        if (event.metaKey && !event.shiftKey && !event.altKey && event.key.toLowerCase() === "f") {
          event.preventDefault();
          setFindOpen(true);
          return;
        }
        if (event.ctrlKey && !event.metaKey && event.key.toLowerCase() === "h") {
          event.preventDefault();
          setFindOpen(true);
          return;
        }
        const match = /^F([1-4])$/.exec(event.key);
        if (match) {
          event.preventDefault();
          runMacroById(`ctrl-f${match[1]}`);
          return;
        }
        if (event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey && event.key.toLowerCase() === "f") {
          event.preventDefault();
          void runRepautar();
          return;
        }
        if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLowerCase() === "r") {
          event.preventDefault();
          createRevision(true);
        }
        if ((event.metaKey || event.ctrlKey) && event.altKey && event.key.toLowerCase() === "r") {
          event.preventDefault();
          createRevision(false);
        }
        return;
      }
      if (/^F([1-9]|1[0-2])$/.test(event.key)) {
        event.preventDefault();
        runMacroById(event.key);
        return;
      }
      if (!typing && event.code === "Numpad0") {
        event.preventDefault();
        runMacroById("numpad-0");
      }
      if (!typing && event.code === "NumpadDecimal") {
        event.preventDefault();
        runMacroById("numpad-decimal");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [scriptText, currentTc, currentTimecode, activeTake, snapshot.takes, nextTakeNumber, lastCharacter, takeMode, macros, notify, createRevision, cursorLine]);

  useEffect(() => {
    const onMacro = (event: Event) => {
      const id = (event as CustomEvent<string>).detail;
      if (id) runMacroById(id);
    };
    window.addEventListener("pauta:macro", onMacro);
    return () => window.removeEventListener("pauta:macro", onMacro);
  }, [scriptText, currentTc, currentTimecode, activeTake, snapshot.takes, nextTakeNumber, lastCharacter, takeMode, macros, notify, createRevision, cursorLine]);

  useEffect(() => {
    if (lineNumbersRef.current) lineNumbersRef.current.scrollTop = scrollTop;
  }, [scrollTop]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      localStorage.setItem("pauta.classicSplit.v2", String(Math.round(classicSplit * 10) / 10));
    }, 160);
    return () => window.clearTimeout(timer);
  }, [classicSplit]);

  useEffect(() => {
    localStorage.setItem("pauta.shortTcMinutes", String(shortTcMinutes));
  }, [shortTcMinutes]);

  const toggleShortTc = useCallback(() => {
    setShortTcMinutes((value) => {
      const next = !value;
      notify(next ? "TC corto: minutos y segundos (MM:SS)" : "TC corto: solo segundos (SS)");
      return next;
    });
  }, [notify]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      localStorage.setItem("pauta.studioVideoWidth", String(Math.round(studioVideoWidth)));
    }, 160);
    return () => window.clearTimeout(timer);
  }, [studioVideoWidth]);

  const startClassicResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const rect = splitRef.current?.getBoundingClientRect();
    if (!rect) return;
    const startX = event.clientX;
    const start = classicSplit;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    const onMove = (moveEvent: PointerEvent) => {
      const delta = ((moveEvent.clientX - startX) / Math.max(1, rect.width)) * 100;
      setClassicSplit(clamp(start + delta, 32, 62));
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  useEffect(() => {
    studioVideoWidthRef.current = studioVideoWidth;
  }, [studioVideoWidth]);

  const startStudioResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (!waveformVisible) {
      waveformWidthRef.current = null;
    }
    const startX = event.clientX;
    const start = studioVideoWidth;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    const onMove = (moveEvent: PointerEvent) => {
      setStudioVideoWidth(clamp(start - (moveEvent.clientX - startX), 300, 860));
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const nudgeClassicSplit = (delta: number) => setClassicSplit((value) => clamp(value + delta, 32, 62));
  const nudgeStudioVideo = (delta: number) => setStudioVideoWidth((value) => clamp(value + delta, 300, 860));

  const handleWaveformVisibility = useCallback(
    (visible: boolean) => {
      setWaveformVisible(visible);
      if (classic) return;
      if (!visible) {
        if (waveformWidthRef.current === null) {
          const current = studioVideoWidthRef.current;
          waveformWidthRef.current = current;
          const maxWidth =
            typeof window === "undefined" ? 720 : Math.min(820, window.innerWidth * 0.45);
          const target = Math.max(
            current + 140,
            typeof window === "undefined" ? 520 : window.innerWidth * 0.36,
          );
          setStudioVideoWidth(clamp(Math.min(target, maxWidth), 300, maxWidth));
        }
      } else if (waveformWidthRef.current !== null) {
        setStudioVideoWidth(clamp(waveformWidthRef.current, 300, 860));
        waveformWidthRef.current = null;
      }
    },
    [classic],
  );

  const currentLineTake = snapshot.takes.find((take) =>
    take.lines.some((line) => line.index === cursorLine),
  );

  const runRepautar = async () => {
    if (!isTauri) {
      notify("El re-pautado se ejecuta en la app de escritorio");
      return;
    }
    const result = await breakdownPreview({
      text: scriptText,
      targetLines: 9,
      maxLinesPerCharacter: null,
      respectCharacters: ".,;()/\\?¿!¡…",
      tolerant: true,
      longLineThreshold: 45,
      shortLineThreshold: 20,
      mode: "repautar",
      startLine: cursorLine,
    });
    if (!result) {
      notify("No se pudo re-pautar desde esta línea");
      return;
    }
    setScriptText(result.text);
    notify(`Re-pautado desde L${cursorLine + 1} · ${result.stats.takes} takes`);
  };

  useEffect(() => {
    const onRepautar = () => {
      void runRepautar();
    };
    window.addEventListener("pauta:repautar", onRepautar);
    return () => window.removeEventListener("pauta:repautar", onRepautar);
    // runRepautar se recrea con el texto/cursor actuales del guion.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scriptText, cursorLine, notify]);

  const setStateForActive = (state: TakeState) => {
    if (!activeTake) return;
    setTakeState(activeTake.key, state);
    notify(`Take ${activeTake.key}: ${stateLabel[state]}`);
  };

  const renderToolbar = (compact: boolean) => (
    <div
      className={cx(
        "flex min-h-10 shrink-0 flex-wrap items-center gap-2 border-b border-line bg-surface-1",
        compact ? "px-3 py-1.5" : "px-3 py-1",
      )}
    >
      <div className="flex min-w-0 items-center gap-1 text-[10px] text-ink-3">
        <Icon name={compact ? "film" : "editor"} size={12} />
        <span className="shrink-0">{compact ? "Pautado MR2" : "Guion"}</span>
        <Icon name="chevron" size={10} />
        <span className="shrink-0 font-mono text-ink-2">
          {currentLineTake
            ? `TAKE #${currentLineTake.key}`
            : activeTake
              ? `TAKE #${activeTake.key}`
              : "sin take"}
        </span>
        {activeTake ? (
          <span
            className="ml-1 shrink-0 rounded border border-brass/40 bg-brass/15 px-1.5 py-0.5 font-mono text-[8px] uppercase tracking-[0.1em] text-brass"
            title="Take Activo sincronizado con el vídeo"
          >
            Take activo
          </span>
        ) : null}
        {activeTake && !activeTake.tc ? (
          <button
            type="button"
            onClick={() => runMacroById("0")}
            className="ml-1 shrink-0 rounded border border-warning/50 bg-warning/10 px-1.5 py-0.5 font-mono text-[8px] uppercase tracking-[0.1em] text-warning hover:bg-warning/20"
            title={`Capturar el TC actual del vídeo (${currentTimecode}) en TAKE #${activeTake.key} y pasar al siguiente (0)`}
          >
            Capturar TC · {currentTimecode}
          </button>
        ) : null}
        <button
          type="button"
          aria-pressed={autoScroll}
          onClick={() => setAutoScroll(!autoScroll)}
          className={cx(
            "ml-1 shrink-0 rounded border px-1.5 py-0.5 font-mono text-[8px] uppercase tracking-[0.1em]",
            autoScroll
              ? "border-success/40 bg-success/10 text-success"
              : "border-line text-ink-3 hover:text-ink-2",
          )}
          title="Sigue el timecode del vídeo y desplaza el guion al take activo"
        >
          Auto-seguir TC
        </button>
        {compact ? (
          <span className="ml-1 max-w-[260px] truncate text-ink-3">· {snapshot.title}</span>
        ) : null}
        {compact ? (
          <span className="ml-2 shrink-0 rounded border border-brass/30 bg-brass/10 px-1.5 py-0.5 font-mono text-[8px] uppercase tracking-[0.12em] text-brass">
            Clásica
          </span>
        ) : null}
      </div>
      <div className="ml-auto flex flex-wrap items-center gap-1.5">
        <span className={cx("font-mono text-[9px] text-ink-3", compact ? "hidden 2xl:inline" : "hidden md:inline")}>
          L{cursorLine + 1} · {snapshot.counters.words} palabras
        </span>
        <div className="flex rounded-md border border-line bg-surface-2 p-0.5">
          {modes.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setMode(item.id)}
              className={[
                "flex items-center gap-1.5 rounded px-2 py-0.5 text-[10px] transition-colors",
                mode === item.id ? "bg-surface-4 text-ink" : "text-ink-3 hover:text-ink-2",
              ].join(" ")}
            >
              <Icon name={item.icon} size={11} />
              {item.label}
            </button>
          ))}
        </div>
        <button type="button" className="pt-button h-7 px-2 text-[10px]" onClick={() => void runRepautar()} title="Re-pautar desde el cursor (Ctrl+F)">
          <Icon name="switch" size={11} />
          <span className="hidden xl:inline">Re-pautar</span>
        </button>
        <button type="button" className="pt-button h-7 px-2 text-[10px]" onClick={refresh} title="Recalcular todas las vistas">
          <Icon name="refresh" size={11} />
          <span className="hidden xl:inline">Analizar</span>
        </button>
        <button
          type="button"
          className="pt-button h-7 px-2 text-[10px]"
          onClick={() => window.dispatchEvent(new Event("pauta:save-project"))}
          title="Guardar proyecto (⌘S)"
        >
          <Icon name="save" size={11} />
          <span className="hidden xl:inline">
            {saveState === "saving" ? "Guardando" : "Guardar"}
          </span>
        </button>
        {compact ? (
          <div className="flex items-center gap-0.5 rounded border border-line bg-surface-2 p-0.5">
            <button
              type="button"
              className="rounded px-1.5 py-0.5 font-mono text-[9px] text-ink-3 hover:bg-surface-3 hover:text-ink-2"
              onClick={() => setClassicSplit(48)}
              title="Proporción equilibrada con barra lateral: vídeo 48 / guion 52"
            >
              48/52
            </button>
            <button
              type="button"
              className="rounded px-1.5 py-0.5 font-mono text-[9px] text-ink-3 hover:bg-surface-3 hover:text-ink-2"
              onClick={() => setClassicSplit(69)}
              title="Proporción MR2 original: vídeo 69 %"
            >
              MR2 70/30
            </button>
          </div>
        ) : null}
        <button
          type="button"
          className="flex items-center gap-1.5 rounded-md border border-brand bg-brand px-2.5 py-1 text-[10px] font-semibold text-white ring-2 ring-brand/20 transition-colors hover:bg-brand-strong"
          onClick={onToggleLayout}
          title={`Cambiar a ${compact ? "modo Estudio" : "vista Clásica MR2"} (⌘⇧M)`}
        >
          <Icon name="switch" size={12} />
          <span>{compact ? "Estudio" : "Clásica"}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-0 flex-1">
      <div ref={splitRef} className="flex min-h-0 flex-1">
        {!classic ? (
          <section key="take-rail" className="flex w-[210px] shrink-0 flex-col border-r border-line bg-surface-1 2xl:w-[248px]">
            <div className="border-b border-line px-3 py-2.5">
              <div className="flex items-center justify-between">
                <div>
                  <div className="pt-label">Takes</div>
                  <div className="mt-0.5 text-[12px] text-ink">
                    {formatNumber(snapshot.takes.length)} <span className="text-ink-3">en el guion</span>
                  </div>
                </div>
                <button
                  type="button"
                  className="pt-button px-2 py-1"
                  title="Insertar take en el cursor (0 / F10)"
                  onClick={() => runMacroById("0")}
                >
                  <Icon name="plus" size={14} />
                </button>
              </div>
              <div className="mt-2 flex flex-wrap gap-1">
                {(
                  [
                    ["all", "Todos"],
                    ["missing", "Sin TC"],
                    ["pending", "Pend."],
                    ["revisions", "Rev."],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setFilter(id)}
                    className={[
                      "rounded px-1.5 py-0.5 text-[9px] transition-colors",
                      filter === id
                        ? "bg-brass/15 text-brass"
                        : "text-ink-3 hover:bg-surface-3 hover:text-ink-2",
                    ].join(" ")}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Filtrar take, TC o personaje…"
                className="pt-field mt-2 h-7 w-full text-[10px]"
              />
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
              {visibleTakes.map((take) => {
                const active = take.key === activeTakeKey;
                const state = takeStates[take.key] ?? take.state;
                return (
                  <button
                    key={take.key}
                    type="button"
                    onClick={() => handleSelectTake(take.key)}
                    className={[
                      "group mb-1 flex w-full items-center gap-2 rounded-md border px-2 py-1.5 text-left transition-colors",
                      active
                        ? "border-brass/35 bg-brass/10"
                        : "border-transparent hover:border-line hover:bg-surface-2",
                    ].join(" ")}
                  >
                    <span
                      className={[
                        "w-[42px] shrink-0 font-mono text-[11px] tabular-nums",
                        active ? "text-brass" : "text-ink-2",
                      ].join(" ")}
                    >
                      {take.key}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-mono text-[10px] tabular-nums text-ink-2">
                        {take.tc || "—"}
                      </span>
                      <span className="mt-1 flex gap-1">
                        {take.characters.map((name) => {
                          const character = snapshot.characters.find((item) => item.character === name);
                          return (
                            <span
                              key={name}
                              className="h-1.5 w-1.5 rounded-full"
                              style={{ background: character?.color ?? "var(--pt-text-3)" }}
                              title={name}
                            />
                          );
                        })}
                      </span>
                    </span>
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${stateTone[state] ?? "bg-success"}`}
                      title={stateLabel[state] ?? state}
                    />
                  </button>
                );
              })}
              {visibleTakes.length === 0 ? (
                <div className="px-3 py-8 text-center text-[10px] text-ink-3">
                  Sin takes para este filtro.
                </div>
              ) : null}
            </div>

            <div className="border-t border-line px-3 py-2 text-[9px] text-ink-3">
              <div className="flex justify-between">
                <span>Estado</span>
                <span className={status === "loading" ? "text-info" : "text-success"}>
                  {status === "loading" ? "analizando…" : "motor sincronizado"}
                </span>
              </div>
              <div className="mt-1 flex justify-between">
                <span>Política</span>
                <span className="font-mono text-ink-2">{snapshot.revisionPolicy}</span>
              </div>
            </div>
          </section>
        ) : null}

        <section
          key="script-panel"
          className={cx(
            "flex min-w-0 flex-col",
            classic ? "order-2 mr2-paper flex-1" : "flex-1 bg-canvas",
          )}
        >
          {!classic ? renderToolbar(false) : null}

          {!classic ? <MacroBar mode={takeMode} onRun={runMacroById} /> : null}

          {classic ? (
            <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-[#dde2e9] bg-[#f1f3f6] px-3 py-1.5 text-[9px] text-[#5b6575]">
              <span className="font-mono font-semibold text-[#0f172a]">
                {activeTake ? `TAKE #${activeTake.key}` : "sin take"}
              </span>
              <span className="font-mono tabular-nums text-[#1d4ed8]">{activeTake?.tc || "sin TC"}</span>
              {activeTake && !activeTake.tc ? (
                <button
                  type="button"
                  onClick={() => runMacroById("0")}
                  className="rounded border border-[#93c5fd] bg-[#e9f0fd] px-1.5 py-0.5 font-mono text-[9px] font-semibold text-[#1d4ed8] hover:bg-[#dbe7fd]"
                  title={`Capturar el TC actual del vídeo (${currentTimecode}) en TAKE #${activeTake.key} y pasar al siguiente (0)`}
                >
                  Capturar TC · {currentTimecode}
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => onLoadScript?.()}
                className="inline-flex items-center gap-1 rounded border border-[#c7cdd6] bg-white px-1.5 py-0.5 font-mono text-[9px] text-[#2a2d31] hover:bg-[#f7f8fa]"
                title="Cargar guion MR2 / RTF / TXT… (⌘⇧O)"
              >
                <Icon name="editor" size={10} />
                Cargar guion…
              </button>
              <button
                type="button"
                onClick={() => setAutoScroll(!autoScroll)}
                aria-pressed={autoScroll}
                className={[
                  "ml-auto rounded border px-1.5 py-0.5 font-mono text-[8px] uppercase tracking-[0.08em]",
                  autoScroll
                    ? "border-[#2563eb]/40 bg-[#e9f0fd] text-[#1d4ed8]"
                    : "border-[#c7cdd6] text-[#5b6575]",
                ].join(" ")}
                title="Auto-seguir TC: el guion acompaña al take activo del vídeo"
              >
                Auto-seguir TC
              </button>
            </div>
          ) : null}

          {findOpen ? (
            <div
              className={cx(
                "flex shrink-0 flex-wrap items-center gap-1.5 border-b px-3 py-1.5 text-[10px]",
                classic ? "border-[#c6cbd1] bg-[#eceef0] text-[#2a2d31]" : "border-line bg-surface-2",
              )}
            >
              <Icon name="search" size={11} className={classic ? "text-[#1f5fbf]" : "text-brass"} />
              <input
                ref={findInputRef}
                value={findNeedle}
                onChange={(event) => setFindNeedle(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    findNext();
                  }
                  if (event.key === "Escape") {
                    event.preventDefault();
                    setFindOpen(false);
                    textareaRef.current?.focus();
                  }
                }}
                placeholder="Buscar…"
                className={cx("h-6 w-40 text-[10px]", classic ? "mr2-input" : "pt-field")}
                aria-label="Buscar en el guion"
              />
              <input
                value={replaceNeedle}
                onChange={(event) => setReplaceNeedle(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    event.preventDefault();
                    setFindOpen(false);
                    textareaRef.current?.focus();
                  }
                }}
                placeholder="Reemplazar por…"
                className={cx("h-6 w-40 text-[10px]", classic ? "mr2-input" : "pt-field")}
                aria-label="Reemplazar en el guion"
              />
              <label className={cx("flex items-center gap-1 text-[9px]", classic ? "text-[#4a4e53]" : "text-ink-3")}>
                <input
                  type="checkbox"
                  checked={matchCase}
                  onChange={(event) => setMatchCase(event.target.checked)}
                />
                Aa
              </label>
              <span className={cx("font-mono text-[9px]", classic ? "text-[#4a4e53]" : "text-ink-3")}>
                {findMatches} coincidencias
              </span>
              <button
                type="button"
                className={cx("h-6 px-2 text-[9px]", classic ? "rounded border border-[#c7cdd6] bg-white text-[#334155] hover:bg-[#eef2f7]" : "pt-button")}
                onClick={findNext}
              >
                Siguiente
              </button>
              <button
                type="button"
                className={cx("h-6 px-2 text-[9px]", classic ? "rounded border border-[#c7cdd6] bg-white text-[#334155] hover:bg-[#eef2f7]" : "pt-button")}
                onClick={replaceCurrent}
              >
                Reemplazar
              </button>
              <button
                type="button"
                className={cx("h-6 px-2 text-[9px]", classic ? "rounded border border-[#c7cdd6] bg-white text-[#334155] hover:bg-[#eef2f7]" : "pt-button")}
                onClick={replaceAll}
              >
                Todo
              </button>
              <button
                type="button"
                className={cx(
                  "ml-auto rounded px-1.5 py-0.5 text-[9px]",
                  classic ? "text-[#4a4e53] hover:text-[#111]" : "text-ink-3 hover:text-ink-2",
                )}
                onClick={() => {
                  setFindOpen(false);
                  textareaRef.current?.focus();
                }}
                aria-label="Cerrar buscar"
              >
                ✕
              </button>
            </div>
          ) : null}

          <div className="min-h-0 flex-1 overflow-hidden">
            <div
              className={cx(
                "flex h-full w-full flex-col",
                classic ? "px-3 py-2.5" : "mx-auto max-w-[980px] px-6 py-4",
              )}
            >
              {!classic ? (
                <div className="mb-3 flex flex-wrap items-end justify-between gap-2 border-b border-line pb-2">
                  <div>
                    <div className="pt-label">
                      {snapshot.title} · {snapshot.subtitle || "Guion de trabajo"}
                    </div>
                    <h1 className="mt-1 text-[17px] font-semibold tracking-tight text-ink">
                      Editor de guion
                    </h1>
                  </div>
                  <div className="text-right font-mono text-[10px] text-ink-3">
                    <div>
                      {snapshot.fps} fps · {snapshot.dropFrame ? "DROP" : "NO DROP"} · {settings.officeHeader}
                    </div>
                    <div className="text-brass">{currentTc}</div>
                  </div>
                </div>
              ) : null}

              <div
                className={cx(
                  "flex min-h-0 flex-1 overflow-hidden",
                  classic ? "bg-[#f7f8fa]" : "rounded-md border border-line bg-surface-1 shadow-panel",
                )}
              >
                {!classic ? (
                  <div className="w-10 shrink-0 overflow-hidden border-r border-line bg-surface-2">
                    <div
                      ref={lineNumbersRef}
                      className="h-full overflow-hidden py-2.5 text-right font-mono text-[13px] leading-[1.75] text-ink-3/50"
                    >
                      {Array.from({ length: Math.max(lineCount, 1) }, (_, index) => (
                        <div key={index} className="px-2">
                          {index + 1}
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
                <div className="relative min-w-0 flex-1 overflow-hidden">
                  <pre
                    ref={scriptPreRef}
                    aria-hidden="true"
                    className={cx(
                      // No usar `inset-0` + `overflow-hidden`: eso recortaría el
                      // contenido al primer viewport y dejaría el resto en blanco
                      // al desplazar el textarea. El pre debe medir todo el
                      // documento; el padre es quien recorta la ventana visible.
                      "pt-script pointer-events-none absolute left-0 top-0 z-0 px-4 py-3",
                      classic
                        ? "mr2-script-font w-full whitespace-pre-wrap break-words bg-[#f7f8fa] px-4 py-3 text-[16px] leading-[1.85] text-[#252b36]"
                        : "w-max min-w-full font-script whitespace-pre text-[13px] leading-[1.75] text-ink",
                    )}
                    style={{ transform: `translate(${-scrollLeft}px, ${-scrollTop}px)` }}
                  >
                    {highlightedScript}
                  </pre>
                  <textarea
                    ref={textareaRef}
                    value={scriptText}
                    readOnly={mode === "lectura"}
                    spellCheck={false}
                    wrap={classic ? "soft" : "off"}
                    onChange={(event) => {
                      markEditing();
                      setScriptText(event.target.value);
                      syncCursor();
                    }}
                    onClick={handleScriptClick}
                    onKeyUp={syncCursor}
                    onKeyDown={(event) => {
                      if (event.key === "Tab") {
                        event.preventDefault();
                        markEditing();
                        const start = event.currentTarget.selectionStart;
                        const end = event.currentTarget.selectionEnd;
                        const next = `${scriptText.slice(0, start)}\t${scriptText.slice(end)}`;
                        setScriptText(next);
                        window.requestAnimationFrame(() => {
                          event.currentTarget.setSelectionRange(start + 1, start + 1);
                        });
                      }
                    }}
                    onSelect={syncCursor}
                    onScroll={(event) => {
                      setScrollTop(event.currentTarget.scrollTop);
                      setScrollLeft(event.currentTarget.scrollLeft);
                    }}
                    className={cx(
                      "pt-script absolute inset-0 z-10 h-full w-full resize-none bg-transparent px-4 py-3 font-script outline-none",
                      classic
                        ? "mr2-script-font caret-[#1d4ed8] break-words text-[16px] leading-[1.85] text-transparent selection:bg-[#bfdbfe] [WebkitTextFillColor:transparent]"
                        : "text-[13px] leading-[1.75] text-transparent selection:bg-brass/25 [WebkitTextFillColor:transparent]",
                    )}
                    aria-label="Texto del guion"
                    data-pauta-script="true"
                  />
                </div>
              </div>

              {!classic ? (
                <>
                  <div className="mt-2 flex flex-wrap items-center gap-3 text-[9px] text-ink-3">
                    <span className="flex items-center gap-1">
                      <span className="h-1.5 w-1.5 rounded-full bg-success" /> {snapshot.counters.takes} takes
                    </span>
                    <span className="flex items-center gap-1 text-warning">
                      <span className="h-1.5 w-1.5 rounded-full bg-warning" /> {snapshot.counters.missingTc} sin TC
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="h-1.5 w-1.5 rounded-full bg-take" /> {snapshot.counters.dialogue} líneas de diálogo
                    </span>
                    <span className="ml-auto">
                      {snapshot.warnings.length > 0
                        ? `${snapshot.warnings.length} avisos del parser · ${snapshot.warnings[0]?.message ?? ""}`
                        : snapshot.canRoundTrip
                          ? "Round-trip verificado por el parser"
                          : "El texto contiene cambios locales sin normalizar"}
                    </span>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-2 rounded-md border border-line bg-surface-2 px-2 py-1.5">
                    <span className="pt-label">Inspector</span>
                    <span className="font-mono text-[10px] text-ink">{activeTake ? `TAKE #${activeTake.key}` : "—"}</span>
                    <span className="font-mono text-[10px] text-ink-3">
                      {activeTake ? formatTimecode(parseTimecode(activeTake.tc, { fps: fpsValue(snapshot.fps), dropFrame: snapshot.dropFrame }), { fps: fpsValue(snapshot.fps), dropFrame: snapshot.dropFrame }) : "sin TC"}
                    </span>
                    <span className="text-[9px] text-ink-3">
                      {activeTake?.characters.join(" · ") || "sin personajes"}
                    </span>
                    <div className="ml-auto flex gap-1">
                      <button
                        type="button"
                        onClick={() => createRevision(true)}
                        className="rounded border border-revision/50 px-1.5 py-0.5 text-[9px] text-revision hover:bg-revision/10"
                        title="Crear revisión con el texto del take (⌘⇧R)"
                      >
                        + revisión
                      </button>
                      <button
                        type="button"
                        onClick={deleteRevision}
                        className="rounded border border-line px-1.5 py-0.5 text-[9px] text-ink-3 hover:border-danger/50 hover:text-danger"
                        title="Eliminar la revisión activa"
                      >
                        − revisión
                      </button>
                      {(["recorded", "pending", "missing-tc"] as TakeState[]).map((state) => (
                        <button
                          key={state}
                          type="button"
                          onClick={() => setStateForActive(state)}
                          className="rounded border border-line px-1.5 py-0.5 text-[9px] text-ink-3 hover:border-line-strong hover:text-ink-2"
                        >
                          {stateLabel[state]}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              ) : null}
            </div>
          </div>
        </section>

        <div
          key="video-panel"
          className={cx(
            "relative shrink-0",
            classic ? "order-1 min-w-0 border-r border-[#8e9399]" : "border-l border-line",
          )}
          style={classic ? { width: `${classicSplit}%` } : { width: studioVideoWidth }}
        >
          <VideoPanel
            onSelectTake={handleSelectTake}
            variant={classic ? "classic" : "studio"}
            className="h-full"
            onWaveformVisibilityChange={handleWaveformVisibility}
            takeMode={takeMode}
            shortTcMinutes={shortTcMinutes}
            onToggleShortTc={toggleShortTc}
            onNavigate={onNavigate}
          />
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label={classic ? "Ajustar ancho del vídeo" : "Ajustar ancho del panel de vídeo"}
            aria-valuemin={classic ? 32 : 300}
            aria-valuemax={classic ? 62 : 860}
            aria-valuenow={Math.round(classic ? classicSplit : studioVideoWidth)}
            tabIndex={0}
            title={
              classic
                ? "Arrastrar para redimensionar · doble clic para 48/52 (vídeo/guion)"
                : "Arrastrar para redimensionar el vídeo · doble clic para 410 px"
            }
            onPointerDown={classic ? startClassicResize : startStudioResize}
            onDoubleClick={() => {
              if (classic) setClassicSplit(48);
              else setStudioVideoWidth(410);
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowLeft") {
                event.preventDefault();
                if (classic) nudgeClassicSplit(-2);
                else nudgeStudioVideo(16);
              }
              if (event.key === "ArrowRight") {
                event.preventDefault();
                if (classic) nudgeClassicSplit(2);
                else nudgeStudioVideo(-16);
              }
            }}
            className={cx(
              "group absolute top-0 z-30 flex h-full w-2 cursor-col-resize items-center justify-center focus-visible:outline-none",
              classic ? "right-0 translate-x-1/2" : "left-0 -translate-x-1/2",
            )}
          >
            <span className="h-16 w-px bg-line-strong transition-colors group-hover:bg-brand group-focus-visible:bg-brand" />
            <span className="absolute h-8 w-1 rounded-full bg-line-strong opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
          </div>
        </div>
      </div>
    </div>
  );
}
