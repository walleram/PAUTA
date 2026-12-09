import { useMemo, useState } from "react";
import { Icon } from "../../components/Icons";
import { useStudio } from "../../state/StudioContext";
import { cx, formatNumber } from "../../lib/format";
import type { GraphMark, GraphRow } from "../../types";

/** Paleta fija heredada de MR2: colores vivos para las barras del gráfico. */
const MR2_COLORS = [
  "#0000ff",
  "#ff0000",
  "#ffff00",
  "#00b050",
  "#ff8000",
  "#00b0f0",
  "#ff00ff",
  "#7030a0",
  "#008000",
  "#800000",
  "#008080",
  "#000080",
  "#808000",
  "#c0c0c0",
  "#ff99cc",
  "#993300",
  "#3366ff",
  "#cc0000",
  "#99cc00",
  "#ffcc00",
  "#cc99ff",
  "#00cccc",
  "#666666",
  "#111111",
];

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

function isLightColor(color: string): boolean {
  if (!color.startsWith("#") || color.length !== 7) return false;
  const r = Number.parseInt(color.slice(1, 3), 16);
  const g = Number.parseInt(color.slice(3, 5), 16);
  const b = Number.parseInt(color.slice(5, 7), 16);
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) return false;
  return (r * 299 + g * 587 + b * 114) / 1000 > 150;
}

function takesOf(row: GraphRow, takeKeys: string[]): string[] {
  return takeKeys.filter((key) => row.marks[key] !== undefined);
}

