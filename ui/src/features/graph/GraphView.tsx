import { useMemo, useState } from "react";
import { Icon } from "../../components/Icons";
import { SeriesCastControls } from "../../components/SeriesCastControls";
import { useStudio } from "../../state/StudioContext";
import { downloadText, slug, toCsv } from "../../lib/download";
import {
  chartCellColor,
  chartColorMeta,
  effectiveChartColor,
  getColorLabel,
  getContrastTextColor,
} from "../../constants/chartColors";
import { formatNumber } from "../../lib/format";
import { ClassicGraphView } from "./ClassicGraphView";
import { ColorPaletteBar } from "./ColorPaletteBar";
import { useCellPainter } from "./useCellPainter";
import type { GraphMark, GraphRow, LayoutMode } from "../../types";

export function GraphView({ layout = "estudio" }: { layout?: LayoutMode }) {
  if (layout === "clasica") return <ClassicGraphView />;
  return <GraphViewStudio />;
}

const marks: Array<{ value: GraphMark; label: string; tone: string }> = [
  { value: "X", label: "Intervención", tone: "text-ink" },
  { value: "ST", label: "Soundtrack", tone: "text-info" },
  { value: "VO", label: "Versión original", tone: "text-warning" },
  { value: "R", label: "Repica", tone: "text-revision" },
  { value: "S", label: "Subtitula", tone: "text-ink-2" },
  { value: "O", label: "Otra marca", tone: "text-success" },
];

