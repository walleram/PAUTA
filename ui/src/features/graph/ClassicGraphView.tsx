import { useMemo, useState } from "react";
import { Icon } from "../../components/Icons";
import { SeriesCastControls } from "../../components/SeriesCastControls";
import { useStudio } from "../../state/StudioContext";
import {
  chartCellColor,
  chartColorMeta,
  effectiveChartColor,
  getColorLabel,
  getContrastTextColor,
} from "../../constants/chartColors";
import { cx, formatNumber } from "../../lib/format";
import { ColorPaletteBar } from "./ColorPaletteBar";
import { useCellPainter } from "./useCellPainter";
import type { GraphMark, GraphRow } from "../../types";

const markOptions: Array<{ value: GraphMark; label: string }> = [
  { value: "X", label: "X" },
  { value: "ST", label: "ST" },
  { value: "VO", label: "VO" },
  { value: "R", label: "R" },
  { value: "S", label: "S" },
  { value: "O", label: "O" },
];

type ReportKind = "colors" | "characters" | "actors";
type Tab = "personajes" | number;
type GraphViewMode = "horizontal" | "vertical" | "cast";
type PrintSize = "a4" | "a3";

const TAKES_PER_PAGE = 50;
const PRINT_SIZES: Array<{ id: PrintSize; label: string }> = [
  { id: "a4", label: "DIN-A4 apaisado" },
  { id: "a3", label: "DIN-A3 apaisado" },
];

function takesOf(row: GraphRow, takeKeys: string[]): string[] {
  return takeKeys.filter((key) => row.marks[key] !== undefined);
}