export function ClassicGraphView() {
  const {
    snapshot,
    applyMark,
    setCastMember,
    setCharacterColor,
    refresh,
    notify,
  } = useStudio();
  const [tab, setTab] = useState<Tab>(0);
  const [selectedMark, setSelectedMark] = useState<GraphMark>("X");
  const [clearMode, setClearMode] = useState(false);
  const [paletteFor, setPaletteFor] = useState<string | null>(null);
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

  const takeTotals = useMemo(() => {
    const totals = new Map<string, number>();
    for (const key of takeKeys) {
      totals.set(key, rows.filter((row) => row.marks[key] !== undefined).length);
    }
    return totals;
  }, [rows, takeKeys]);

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
    const byColor = new Map<string, GraphRow[]>();
    for (const row of rows) {
      byColor.set(row.color, [...(byColor.get(row.color) ?? []), row]);
    }
    return [
      "RECUENTO DE TAKES x PERSONAJE (POR COLORES)",
      "(Preparado para copiar y pegar en Excel con columnas separadas)",
      "",
      ...Array.from(byColor.entries()).map(([color, list]) => {
        return `COLOR SELECCIONADO · ${color}\n${list
          .map((row) => `${row.character} (${row.total}): ${takesOf(row, takeKeys).join(", ") || "—"}`)
          .join("\n")}`;
      }),
    ].join("\n\n");
  }, [report, rows, takeKeys]);

  const applyColor = (color: string) => {
    if (!paletteFor) return;
    setCharacterColor(paletteFor, color);
    notify(`Color de ${paletteFor} actualizado en todos sus takes`);
    setPaletteFor(null);
  };

  const cellClick = (row: GraphRow, key: string) => {
    applyMark(row.character, key, clearMode ? null : selectedMark);
  };

  return (
    <div className="mr2-font flex min-h-0 flex-1 flex-col bg-[#d4d0c8] text-[#111]">
      <div className="flex h-7 shrink-0 items-center gap-2 border-b border-[#8c8c88] bg-[#ece9e4] px-2 text-[11px]">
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
        <span className="ml-auto font-mono text-[10px] text-[#555]">
          {formatNumber(rows.length)} personajes · {takeKeys.length} takes
        </span>
      </div>

      {configOpen ? (
        <div className="flex flex-wrap items-center gap-3 border-b border-[#8c8c88] bg-[#f4f2ee] px-3 py-1.5 text-[11px]">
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
              title={row.character}
              onClick={() => setPaletteFor(row.character)}
              className="h-3 w-4 shrink-0 border border-black/40"
              style={{ background: row.color }}
            />
          ))}
        </span>
        <span className="font-mono text-[10px] text-white/85">
          Pág {activePage + 1}/{pageCount}
        </span>
      </div>

      {paletteFor ? (
        <div className="shrink-0 border-b border-[#6a6a66] bg-[#0000b8] px-2 py-1.5 text-white">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[12px] font-bold tracking-wide">COLOR SELECCIONADO</span>
            <span className="font-mono text-[10px] text-white/85">{paletteFor}</span>
            <span className="text-[10px] text-white/75">· se aplica a todos sus takes</span>
            <button
              type="button"
              className="ml-auto border border-white/50 px-1.5 py-0.5 text-[10px] hover:bg-white/15"
              onClick={() => setPaletteFor(null)}
            >
              Cerrar
            </button>
          </div>
          <div className="mt-1 flex flex-wrap gap-1">
            {MR2_COLORS.map((color) => (
              <button
                key={color}
                type="button"
                title={color}
                aria-label={`Aplicar color ${color}`}
                onClick={() => applyColor(color)}
                className="h-5 w-7 border border-black/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.5)] hover:scale-110"
                style={{ background: color }}
              />
            ))}
          </div>
        </div>
      ) : null}

      <div className="flex shrink-0 items-end gap-1 border-b border-[#8c8c88] bg-[#d4d0c8] px-2 pt-1.5 text-[11px]">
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
          {tab === "personajes" ? (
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
                          onClick={() => setPaletteFor(row.character)}
                          className="m-auto block h-5 w-16 border border-[#555]"
                          style={{ background: row.color }}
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
            <div className="min-h-0 flex-1 overflow-auto">
              <table className="w-full table-fixed border-collapse text-[10px]">
                <thead className="sticky top-0 z-20 bg-[#e8e6e2]">
                  <tr>
                    <th className="sticky left-0 z-30 w-[170px] border border-[#999] bg-[#dedad4] px-2 py-1 text-left">
                      Personaje
                    </th>
                    {takeKeys.map((key) => (
                      <th
                        key={key}
                        className={cx(
                          "border border-[#aaa] px-0 py-0.5 text-center font-mono text-[8px] leading-none",
                          revisionKeys.has(key) ? "bg-[#f6d9ff] text-[#7b4fb5]" : "bg-[#efede9] text-[#444]",
                        )}
                        title={`TAKE ${key} · ${takeTotals.get(key) ?? 0} personajes`}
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
                        <span className="mr-1 inline-block h-2 w-3 border border-black/30 align-middle" style={{ background: row.color }} />
                        {row.character}
                        <span className="ml-1 font-mono text-[9px] font-normal text-[#666]">({row.total})</span>
                      </th>
                      {takeKeys.map((key) => {
                        const mark = row.marks[key];
                        const light = isLightColor(row.color);
                        return (
                          <td key={key} className="border border-[#c9c5bd] p-0">
                            <button
                              type="button"
                              title={`${row.character} · TAKE ${key} · ${mark ?? "sin marca"}`}
                              aria-label={`${row.character} · take ${key} · ${mark ?? "sin marca"}`}
                              onClick={() => cellClick(row, key)}
                              onContextMenu={(event) => {
                                event.preventDefault();
                                applyMark(row.character, key, null);
                              }}
                              className="flex h-[15px] w-full items-center justify-center text-[8px] font-bold leading-none"
                              style={mark ? { background: row.color, color: light ? "#111" : "#fff" } : undefined}
                            >
                              {mark && mark !== "X" ? mark : ""}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
                <tfoot className="sticky bottom-0 z-20 bg-[#efede9]">
                  <tr>
                    <th className="sticky left-0 z-10 w-[170px] border border-[#999] bg-[#dedad4] px-1.5 py-0.5 text-left text-[9px]">
                      TOTALES
                    </th>
                    {takeKeys.map((key) => (
                      <th key={key} className="border border-[#aaa] px-0 py-0.5 text-center font-mono text-[7px]">
                        {takeTotals.get(key) ?? 0}
                      </th>
                    ))}
                  </tr>
                </tfoot>
              </table>
            </div>
          )}

          <div className="flex shrink-0 flex-wrap items-center gap-1 border-t border-[#8c8c88] bg-[#d4d0c8] px-2 py-1 text-[11px]">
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
              Clic aplica la marca · clic derecho limpia
            </span>
          </div>
        </div>

        {castOpen ? (
          <aside className="flex w-[270px] shrink-0 flex-col border-l border-[#8c8c88] bg-[#f4f2ee]">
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
                      style={{ background: member.color }}
                      onClick={() => setPaletteFor(member.character)}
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