function GraphViewStudio() {
  const {
    snapshot,
    applyMark,
    setCastMember,
    setCharacterColor,
    setCellColor,
    colorLabels,
    setColorLabel,
    clearAllChartColors,
    notify,
    refresh,
  } = useStudio();
  const [query, setQuery] = useState("");
  const [takePage, setTakePage] = useState(0);
  const [selectedMark, setSelectedMark] = useState<GraphMark>("X");
  const [selectedColorHex, setSelectedColorHex] = useState("");
  const [eraseMode, setEraseMode] = useState(false);
  const [paintMode, setPaintMode] = useState<"mark" | "color">("mark");
  const [onlyWithTakes, setOnlyWithTakes] = useState(false);
  const [withoutActor, setWithoutActor] = useState(false);
  const [withRevision, setWithRevision] = useState(false);
  const [castOpen, setCastOpen] = useState(false);

  const revisionKeys = useMemo(
    () => new Set(snapshot.takes.filter((take) => take.state === "revision").map((take) => take.key)),
    [snapshot.takes],
  );

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return snapshot.graph.rows.filter((row) => {
      if (needle && !row.character.toLowerCase().includes(needle) && !row.actor.toLowerCase().includes(needle)) {
        return false;
      }
      if (onlyWithTakes && row.total === 0) return false;
      if (withoutActor && row.actor.trim()) return false;
      if (withRevision && !Object.keys(row.marks).some((key) => revisionKeys.has(key))) return false;
      return true;
    });
  }, [snapshot.graph.rows, query, onlyWithTakes, withoutActor, withRevision, revisionKeys]);

  const visibleTakeKeys = useMemo(() => {
    const used = new Set<string>();
    for (const row of rows) for (const key of Object.keys(row.marks)) used.add(key);
    return snapshot.graph.takeKeys.filter((key) => used.has(key));
  }, [rows, snapshot.graph.takeKeys]);

  const takePageCount = Math.max(1, Math.ceil(visibleTakeKeys.length / 50));
  const activeTakePage = Math.min(takePage, takePageCount - 1);
  const pagedTakeKeys = visibleTakeKeys.slice(
    activeTakePage * 50,
    (activeTakePage + 1) * 50,
  );
  const pageAppearances = (row: GraphRow) =>
    pagedTakeKeys.filter((key) => row.marks[key] !== undefined).length;

  const takeTotals = useMemo(
    () =>
      pagedTakeKeys.map(
        (key) => rows.filter((row) => row.marks[key] !== undefined).length,
      ),
    [rows, pagedTakeKeys],
  );

  const colorCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const row of rows) {
      for (const key of visibleTakeKeys) {
        if (row.marks[key] === undefined) continue;
        const color = effectiveChartColor(row.color, row.cellColors?.[key]);
        if (!color) continue;
        counts[color] = (counts[color] ?? 0) + 1;
      }
    }
    return counts;
  }, [rows, visibleTakeKeys]);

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

  const painter = useCellPainter({
    paintMode,
    selectedMark,
    selectedColorHex,
    eraseMode,
    applyMark,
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

  const exportCsv = () => {
    const header = ["Personaje", "Actor", "Color", "Leyenda", "Total", "Apariciones", ...visibleTakeKeys];
    const body = rows.map((row) => [
      row.character,
      row.actor || "Sin asignar",
      row.color ?? "",
      getColorLabel(row.color, colorLabels),
      row.total,
      row.appearances,
      ...visibleTakeKeys.map((key) => row.marks[key] ?? ""),
    ]);
    const footer = [
      "TOTALES",
      "",
      "",
      "",
      "",
      "",
      ...visibleTakeKeys.map(
        (key) => rows.filter((row) => row.marks[key] !== undefined).length,
      ),
    ];
    downloadText(
      `${slug(snapshot.title)} GRAFICO.csv`,
      toCsv([header, ...body, footer]),
      "text/csv;charset=utf-8",
    );
    notify(`El Gráfico exportado · ${rows.length} personajes`);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-line bg-surface-1 px-3 py-2">
        <div className="mr-1 flex items-center gap-2">
          <Icon name="graph" size={15} className="text-brass" />
          <div>
            <div className="pt-label">El Gráfico</div>
            <div className="text-[11px] text-ink-2">Matriz personaje × take</div>
          </div>
        </div>

        <div className="ml-2 flex items-center gap-1 rounded-md border border-line bg-surface-2 p-0.5">
          {marks.map((mark) => (
            <button
              key={mark.value}
              type="button"
              onClick={() => setSelectedMark(mark.value)}
              className={[
                "rounded px-2 py-1 font-mono text-[10px] transition-colors",
                selectedMark === mark.value ? "bg-surface-4 text-brass" : "text-ink-3 hover:text-ink-2",
              ].join(" ")}
              title={mark.label}
            >
              {mark.value}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 rounded-md border border-line bg-surface-2 px-1 py-0.5 text-[9px] text-ink-3">
          <button
            type="button"
            className="rounded px-1 hover:bg-surface-3 disabled:opacity-30"
            onClick={() => setTakePage((page) => Math.max(0, page - 1))}
            disabled={activeTakePage <= 0}
            title="Página de takes anterior"
          >
            ‹
          </button>
          <span className="font-mono">
            Takes {pagedTakeKeys[0] ?? "—"}–{pagedTakeKeys[pagedTakeKeys.length - 1] ?? "—"} ·{" "}
            {activeTakePage + 1}/{takePageCount}
          </span>
          <button
            type="button"
            className="rounded px-1 hover:bg-surface-3 disabled:opacity-30"
            onClick={() => setTakePage((page) => Math.min(takePageCount - 1, page + 1))}
            disabled={activeTakePage >= takePageCount - 1}
            title="Página de takes siguiente"
          >
            ›
          </button>
        </div>

        <div className="ml-auto flex items-center gap-1.5">
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Filtrar personaje o actor…"
            className="pt-field h-7 w-[190px]"
          />
          <button type="button" className="pt-button h-7 px-2" onClick={refresh}>
            <Icon name="refresh" size={12} />
            Actualizar
          </button>
          <button type="button" className="pt-button h-7 px-2" onClick={exportCsv}>
            <Icon name="download" size={12} />
            CSV
          </button>
          <button
            type="button"
            className="pt-button h-7 px-2 text-danger"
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
            <Icon name="close" size={11} />
            Limpiar colores
          </button>
          <button type="button" className="pt-button h-7 px-2" onClick={() => setCastOpen((value) => !value)}>
            <Icon name="users" size={12} />
            Cast
          </button>
        </div>
      </div>

      <ColorPaletteBar
        selectedHex={selectedColorHex}
        eraseMode={eraseMode}
        onSelectColor={(hex) => {
          setSelectedColorHex(hex);
          setEraseMode(false);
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
        variant="studio"
        hint="Clic en ● de la fila aplica o quita el color · arrastra sobre las celdas para pintar o borrar · clic derecho borra una celda."
      />

      <div className="flex flex-wrap items-center gap-2 border-b border-line bg-surface-1/70 px-3 py-1.5 text-[10px] text-ink-3">
        {[
          [onlyWithTakes, setOnlyWithTakes, "Solo con takes"],
          [withoutActor, setWithoutActor, "Sin actor"],
          [withRevision, setWithRevision, "Con revisión"],
        ].map(([value, setter, label]) => (
          <button
            key={String(label)}
            type="button"
            onClick={() => (setter as (value: boolean) => void)(!(value as boolean))}
            className={[
              "rounded border px-1.5 py-0.5 transition-colors",
              value ? "border-brass/35 bg-brass/10 text-brass" : "border-line text-ink-3 hover:text-ink-2",
            ].join(" ")}
          >
            {label as string}
          </button>
        ))}
        <span className="flex items-center gap-1">
          <span className="h-2 w-2 rounded-sm bg-take" /> take normal
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2 w-2 rounded-sm bg-revision" /> revisión
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2 w-2 rounded-sm bg-warning" /> sin TC / pendiente
        </span>
        <span className="ml-auto font-mono">
          {snapshot.settings.graphLines} líneas / página · TotTk ↓
        </span>
      </div>

      <div className="flex min-h-0 flex-1 overflow-hidden p-3">
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 overflow-auto rounded-md border border-line bg-surface-1">
            <table className="w-max min-w-full border-collapse text-[10px]">
              <thead className="sticky top-0 z-20 bg-surface-2">
                <tr>
                  <th className="sticky left-0 z-30 min-w-[200px] border-b border-r border-line bg-surface-2 px-3 py-2 text-left font-medium text-ink-2">
                    Personaje / actor
                  </th>
                  <th className="border-b border-line px-2 py-2 text-center font-mono font-medium text-brass">Tot</th>
                  <th className="border-b border-line px-2 py-2 text-center font-mono font-medium text-ink-3" title="Apariciones en toda la película">Pel.</th>
                  <th className="border-b border-line px-2 py-2 text-center font-mono font-medium text-ink-3" title="Apariciones en la página actual">Pág.</th>
                  {pagedTakeKeys.map((key, index) => {
                    const take = snapshot.takes.find((item) => item.key === key);
                    return (
                      <th
                        key={key}
                        className={[
                          "min-w-[40px] border-b border-l border-line px-1 py-1.5 text-center font-mono font-medium",
                          take?.state === "revision" ? "text-revision" : "text-ink-3",
                          take?.state === "missing-tc" ? "bg-warning/5" : "",
                        ].join(" ")}
                        title={take ? `${key} · ${take.tc || "sin TC"} · ${take.characters.join(", ")}` : key}
                      >
                        <div>{key}</div>
                        <div className="text-[8px] font-normal text-ink-3/70">
                          {takeTotals[index] ?? 0}
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.character} className="group border-b border-line/70 last:border-0 hover:bg-surface-2">
                    <th className="sticky left-0 z-10 border-r border-line bg-surface-1 px-3 py-1.5 text-left group-hover:bg-surface-2">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => applyRowColor(row.character)}
                          title={
                            eraseMode
                              ? `Quitar el color de ${row.character}`
                              : selectedColorHex
                                ? `Aplicar ${getColorLabel(selectedColorHex, colorLabels)} a toda la fila`
                                : "Selecciona un color en la paleta para pintar la fila"
                          }
                          aria-label={`Color de ${row.character}`}
                          className={[
                            "h-3.5 w-3.5 shrink-0 rounded-full border transition-transform hover:scale-110",
                            row.color ? "border-black/30" : "border-dashed border-ink-3/60",
                          ].join(" ")}
                          style={{ background: row.color ?? "transparent" }}
                        />
                        <span className="font-medium text-ink">{row.character}</span>
                        <span className="text-[9px] font-normal text-ink-3">{row.actor || "sin actor"}</span>
                      </div>
                    </th>
                    <td className="px-2 py-1.5 text-center font-mono text-brass">{row.total}</td>
                    <td className="px-2 py-1.5 text-center font-mono text-ink-3">{row.appearances}</td>
                    <td className="px-2 py-1.5 text-center font-mono text-ink-3">{pageAppearances(row)}</td>
                    {pagedTakeKeys.map((key) => {
                      const mark = row.marks[key];
                      const hasIntervention = mark !== undefined;
                      const cellColor = row.cellColors?.[key] ?? null;
                      const effectiveColor = chartCellColor(
                        row.color,
                        cellColor,
                        hasIntervention,
                      );
                      const colorLabel = effectiveColor
                        ? getColorLabel(effectiveColor, colorLabels)
                        : "Sin asignar / Pendientes de convocatoria";
                      const meta = chartColorMeta(effectiveColor);
                      return (
                        <td key={key} className="border-l border-line/60 p-0 text-center">
                          <button
                            type="button"
                            aria-label={`${row.character} · take ${key} · ${mark ?? "sin marca"} · ${colorLabel}`}
                            onPointerDown={(event) => painter.onPointerDown(row.character, key, event)}
                            onPointerEnter={() => painter.onPointerEnter(row.character, key)}
                            onKeyDown={(event) => painter.onKeyDown(row.character, key, event)}
                            onContextMenu={(event) => {
                              event.preventDefault();
                              if (paintMode === "color") {
                                setCellColor(row.character, key, null);
                              } else {
                                applyMark(row.character, key, null);
                              }
                            }}
                            className={[
                              "flex h-7 w-full touch-none select-none items-center justify-center font-mono transition-colors",
                              effectiveColor
                                ? "hover:brightness-110"
                                : hasIntervention
                                  ? "text-ink hover:bg-surface-3"
                                  : "text-ink-3/25 hover:bg-surface-3",
                            ].join(" ")}
                            style={
                              effectiveColor
                                ? {
                                    background: effectiveColor,
                                    color: meta?.textHex ?? getContrastTextColor(effectiveColor),
                                  }
                                : undefined
                            }
                            title={`${row.character} × ${key} · ${mark ?? "sin marca"} · ${colorLabel} · ${
                              paintMode === "color"
                                ? "arrastra para pintar, clic derecho borra"
                                : `arrastra para marcar ${selectedMark}, clic derecho limpia`
                            }`}
                          >
                            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded px-1">
                              {mark ?? (effectiveColor ? "" : "·")}
                            </span>
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
              <tfoot className="sticky bottom-0 z-20 bg-surface-2">
                <tr>
                  <td className="sticky left-0 z-10 border-r border-t border-line bg-surface-2 px-3 py-1.5 text-[9px] font-semibold uppercase tracking-[0.1em] text-ink-3">
                    Totales por take
                  </td>
                  <td className="border-t border-line px-2 py-1.5 text-center font-mono text-brass">
                    {rows.reduce((sum, row) => sum + row.total, 0)}
                  </td>
                  <td className="border-t border-line px-2 py-1.5 text-center font-mono text-ink-3">
                    {rows.reduce((sum, row) => sum + row.appearances, 0)}
                  </td>
                  <td className="border-t border-line px-2 py-1.5 text-center font-mono text-ink-3">
                    {rows.reduce((sum, row) => sum + pageAppearances(row), 0)}
                  </td>
                  {takeTotals.map((total, index) => (
                    <td
                      key={pagedTakeKeys[index]}
                      className="border-l border-t border-line px-1 py-1.5 text-center font-mono text-ink-3"
                    >
                      {total}
                    </td>
                  ))}
                </tr>
              </tfoot>
            </table>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-3 text-[10px] text-ink-3">
            <span className="text-ink-2">
              {paintMode === "color" ? "Color seleccionado:" : "Marca seleccionada:"}
            </span>
            <span
              className="rounded px-1.5 py-0.5 font-mono"
              style={
                paintMode === "color" && selectedColorHex && !eraseMode
                  ? {
                      background: selectedColorHex,
                      color: getContrastTextColor(selectedColorHex),
                    }
                  : undefined
              }
            >
              {paintMode === "color"
                ? eraseMode
                  ? "Goma de borrar"
                  : getColorLabel(selectedColorHex, colorLabels)
                : selectedMark}
            </span>
            <span>
              {paintMode === "color"
                ? "Arrastra para pintar o borrar celdas · clic derecho borra una · ● de la fila aplica o quita el color."
                : "Arrastra para aplicar la marca · clic derecho limpia la celda."}
            </span>
            <span className="ml-auto">{formatNumber(rows.length)} personajes · {visibleTakeKeys.length} takes</span>
          </div>
        </div>

        {castOpen ? (
          <aside className="ml-2 flex w-[280px] shrink-0 flex-col rounded-md border border-line bg-surface-1">
            <div className="flex items-center gap-2 border-b border-line px-3 py-2">
              <Icon name="users" size={13} className="text-brass" />
              <span className="text-[11px] font-medium text-ink">Cast</span>
              <span className="ml-auto text-[9px] text-ink-3">{snapshot.characters.length} personajes</span>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-2">
              {snapshot.characters.map((member) => (
                <div key={member.character} className="mb-1.5 rounded border border-line bg-surface-2 p-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={[
                        "h-2 w-2 rounded-full border",
                        member.color ? "border-black/25" : "border-dashed border-ink-3/60",
                      ].join(" ")}
                      style={{ background: member.color ?? "transparent" }}
                    />
                    <span className="text-[10px] font-medium text-ink">{member.character}</span>
                    <span className="ml-auto font-mono text-[9px] text-brass">{member.takes} tk</span>
                  </div>
                  <input
                    value={member.actor}
                    onChange={(event) => setCastMember(member.character, event.target.value)}
                    placeholder="Actor…"
                    className="pt-field mt-1.5 h-6 w-full text-[10px]"
                  />
                </div>
              ))}
            </div>
            <div className="border-t border-line p-2">
              <SeriesCastControls />
            </div>
          </aside>
        ) : null}
      </div>
    </div>
  );
}