export function ClassicGraphView() {
  const {
    snapshot,
    applyMark,
    setCastMember,
    setCharacterColor,
    setCellColor,
    colorLabels,
    setColorLabel,
    clearAllChartColors,
    refresh,
    notify,
  } = useStudio();
  const [tab, setTab] = useState<Tab>(0);
  const [takePage, setTakePage] = useState(0);
  const [viewMode, setViewMode] = useState<GraphViewMode>("horizontal");
  const [printSize, setPrintSize] = useState<PrintSize>("a4");
  const [selectedMark, setSelectedMark] = useState<GraphMark>("X");
  const [clearMode, setClearMode] = useState(false);
  const [selectedColorHex, setSelectedColorHex] = useState("");
  const [eraseMode, setEraseMode] = useState(false);
  const [paintMode, setPaintMode] = useState<"mark" | "color">("mark");
  const [castOpen, setCastOpen] = useState(false);
  const [configOpen, setConfigOpen] = useState(false);
  const [report, setReport] = useState<ReportKind | null>(null);
  const [query, setQuery] = useState("");
  const [onlyWithTakes, setOnlyWithTakes] = useState(false);
  const [withoutActor, setWithoutActor] = useState(false);
  const [showZero, setShowZero] = useState(true);
  const [forced, setForced] = useState<Set<string>>(new Set());
  const [order, setOrder] = useState<Record<string, number>>({});

  const takeKeys = snapshot.graph.takeKeys;
  const linesPerPage = Math.max(1, snapshot.settings.graphLines || 49);

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return snapshot.graph.rows
      .filter((row) => {
        if (needle && !row.character.toLowerCase().includes(needle) && !row.actor.toLowerCase().includes(needle)) {
          return false;
        }
        if (onlyWithTakes && row.total === 0) return false;
        if (withoutActor && row.actor.trim()) return false;
        if (!showZero && row.total === 0 && !forced.has(row.character)) return false;
        return true;
      })
      .sort((left, right) => {
        const leftPos = order[left.character] ?? Number.MAX_SAFE_INTEGER;
        const rightPos = order[right.character] ?? Number.MAX_SAFE_INTEGER;
        if (leftPos !== rightPos) return leftPos - rightPos;
        return snapshot.graph.rows.indexOf(left) - snapshot.graph.rows.indexOf(right);
      });
  }, [snapshot.graph.rows, query, onlyWithTakes, withoutActor, showZero, forced, order]);

  const pageCount = Math.max(1, Math.ceil(rows.length / linesPerPage));
  const activePage = typeof tab === "number" ? Math.min(tab, pageCount - 1) : 0;
  const pageRows = rows.slice(activePage * linesPerPage, (activePage + 1) * linesPerPage);

  const takePageCount = Math.max(1, Math.ceil(takeKeys.length / TAKES_PER_PAGE));
  const activeTakePage = Math.min(takePage, takePageCount - 1);
  const pageTakeKeys = takeKeys.slice(
    activeTakePage * TAKES_PER_PAGE,
    (activeTakePage + 1) * TAKES_PER_PAGE,
  );
  const pageTakes = snapshot.takes.filter((take) => pageTakeKeys.includes(take.key));
  const pageRolls = Array.from(
    new Set(pageTakes.map((take) => take.roll).filter((roll): roll is number => roll !== undefined)),
  ).sort((left, right) => left - right);
  const rollLabel =
    pageRolls.length === 0
      ? ""
      : pageRolls.length === 1
        ? ` · ROLLO ${pageRolls[0]}`
        : ` · ROLLOS ${pageRolls[0]}–${pageRolls[pageRolls.length - 1]}`;
  const takeRangeLabel =
    pageTakeKeys.length > 0
      ? `${pageTakeKeys[0]}–${pageTakeKeys[pageTakeKeys.length - 1]}`
      : "—";
  const pageTakeTotals = useMemo(() => {
    const totals = new Map<string, number>();
    for (const key of pageTakeKeys) {
      totals.set(key, rows.filter((row) => row.marks[key] !== undefined).length);
    }
    return totals;
  }, [rows, pageTakeKeys]);

  const pageAppearances = (row: GraphRow) =>
    pageTakeKeys.filter((key) => row.marks[key] !== undefined).length;

  const colorCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const row of rows) {
      for (const key of takeKeys) {
        if (row.marks[key] === undefined) continue;
        const color = effectiveChartColor(row.color, row.cellColors?.[key]);
        if (!color) continue;
        counts[color] = (counts[color] ?? 0) + 1;
      }
    }
    return counts;
  }, [rows, takeKeys]);

  const usedColors = useMemo(() => {
    const counts = new Map<string, number>();
    for (const row of snapshot.graph.rows) {
      for (const key of snapshot.graph.takeKeys) {
        if (row.marks[key] === undefined) continue;
        const color = effectiveChartColor(row.color, row.cellColors?.[key]);
        if (!color) continue;
        counts.set(color, (counts.get(color) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries()).map(([hex, takes]) => ({ hex, takes }));
  }, [snapshot.graph]);

  const revisionKeys = useMemo(
    () => new Set(snapshot.takes.filter((take) => take.state === "revision").map((take) => take.key)),
    [snapshot.takes],
  );

  const reportText = useMemo(() => {
    if (!report) return "";
    if (report === "characters") {
      return [
        "RECUENTO DE TAKES x PERSONAJE",
        "(Preparado para copiar y pegar en Excel con columnas separadas)",
        "",
        ...rows.map(
          (row) => `${row.character} (${row.total}): ${takesOf(row, takeKeys).join(", ") || "—"}`,
        ),
      ].join("\n");
    }
    if (report === "actors") {
      const groups = new Map<string, GraphRow[]>();
      for (const row of rows) {
        const actor = row.actor.trim() || "SIN ACTOR";
        groups.set(actor, [...(groups.get(actor) ?? []), row]);
      }
      return [
        "RECUENTO DE TAKES x ACTOR",
        "(Preparado para copiar y pegar en Excel con columnas separadas)",
        "",
        ...Array.from(groups.entries()).map(([actor, list]) => {
          const total = list.reduce((sum, row) => sum + row.total, 0);
          const takes = takeKeys.filter((key) => list.some((row) => row.marks[key] !== undefined));
          return `${actor} (${total} takes)\n  ${list.map((row) => row.character).join(", ")}\n  ${takes.join(", ")}`;
        }),
      ].join("\n\n");
    }
    const byColor = new Map<string, Array<{ row: GraphRow; takes: string[] }>>();
    for (const row of rows) {
      for (const key of takeKeys) {
        if (row.marks[key] === undefined) continue;
        const color = effectiveChartColor(row.color, row.cellColors?.[key]) ?? "sin-color";
        const entries = byColor.get(color) ?? [];
        const existing = entries.find((entry) => entry.row.character === row.character);
        if (existing) existing.takes.push(key);
        else entries.push({ row, takes: [key] });
        byColor.set(color, entries);
      }
    }
    return [
      "RECUENTO DE TAKES x PERSONAJE (POR COLORES)",
      "(Preparado para copiar y pegar en Excel con columnas separadas)",
      "",
      ...Array.from(byColor.entries()).map(([color, entries]) => {
        const label =
          color === "sin-color"
            ? "Sin asignar / Pendientes de convocatoria"
            : getColorLabel(color, colorLabels);
        return `COLOR SELECCIONADO · ${label}${
          color === "sin-color" ? "" : ` · ${color}`
        }\n${entries
          .map(({ row, takes }) => `${row.character} (${takes.length}): ${takes.join(", ")}`)
          .join("\n")}`;
      }),
    ].join("\n\n");
  }, [report, rows, takeKeys, colorLabels]);

  const painter = useCellPainter({
    paintMode,
    selectedMark,
    selectedColorHex,
    eraseMode,
    applyMark: (character, take, mark) => applyMark(character, take, clearMode ? null : mark),
    setCellColor,
  });

  const applyRowColor = (character: string) => {
    if (eraseMode) {
      setCharacterColor(character, null);
      notify(`${character} sin color`);
      return;
    }
    if (!selectedColorHex) {
      notify("Selecciona un color en la paleta para pintar la fila");
      return;
    }
    const row = snapshot.graph.rows.find((item) => item.character === character);
    const alreadyActive =
      row?.color === selectedColorHex && Object.keys(row.cellColors ?? {}).length === 0;
    if (alreadyActive) {
      setCharacterColor(character, null);
      notify(`${character} sin color`);
      return;
    }
    setCharacterColor(character, selectedColorHex);
    notify(
      `${character} coloreado con ${getColorLabel(selectedColorHex, colorLabels)}`,
    );
  };

  const renderCell = (row: GraphRow, key: string) => {
    const mark = row.marks[key];
    const cellColor = row.cellColors?.[key] ?? null;
    const effectiveColor = chartCellColor(row.color, cellColor, mark !== undefined);
    const colorLabel = effectiveColor
      ? getColorLabel(effectiveColor, colorLabels)
      : "Sin asignar / Pendientes de convocatoria";
    const meta = chartColorMeta(effectiveColor);
    return (
      <button
        type="button"
        title={`${row.character} · TAKE ${key} · ${mark ?? "sin marca"} · ${colorLabel}`}
        aria-label={`${row.character} · take ${key} · ${mark ?? "sin marca"} · ${colorLabel}`}
        onPointerDown={(event) => painter.onPointerDown(row.character, key, event)}
        onPointerEnter={() => painter.onPointerEnter(row.character, key)}
        onKeyDown={(event) => painter.onKeyDown(row.character, key, event)}
        onContextMenu={(event) => {
          event.preventDefault();
          if (paintMode === "color") setCellColor(row.character, key, null);
          else applyMark(row.character, key, null);
        }}
        className="flex h-[15px] w-full touch-none select-none items-center justify-center text-[8px] font-bold leading-none hover:brightness-110"
        style={
          effectiveColor
            ? {
                background: effectiveColor,
                color: meta?.textHex ?? getContrastTextColor(effectiveColor),
              }
            : undefined
        }
      >
        {mark && mark !== "X" ? mark : ""}
      </button>
    );
  };

  const renderCastView = () => (
    <div className="graph-print-root min-h-0 flex-1 overflow-auto bg-white">
      <table className="min-w-[760px] border-collapse text-[12px]">
        <thead className="sticky top-0 z-10 bg-[#3b3b3b] text-white">
          <tr>
            {["Personaje", "Actor", "Color", "Takes actor", "Apariciones", "Líneas"].map(
              (label) => (
                <th key={label} className="border border-[#777] px-2 py-1 text-left font-semibold">
                  {label}
                </th>
              ),
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => {
            const line = snapshot.estadillo.rows.find(
              (item) => item.character === row.character,
            );
            return (
              <tr key={row.character} className={index % 2 ? "bg-[#f3f1ed]" : "bg-white"}>
                <td className="border border-[#b8b4ac] px-2 py-1 font-semibold">{row.character}</td>
                <td className="border border-[#b8b4ac] px-2 py-1">{row.actor || "Sin actor"}</td>
                <td className="border border-[#b8b4ac] px-2 py-1">
                  <span
                    className="inline-block h-4 w-10 border border-[#555]"
                    style={{ background: row.color ?? "transparent" }}
                  />
                </td>
                <td className="border border-[#b8b4ac] px-2 py-1 text-center font-mono">{row.total}</td>
                <td className="border border-[#b8b4ac] px-2 py-1 text-center font-mono">
                  {row.appearances}
                </td>
                <td className="border border-[#b8b4ac] px-2 py-1 text-center font-mono">
                  {line?.lines ?? "—"}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  const renderVerticalView = () => (
    <div className="graph-print-root min-h-0 flex-1 overflow-auto bg-white">
      <table className="min-w-[720px] border-collapse text-[10px]">
        <thead className="sticky top-0 z-20 bg-[#e8e6e2]">
          <tr>
            <th className="sticky left-0 z-30 w-[78px] border border-[#999] bg-[#dedad4] px-2 py-1 text-left">
              Take
            </th>
            <th className="w-[92px] border border-[#999] bg-[#dedad4] px-2 py-1 text-left">TC</th>
            {rows.map((row) => (
              <th
                key={row.character}
                className="min-w-[54px] border border-[#aaa] px-1 py-1 text-center font-mono text-[8px] leading-tight"
                title={`${row.character} · ${row.appearances} apariciones en la película`}
              >
                <div>{row.character}</div>
                <div className="font-normal text-[#666]">{row.appearances}</div>
              </th>
            ))}
            <th className="w-[54px] border border-[#aaa] px-1 py-1 text-center font-mono text-[8px]">
              Pág.
            </th>
          </tr>
        </thead>
        <tbody>
          {pageTakeKeys.map((key, index) => {
            const take = snapshot.takes.find((item) => item.key === key);
            return (
              <tr key={key} className={index % 2 ? "bg-[#f3f1ed]" : "bg-white"}>
                <th className="sticky left-0 z-10 border border-[#999] bg-[#f6f4f0] px-2 py-0 text-left font-mono text-[10px]">
                  {key}
                </th>
                <td className="border border-[#b8b4ac] px-2 py-0 font-mono text-[9px] text-[#444]">
                  {take?.tc || "—"}
                </td>
                {rows.map((row) => (
                  <td key={row.character} className="border border-[#c9c5bd] p-0">
                    {renderCell(row, key)}
                  </td>
                ))}
                <td className="border border-[#b8b4ac] px-1 py-0 text-center font-mono text-[9px]">
                  {pageTakeTotals.get(key) ?? 0}
                </td>
              </tr>
            );
          })}
        </tbody>
        <tfoot className="sticky bottom-0 z-20 bg-[#efede9]">
          <tr>
            <th className="sticky left-0 z-30 border border-[#999] bg-[#dedad4] px-2 py-0.5 text-left text-[9px]">
              TOTAL PÁGINA
            </th>
            <td className="border border-[#aaa] px-1 py-0.5 text-center font-mono text-[8px]">
              {pageTakeKeys.length} takes
            </td>
            {rows.map((row) => (
              <td
                key={row.character}
                className="border border-[#aaa] px-1 py-0.5 text-center font-mono text-[9px]"
              >
                {pageAppearances(row)}
              </td>
            ))}
            <td className="border border-[#aaa] px-1 py-0.5 text-center font-mono text-[9px]">
              {Array.from(pageTakeTotals.values()).reduce((sum, value) => sum + value, 0)}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );

  return (
    <div className="mr2-font flex min-h-0 flex-1 flex-col bg-[#d4d0c8] text-[#111]">
      <style>{`
        @media print {
          @page { size: ${printSize === "a3" ? "A3" : "A4"} landscape; margin: 6mm; }
          .graph-print-root { overflow: visible !important; background: #fff !important; }
          .graph-print-root table { width: 100% !important; table-layout: fixed; }
          .graph-print-root th, .graph-print-root td { font-size: 7px !important; }
          .graph-print-root .graph-print-hide { display: none !important; }
        }
      `}</style>
      <div
        data-print-hidden="true"
        className="flex h-7 shrink-0 flex-wrap items-center gap-2 border-b border-[#8c8c88] bg-[#ece9e4] px-2 text-[11px]"
      >
        <button
          type="button"
          className="hover:underline"
          onClick={() => setConfigOpen((value) => !value)}
        >
          Gestionar Gráficos
        </button>
        <span className="text-[#8c8c88]">|</span>
        <button type="button" className="hover:underline" onClick={() => window.print()}>
          Imprimir
        </button>
        <span className="text-[#8c8c88]">|</span>
        <button type="button" className="hover:underline" onClick={() => setCastOpen((value) => !value)}>
          Bases de Datos
        </button>
        <span className="text-[#8c8c88]">|</span>
        <button type="button" className="hover:underline" onClick={() => setReport("colors")}>
          Recuento
        </button>
        <span className="text-[#8c8c88]">|</span>
        <button
          type="button"
          className="text-[#9b2c2c] hover:underline"
          onClick={() => {
            if (
              window.confirm(
                "¿Limpiar todos los colores de El Gráfico? Se desasignarán personajes y celdas.",
              )
            ) {
              clearAllChartColors();
              notify("Colores de El Gráfico limpiados");
            }
          }}
          title="Quitar todos los colores de convocatoria del proyecto"
        >
          Limpiar colores
        </button>
        <span className="text-[#8c8c88]">|</span>
        <div className="flex overflow-hidden border border-[#8c8c88] text-[9px]">
          {(
            [
              ["horizontal", "Horizontal"],
              ["vertical", "Vertical"],
              ["cast", "Cast"],
            ] as const
          ).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              onClick={() => setViewMode(mode)}
              className={cx(
                "px-1.5 py-0.5",
                viewMode === mode ? "bg-white font-semibold text-[#111]" : "bg-[#e3e0da] text-[#444] hover:bg-white",
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <label className="ml-1 flex items-center gap-1 text-[9px] text-[#555]">
          Papel
          <select
            value={printSize}
            onChange={(event) => setPrintSize(event.target.value as PrintSize)}
            className="mr2-input h-5 text-[9px]"
          >
            {PRINT_SIZES.map((size) => (
              <option key={size.id} value={size.id}>
                {size.label}
              </option>
            ))}
          </select>
        </label>
        <span className="ml-auto font-mono text-[10px] text-[#555]">
          {formatNumber(rows.length)} personajes · {takeKeys.length} takes
        </span>
      </div>

      {configOpen ? (
        <div
          data-print-hidden="true"
          className="flex flex-wrap items-center gap-3 border-b border-[#8c8c88] bg-[#f4f2ee] px-3 py-1.5 text-[11px]"
        >
          {[
            [showZero, () => setShowZero((value) => !value), "Mostrar personajes con 0 líneas"],
            [onlyWithTakes, () => setOnlyWithTakes((value) => !value), "No mostrar personajes sin líneas"],
            [withoutActor, () => setWithoutActor((value) => !value), "Mostrar solo personajes sin actor"],
          ].map(([value, toggle, label]) => (
            <label key={String(label)} className="flex items-center gap-1.5">
              <input type="checkbox" checked={Boolean(value)} onChange={toggle as () => void} />
              <span>{label as string}</span>
            </label>
          ))}
          <span className="ml-auto text-[#555]">Líneas por página: {linesPerPage}</span>
          <button
            type="button"
            className="border border-[#777] bg-[#e3e0da] px-2 py-0.5 hover:brightness-105"
            onClick={() => {
              refresh();
              notify("El Gráfico se ha recalculado desde el guion");
            }}
          >
            Actualizar todos
          </button>
        </div>
      ) : null}

      <div className="flex shrink-0 items-center gap-2 bg-[#008000] px-2 py-1 text-white">
        <span className="text-[12px] font-bold tracking-tight">EL GRAFICO · {snapshot.title}</span>
        <span className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden pl-2">
          {rows.slice(0, 18).map((row) => (
            <button
              key={row.character}
              type="button"
              title={`${row.character} · ${getColorLabel(row.color, colorLabels)}`}
              onClick={() => applyRowColor(row.character)}
              className="h-3 w-4 shrink-0 border border-black/40"
              style={{ background: row.color ?? "transparent" }}
            />
          ))}
        </span>
        <span className="font-mono text-[10px] text-white/85">
          Pág {activePage + 1}/{pageCount}
        </span>
      </div>

      {viewMode !== "cast" ? (
        <div
          data-print-hidden="true"
          className="flex shrink-0 flex-wrap items-center gap-2 border-b border-[#8c8c88] bg-[#e3e0da] px-2 py-1 text-[10px]"
        >
          <span className="font-semibold">Takes</span>
          <button
            type="button"
            className="border border-[#777] bg-[#f4f2ee] px-1.5 py-0.5 hover:bg-white disabled:opacity-40"
            onClick={() => setTakePage((page) => Math.max(0, page - 1))}
            disabled={activeTakePage <= 0}
          >
            ‹
          </button>
          <span className="font-mono text-[10px]">
            TAKES {takeRangeLabel} · {pageTakeKeys.length}/{takeKeys.length}
            {rollLabel}
          </span>
          <button
            type="button"
            className="border border-[#777] bg-[#f4f2ee] px-1.5 py-0.5 hover:bg-white disabled:opacity-40"
            onClick={() => setTakePage((page) => Math.min(takePageCount - 1, page + 1))}
            disabled={activeTakePage >= takePageCount - 1}
          >
            ›
          </button>
          <span className="ml-auto font-mono text-[9px] text-[#555]">
            Página de takes {activeTakePage + 1}/{takePageCount} · {TAKES_PER_PAGE} takes/página
          </span>
        </div>
      ) : null}

      <div data-print-hidden="true">
        <ColorPaletteBar
        selectedHex={selectedColorHex}
        eraseMode={eraseMode}
        onSelectColor={(hex) => {
          setSelectedColorHex(hex);
          setEraseMode(false);
          setClearMode(false);
          setPaintMode("color");
        }}
        onErase={() => {
          setSelectedColorHex("");
          setEraseMode(true);
          setPaintMode("color");
        }}
        counts={colorCounts}
        usedColors={usedColors}
        labels={colorLabels}
        onLabelChange={setColorLabel}
        paintMode={paintMode}
        onPaintMode={setPaintMode}
          variant="classic"
          hint="Clic en ● de la fila aplica o quita el color · arrastra sobre las celdas para pintar o borrar · clic derecho borra una celda."
        />
      </div>

      <div
        data-print-hidden="true"
        className={cx(
          "shrink-0 items-end gap-1 border-b border-[#8c8c88] bg-[#d4d0c8] px-2 pt-1.5 text-[11px]",
          viewMode === "cast" ? "hidden" : "flex",
        )}
      >
        <button
          type="button"
          onClick={() => setTab("personajes")}
          className={cx(
            "border border-b-0 border-[#8c8c88] px-2 py-1",
            tab === "personajes" ? "bg-white font-semibold" : "bg-[#c4c0b8] hover:bg-[#dcd8d0]",
          )}
        >
          Personajes
        </button>
        {Array.from({ length: pageCount }, (_, index) => (
          <button
            key={index}
            type="button"
            onClick={() => setTab(index)}
            className={cx(
              "border border-b-0 border-[#8c8c88] px-2 py-1 font-mono",
              tab === index ? "bg-white font-semibold" : "bg-[#c4c0b8] hover:bg-[#dcd8d0]",
            )}
          >
            Pág{index + 1}
          </button>
        ))}
        <div className="ml-auto flex items-center gap-1 pb-1">
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Filtrar personaje / actor…"
            className="mr2-input h-6 w-[170px] text-[11px]"
          />
          <button
            type="button"
            className="border border-[#777] bg-[#e3e0da] px-2 py-0.5 hover:brightness-105"
            onClick={() => {
              refresh();
              notify("El Gráfico se ha recalculado");
            }}
          >
            Actualizar todos
          </button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-white">
          {viewMode === "cast" ? (
            renderCastView()
          ) : viewMode === "vertical" ? (
            renderVerticalView()
          ) : tab === "personajes" ? (
            <div className="min-h-0 flex-1 overflow-auto">
              <table className="min-w-[680px] border-collapse text-[12px]">
                <thead className="sticky top-0 z-10 bg-[#3b3b3b] text-white">
                  <tr>
                    {(
                      [
                        ["Personaje", "w-[170px] text-left"],
                        ["Total", "w-[60px] text-center"],
                        ["Actor", "w-[180px] text-left"],
                        ["BD", "w-[52px] text-center"],
                        ["Color", "w-[80px] text-center"],
                        ["Forzar", "w-[60px] text-center"],
                        ["Pos.", "w-[58px] text-center"],
                      ] as const
                    ).map(([label, sizing]) => (
                      <th
                        key={label}
                        className={cx("border border-[#777] px-2 py-1 font-semibold", sizing)}
                      >
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, index) => (
                    <tr key={row.character} className={index % 2 ? "bg-[#f3f1ed]" : "bg-white"}>
                      <td className="border border-[#b8b4ac] px-2 py-0.5 font-semibold">{row.character}</td>
                      <td className="border border-[#b8b4ac] px-2 py-0.5 text-center font-mono">{row.total}</td>
                      <td className="border border-[#b8b4ac] px-1 py-0.5">
                        <input
                          value={row.actor}
                          onChange={(event) => setCastMember(row.character, event.target.value)}
                          placeholder="Sin actor"
                          className="h-5 w-full min-w-[110px] border border-transparent bg-transparent px-1 text-[11px] hover:border-[#a8a49c] focus:border-[#2f6fc4] focus:bg-white focus:outline-none"
                        />
                      </td>
                      <td className="border border-[#b8b4ac] p-0 text-center">
                        <button
                          type="button"
                          className="m-auto block bg-black px-2 py-0.5 font-mono text-[9px] font-bold text-white hover:bg-[#333]"
                          title="Abrir la base de datos de personajes"
                          onClick={() => setCastOpen(true)}
                        >
                          BD
                        </button>
                      </td>
                      <td className="border border-[#b8b4ac] p-0 text-center">
                        <button
                          type="button"
                          title={`Color de ${row.character}`}
                          onClick={() => applyRowColor(row.character)}
                          className="m-auto block h-5 w-16 border border-[#555]"
                          style={{ background: row.color ?? "transparent" }}
                        />
                      </td>
                      <td className="border border-[#b8b4ac] p-0 text-center">
                        <input
                          type="checkbox"
                          checked={forced.has(row.character)}
                          onChange={(event) => {
                            setForced((current) => {
                              const next = new Set(current);
                              if (event.target.checked) next.add(row.character);
                              else next.delete(row.character);
                              return next;
                            });
                          }}
                        />
                      </td>
                      <td className="border border-[#b8b4ac] p-0 text-center">
                        <input
                          type="number"
                          min={1}
                          value={order[row.character] ?? index + 1}
                          onChange={(event) => {
                            const value = Number(event.target.value);
                            setOrder((current) => ({ ...current, [row.character]: value }));
                          }}
                          className="h-5 w-12 border border-transparent bg-transparent text-center font-mono text-[11px] hover:border-[#a8a49c] focus:border-[#2f6fc4] focus:bg-white focus:outline-none"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="graph-print-root min-h-0 flex-1 overflow-auto">
              <table className="w-full table-fixed border-collapse text-[10px]">
                <thead className="sticky top-0 z-20 bg-[#e8e6e2]">
                  <tr>
                    <th className="sticky left-0 z-30 w-[170px] border border-[#999] bg-[#dedad4] px-2 py-1 text-left">
                      Personaje
                    </th>
                    <th className="w-[46px] border border-[#999] bg-[#dedad4] px-1 py-1 text-center font-mono text-[8px]">
                      Pel.
                    </th>
                    <th className="w-[46px] border border-[#999] bg-[#dedad4] px-1 py-1 text-center font-mono text-[8px]">
                      Pág.
                    </th>
                    {pageTakeKeys.map((key) => (
                      <th
                        key={key}
                        className={cx(
                          "border border-[#aaa] px-0 py-0.5 text-center font-mono text-[8px] leading-none",
                          revisionKeys.has(key) ? "bg-[#f6d9ff] text-[#7b4fb5]" : "bg-[#efede9] text-[#444]",
                        )}
                        title={`TAKE ${key} · ${pageTakeTotals.get(key) ?? 0} personajes`}
                      >
                        {key}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((row) => (
                    <tr key={row.character} className="h-[15px]">
                      <th className="sticky left-0 z-10 w-[170px] border border-[#999] bg-[#f6f4f0] px-1.5 py-0 text-left text-[10px] font-semibold">
                        <button
                          type="button"
                          onClick={() => applyRowColor(row.character)}
                          title={
                            eraseMode
                              ? `Quitar el color de ${row.character}`
                              : selectedColorHex
                                ? `Aplicar ${getColorLabel(selectedColorHex, colorLabels)} a ${row.character}`
                                : "Selecciona un color en la paleta para pintar la fila"
                          }
                          className={cx(
                            "mr-1 inline-block h-2.5 w-3.5 border align-middle hover:scale-110",
                            row.color ? "border-black/30" : "border-dashed border-[#888]",
                          )}
                          style={{ background: row.color ?? "transparent" }}
                        />
                        {row.character}
                        <span className="ml-1 font-mono text-[9px] font-normal text-[#666]">({row.total})</span>
                      </th>
                      <td
                        className="border border-[#b8b4ac] px-1 py-0 text-center font-mono text-[9px]"
                        title="Apariciones totales en la película"
                      >
                        {row.appearances}
                      </td>
                      <td
                        className="border border-[#b8b4ac] px-1 py-0 text-center font-mono text-[9px]"
                        title="Apariciones en la página actual"
                      >
                        {pageAppearances(row)}
                      </td>
                      {pageTakeKeys.map((key) => (
                        <td key={key} className="border border-[#c9c5bd] p-0">
                          {renderCell(row, key)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
                <tfoot className="sticky bottom-0 z-20 bg-[#efede9]">
                  <tr>
                    <th className="sticky left-0 z-10 w-[170px] border border-[#999] bg-[#dedad4] px-1.5 py-0.5 text-left text-[9px]">
                      TOTALES
                    </th>
                    <th className="border border-[#aaa] px-0 py-0.5 text-center font-mono text-[7px]">
                      {rows.reduce((sum, row) => sum + row.appearances, 0)}
                    </th>
                    <th className="border border-[#aaa] px-0 py-0.5 text-center font-mono text-[7px]">
                      {rows.reduce((sum, row) => sum + pageAppearances(row), 0)}
                    </th>
                    {pageTakeKeys.map((key) => (
                      <th key={key} className="border border-[#aaa] px-0 py-0.5 text-center font-mono text-[7px]">
                        {pageTakeTotals.get(key) ?? 0}
                      </th>
                    ))}
                  </tr>
                </tfoot>
              </table>
            </div>
          )}

          <div
            data-print-hidden="true"
            className="flex shrink-0 flex-wrap items-center gap-1 border-t border-[#8c8c88] bg-[#d4d0c8] px-2 py-1 text-[11px]"
          >
            <span className="font-semibold">Marca:</span>
            {markOptions.map((mark) => (
              <button
                key={mark.value}
                type="button"
                onClick={() => {
                  setSelectedMark(mark.value);
                  setClearMode(false);
                }}
                className={cx(
                  "min-w-[26px] border px-1.5 py-0.5 font-mono text-[10px]",
                  selectedMark === mark.value && !clearMode
                    ? "border-[#222] bg-white font-bold"
                    : "border-[#8c8c88] bg-[#e3e0da] hover:bg-white",
                )}
              >
                {mark.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setClearMode(true)}
              className={cx(
                "border px-1.5 py-0.5 text-[10px]",
                clearMode ? "border-[#222] bg-white font-bold" : "border-[#8c8c88] bg-[#e3e0da] hover:bg-white",
              )}
            >
              Ninguno
            </button>
            <span className="ml-auto text-[10px] text-[#444]">
              {paintMode === "color"
                ? "Modo celdas: clic pinta el color · clic derecho lo borra"
                : "Clic aplica la marca · clic derecho limpia"}
            </span>
          </div>
        </div>

        {castOpen ? (
          <aside
            data-print-hidden="true"
            className="flex w-[270px] shrink-0 flex-col border-l border-[#8c8c88] bg-[#f4f2ee]"
          >
            <div className="flex items-center gap-2 border-b border-[#8c8c88] bg-[#3b3b3b] px-2 py-1 text-white">
              <Icon name="users" size={12} />
              <span className="text-[11px] font-semibold">Base de Datos · Personajes</span>
              <button
                type="button"
                className="ml-auto px-1 text-[11px] hover:text-[#ffcf4a]"
                onClick={() => setCastOpen(false)}
              >
                ✕
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-2">
              {snapshot.characters.map((member) => (
                <div key={member.character} className="mb-1 border border-[#b8b4ac] bg-white p-1.5">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      title={`Color de ${member.character}`}
                      className="h-3 w-5 border border-[#555]"
                      style={{ background: member.color ?? "transparent" }}
                      onClick={() => applyRowColor(member.character)}
                    />
                    <span className="truncate text-[11px] font-semibold">{member.character}</span>
                    <span className="ml-auto font-mono text-[10px] text-[#555]">{member.takes} tk</span>
                  </div>
                  <input
                    value={member.actor}
                    onChange={(event) => setCastMember(member.character, event.target.value)}
                    placeholder="Actor…"
                    className="mt-1 h-5 w-full border border-[#a8a49c] bg-white px-1 text-[11px] focus:border-[#2f6fc4] focus:outline-none"
                  />
                </div>
              ))}
            </div>
            <div className="border-t border-[#8c8c88] p-2">
              <SeriesCastControls variant="classic" />
            </div>
          </aside>
        ) : null}
      </div>

      {report ? (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/45 p-6">
          <div className="flex max-h-[85vh] w-[780px] max-w-full flex-col border-2 border-[#555] bg-[#e8e6e2] shadow-2xl">
            <div className="flex items-center gap-2 bg-[#d4d0c8] px-2 py-1">
              <span className="text-[11px] font-semibold">Recuento de takes</span>
              {(
                [
                  ["colors", "Por colores"],
                  ["characters", "Por personaje"],
                  ["actors", "Por actor"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setReport(id)}
                  className={cx(
                    "border px-2 py-0.5 text-[10px]",
                    report === id ? "border-[#222] bg-white font-semibold" : "border-[#8c8c88] bg-[#e3e0da]",
                  )}
                >
                  {label}
                </button>
              ))}
              <button
                type="button"
                className="ml-auto border border-[#777] bg-[#e3e0da] px-2 py-0.5 text-[10px] hover:bg-white"
                onClick={() => setReport(null)}
              >
                Cerrar
              </button>
            </div>
            <pre className="min-h-0 flex-1 overflow-auto whitespace-pre-wrap bg-white p-4 font-mono text-[11px] leading-relaxed text-[#111]">
              {reportText}
            </pre>
            <div className="flex justify-end gap-2 border-t border-[#8c8c88] p-2">
              <button
                type="button"
                className="border border-[#777] bg-[#e3e0da] px-3 py-1 text-[11px] hover:bg-white"
                onClick={() => {
                  void navigator.clipboard.writeText(reportText).then(
                    () => notify("Recuento copiado al portapapeles"),
                    () => notify("No se pudo acceder al portapapeles"),
                  );
                }}
              >
                Copiar
              </button>
              <button
                type="button"
                className="border border-[#777] bg-[#e3e0da] px-3 py-1 text-[11px] hover:bg-white"
                onClick={() => window.print()}
              >
                Imprimir
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
