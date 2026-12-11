import { useMemo, useState } from "react";
import { Icon } from "../../components/Icons";
import { useStudio } from "../../state/StudioContext";
import { downloadText, slug, toCsv } from "../../lib/download";
import { chartColorMeta, getColorLabel } from "../../constants/chartColors";
import { exportSave, isTauri } from "../../lib/ipc";
import { formatNumber, percent } from "../../lib/format";
import { formatMinutes } from "../../lib/timecode";

const sections = [
  "Resumen",
  "Personajes",
  "Actores",
  "Colores",
  "Rollos",
  "Tiempo",
  "Revisiones",
  "Líneas",
  "Detalle",
] as const;

type Section = (typeof sections)[number];

export function EstadilloView() {
  const { snapshot, agendaPlan, notify, takeStates, buildExportRequest, roomRate, setRoomRate } =
    useStudio();
  const [section, setSection] = useState<Section>("Resumen");
  const { estadillo, counters, characters } = snapshot;
  const total = Math.max(1, estadillo.totalTakes);
  const takesForEstimate = counters.effective || counters.takes;
  const estimatedMinutes = Math.ceil((takesForEstimate * 60) / Math.max(1, roomRate));

  const kpis = useMemo(
    () => [
      { label: "Takes totales", value: counters.takes, hint: "cabeceras", tone: "text-ink" },
      { label: "Efectivos", value: counters.effective, hint: `política ${snapshot.revisionPolicy}`, tone: "text-brass" },
      { label: "Revisiones", value: counters.revisions, hint: "14A / 14B", tone: "text-revision" },
      { label: "Pendientes", value: estadillo.totalPending, hint: "sin grabar", tone: "text-warning" },
      { label: "Personajes", value: counters.characters, hint: "distintos", tone: "text-ink-2" },
      { label: "Actores", value: estadillo.actors.length, hint: "en reparto", tone: "text-ink-2" },
      {
        label: "Tiempo estimado",
        value: formatMinutes(estimatedMinutes),
        hint: `${roomRate} takes/hora`,
        tone: "text-info",
      },
    ],
    [counters, estadillo, snapshot.revisionPolicy, estimatedMinutes, roomRate],
  );

  const exportCsv = () => {
    const rows: Array<Array<string | number>> = [
      ["Personaje", "Actor", "Color", "Leyenda", "Takes", "Pendientes", "Líneas", "Rollos", "%"],
      ...estadillo.rows.map((row) => [
        row.character,
        row.actor || "Sin asignar",
        row.color ?? "",
        getColorLabel(row.color, snapshot.colorLabels),
        row.takes,
        row.pending,
        row.lines,
        row.rolls.join(" "),
        percent(row.takes, total),
      ]),
      [
        "TOTAL",
        "",
        "",
        "",
        estadillo.totalTakes,
        estadillo.totalPending,
        estadillo.rows.reduce((sum, row) => sum + row.lines, 0),
        "",
        100,
      ],
    ];
    if (counters.takes > 0) {
      rows.push([], ["Actores", "Takes", "Personajes"]);
      for (const actor of estadillo.actors) {
        rows.push([actor.actor, actor.takes, actor.characters.join(" / ")]);
      }
    }
    downloadText(`${slug(snapshot.title)} ESTADILLO.csv`, toCsv(rows), "text/csv;charset=utf-8");
    notify("Estadillo exportado a CSV con BOM");
  };

  const coveredCharacters = new Set(agendaPlan.convocations.flatMap((convocation) => convocation.assignments.flatMap((item) => item.characters)));

  // El recuento por colores llega del mismo motor que El Gráfico y el Excel:
  // color efectivo por celda + leyenda del proyecto.
  const effectiveColors = estadillo.colors;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-end gap-3 border-b border-line bg-surface-1 px-4 py-3">
        <div>
          <div className="pt-label">Estadillo</div>
          <div className="mt-0.5 text-[13px] font-medium text-ink">Resumen de producción</div>
        </div>
        <div className="ml-auto flex items-center gap-1.5">
          <button type="button" className="pt-button h-7 px-2" onClick={exportCsv}>
            <Icon name="download" size={12} />
            CSV
          </button>
          <button
            type="button"
            className="pt-button h-7 px-2"
            onClick={() => {
              if (!isTauri) {
                notify("La exportación XLSX está disponible en la app de escritorio");
                return;
              }
              void exportSave(buildExportRequest("xlsx")).then((dto) => {
                if (dto) notify(`Excel exportado · ${dto.path}`);
              });
            }}
          >
            <Icon name="download" size={12} />
            XLSX
          </button>
          <button
            type="button"
            className="pt-button h-7 px-2"
            onClick={() => {
              if (!isTauri) {
                notify("La exportación TXT está disponible en la app de escritorio");
                return;
              }
              void exportSave(buildExportRequest("estadillo-txt")).then((dto) => {
                if (dto) notify(`Estadillo TXT exportado · ${dto.path}`);
              });
            }}
          >
            <Icon name="download" size={12} />
            TXT
          </button>
          <button type="button" className="pt-button h-7 px-2" onClick={() => window.print()}>
            <Icon name="table" size={12} />
            Imprimir
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 p-3 sm:grid-cols-3 xl:grid-cols-7">
        {kpis.map((kpi) => (
          <div key={kpi.label} className="rounded-md border border-line bg-surface-2 p-2.5">
            <div className="pt-label">{kpi.label}</div>
            <div className={`mt-1 font-mono text-[22px] leading-none tabular-nums ${kpi.tone}`}>
              {typeof kpi.value === "number" ? formatNumber(kpi.value) : kpi.value}
            </div>
            <div className="mt-1 text-[9px] text-ink-3">{kpi.hint}</div>
          </div>
        ))}
      </div>

      <div className="flex min-h-0 flex-1 flex-col px-3 pb-3">
        <div className="flex flex-wrap items-center gap-1 border-b border-line">
          {sections.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setSection(item)}
              className={[
                "relative px-2.5 py-2 text-[11px] transition-colors",
                section === item ? "text-brass" : "text-ink-3 hover:text-ink-2",
              ].join(" ")}
            >
              {item}
              {section === item ? <span className="absolute inset-x-1 bottom-0 h-[2px] bg-brass" /> : null}
            </button>
          ))}
          <span className="ml-auto flex items-center gap-2 py-1 text-[9px] text-ink-3">
            <span className="h-1.5 w-1.5 rounded-full bg-success" />
            Totales sincronizados con el guion
          </span>
        </div>

        <div className="mt-2 grid min-h-0 flex-1 grid-cols-1 gap-2 lg:grid-cols-[1fr_290px]">
          <div className="min-h-0 overflow-auto rounded-md border border-line bg-surface-1">
            {section === "Resumen" || section === "Personajes" ? (
              <CharactersTable section={section} />
            ) : section === "Actores" ? (
              <ActorsTable />
            ) : section === "Colores" ? (
              <ColorsTable />
            ) : section === "Rollos" ? (
              <RollsTable />
            ) : section === "Tiempo" ? (
              <TimeTable />
            ) : section === "Revisiones" ? (
              <RevisionsTable />
            ) : section === "Líneas" ? (
              <LinesTable />
            ) : (
              <DetailTable covered={coveredCharacters} />
            )}
          </div>

          <aside className="flex flex-col gap-2 overflow-y-auto">
            <div className="rounded-md border border-line bg-surface-2 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="pt-label">Tiempo estimado</span>
                <label className="flex items-center gap-1 font-mono text-[9px] text-ink-3">
                  <input
                    type="number"
                    min={1}
                    max={240}
                    value={roomRate}
                    onChange={(event) => setRoomRate(Number(event.target.value))}
                    className="h-6 w-14 rounded border border-line bg-surface-1 px-1 text-right text-[10px] text-ink focus:border-brass focus:outline-none"
                    aria-label="Takes por hora de sala"
                  />
                  tk/h
                </label>
              </div>
              <div className="mt-2 space-y-2">
                <div>
                  <div className="flex items-baseline justify-between">
                    <span className="text-[10px] text-ink-2">Sala normal</span>
                    <span className="font-mono text-[15px] text-brass">
                      {formatMinutes(estimatedMinutes)}
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-4">
                    <div
                      className="h-full rounded-full bg-brass"
                      style={{ width: `${Math.min(100, percent(estimatedMinutes, 780))}%` }}
                    />
                  </div>
                  <div className="mt-1 text-[9px] text-ink-3">
                    {takesForEstimate} takes / {roomRate} por hora
                  </div>
                </div>
                <div>
                  <div className="flex items-baseline justify-between">
                    <span className="text-[10px] text-ink-2">Banda aparte</span>
                    <span className="font-mono text-[15px] text-info">
                      {formatMinutes(estadillo.bandaAparte?.minutes)}
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-4">
                    <div
                      className="h-full rounded-full bg-info"
                      style={{ width: `${Math.min(100, percent(estadillo.bandaAparte?.minutes ?? 0, 780))}%` }}
                    />
                  </div>
                  <div className="mt-1 text-[9px] text-ink-3">
                    {estadillo.totalTakes} takes / {snapshot.settings.takesPerHourBandaAparte} por hora
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-md border border-line bg-surface-2 p-3">
              <div className="pt-label">Revisiones</div>
              <div className="mt-2 space-y-1.5 text-[10px]">
                {snapshot.takes.filter((take) => take.state === "revision" || takeStates[take.key] === "revision").length ? (
                  snapshot.takes
                    .filter((take) => take.state === "revision" || takeStates[take.key] === "revision")
                    .slice(0, 6)
                    .map((take) => (
                      <div key={take.key} className="flex justify-between">
                        <span className="text-ink-3">{take.key}</span>
                        <span className="font-mono text-revision">vigente</span>
                      </div>
                    ))
                ) : (
                  <div className="text-ink-3">Sin takes marcados como revisión.</div>
                )}
                <div className="flex justify-between border-t border-line pt-1.5">
                  <span className="text-ink-3">Política</span>
                  <span className="font-mono text-ink-2">{snapshot.revisionPolicy}</span>
                </div>
              </div>
            </div>

            <div className="rounded-md border border-line bg-surface-2 p-3">
              <div className="flex items-center justify-between">
                <span className="pt-label">Convocatorias</span>
                <span className="font-mono text-[9px] text-brass">{agendaPlan.remainingTakes} tk</span>
              </div>
              <div className="mt-1.5 text-[10px] leading-relaxed text-ink-3">
                {coveredCharacters.size} personajes ya cubiertos de {characters.length}. Los totales del Excel,
                CSV y pantalla usan la misma política de revisión.
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );

  function CharactersTable({ section: activeSection }: { section: Section }) {
    return (
      <table className="w-full border-collapse text-[11px]">
        <thead className="sticky top-0 bg-surface-2">
          <tr className="text-left text-[9px] uppercase tracking-[0.12em] text-ink-3">
            <th className="border-b border-line px-3 py-2 font-medium">Personaje</th>
            <th className="border-b border-line px-3 py-2 font-medium">Actor</th>
            <th className="border-b border-line px-3 py-2 text-right font-medium">Takes</th>
            <th className="border-b border-line px-3 py-2 text-right font-medium">Pend.</th>
            {activeSection === "Personajes" ? (
              <>
                <th className="border-b border-line px-3 py-2 text-right font-medium">Líneas</th>
                <th className="border-b border-line px-3 py-2 font-medium">Rollos</th>
              </>
            ) : null}
            <th className="border-b border-line px-3 py-2 text-right font-medium">%</th>
            <th className="border-b border-line px-3 py-2 font-medium">Color</th>
          </tr>
        </thead>
        <tbody>
          {estadillo.rows.map((row) => (
            <tr key={row.character} className="border-b border-line/60 last:border-0 hover:bg-surface-2">
              <td className="px-3 py-2">
                <span className="flex items-center gap-2">
                  <span
                    className="h-2 w-2 rounded-full border border-black/20"
                    style={{ background: row.color ?? "transparent" }}
                  />
                  <span className="font-medium text-ink">{row.character}</span>
                </span>
              </td>
              <td className="px-3 py-2 text-ink-2">{row.actor || "Sin asignar"}</td>
              <td className="px-3 py-2 text-right font-mono tabular-nums text-ink">{row.takes}</td>
              <td className="px-3 py-2 text-right font-mono tabular-nums text-warning">{row.pending}</td>
              {activeSection === "Personajes" ? (
                <>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-ink-2">{row.lines}</td>
                  <td className="px-3 py-2 text-ink-3">{row.rolls.join(" · ") || "—"}</td>
                </>
              ) : null}
              <td className="px-3 py-2 text-right font-mono tabular-nums text-ink-2">
                {percent(row.takes, total)}%
              </td>
              <td className="px-3 py-2">
                <span
                  className="h-1.5 w-12 rounded-full opacity-80"
                  style={{ background: row.color ?? "transparent" }}
                />
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot className="sticky bottom-0 bg-surface-2">
          <tr className="text-[10px] text-ink-2">
            <td className="px-3 py-2 font-medium" colSpan={2}>
              Total
            </td>
            <td className="px-3 py-2 text-right font-mono font-semibold text-brass">{estadillo.totalTakes}</td>
            <td className="px-3 py-2 text-right font-mono text-warning">{estadillo.totalPending}</td>
            {activeSection === "Personajes" ? (
              <>
                <td className="px-3 py-2 text-right font-mono">{estadillo.rows.reduce((sum, row) => sum + row.lines, 0)}</td>
                <td />
              </>
            ) : null}
            <td className="px-3 py-2 text-right font-mono">100%</td>
            <td />
          </tr>
        </tfoot>
      </table>
    );
  }

  function ActorsTable() {
    return (
      <table className="w-full border-collapse text-[11px]">
        <thead className="sticky top-0 bg-surface-2">
          <tr className="text-left text-[9px] uppercase tracking-[0.12em] text-ink-3">
            <th className="border-b border-line px-3 py-2 font-medium">Actor</th>
            <th className="border-b border-line px-3 py-2 font-medium">Personajes</th>
            <th className="border-b border-line px-3 py-2 text-right font-medium">Takes</th>
            <th className="border-b border-line px-3 py-2 text-right font-medium">Líneas</th>
            <th className="border-b border-line px-3 py-2 text-right font-medium">%</th>
          </tr>
        </thead>
        <tbody>
          {estadillo.actors.map((actor) => (
            <tr key={actor.actor} className="border-b border-line/60 last:border-0 hover:bg-surface-2">
              <td className="px-3 py-2 font-medium text-ink">{actor.actor}</td>
              <td className="px-3 py-2 text-ink-2">{actor.characters.join(" · ")}</td>
              <td className="px-3 py-2 text-right font-mono text-brass">{actor.takes}</td>
              <td className="px-3 py-2 text-right font-mono text-ink-2">{actor.lines}</td>
              <td className="px-3 py-2 text-right font-mono text-ink-3">{percent(actor.takes, total)}%</td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  }

  function ColorsTable() {
    return (
      <table className="w-full border-collapse text-[11px]">
        <thead className="sticky top-0 bg-surface-2">
          <tr className="text-left text-[9px] uppercase tracking-[0.12em] text-ink-3">
            <th className="border-b border-line px-3 py-2 font-medium">Color</th>
            <th className="border-b border-line px-3 py-2 font-medium">Nombre</th>
            <th className="border-b border-line px-3 py-2 font-medium">Leyenda</th>
            <th className="border-b border-line px-3 py-2 font-medium">Personajes</th>
            <th className="border-b border-line px-3 py-2 font-medium">Takes detallados</th>
            <th className="border-b border-line px-3 py-2 text-right font-medium">Takes</th>
          </tr>
        </thead>
        <tbody>
          {effectiveColors.map((color) => {
            const meta = chartColorMeta(color.color);
            const detail = color.takeKeys;
            return (
              <tr key={color.color ?? "sin-color"} className="border-b border-line/60 last:border-0 hover:bg-surface-2">
                <td className="px-3 py-2">
                  <span className="flex items-center gap-2">
                    <span
                      className="h-3 w-3 rounded-sm border border-black/20"
                      style={{ background: color.color ?? "transparent" }}
                    />
                    <span className="font-mono text-[9px] text-ink-3">
                      {color.color ?? "—"}
                    </span>
                  </span>
                </td>
                <td className="px-3 py-2 font-mono text-ink-2">
                  {meta?.name ?? "Sin asignar / Pendientes de convocatoria"}
                </td>
                <td className="px-3 py-2 text-ink-2">{color.label?.trim() || "—"}</td>
                <td className="px-3 py-2 text-ink-2">{color.characters.join(" · ")}</td>
                <td className="px-3 py-2 font-mono text-[9px] text-ink-3">
                  {detail.length ? detail.join(", ") : "—"}
                </td>
                <td className="px-3 py-2 text-right font-mono text-brass">{color.takes}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    );
  }

  function RollsTable() {
    if (!estadillo.rolls.length) {
      return <div className="p-6 text-center text-[11px] text-ink-3">El guion no contiene marcas ROLLO.</div>;
    }
    return (
      <table className="w-full border-collapse text-[11px]">
        <thead className="sticky top-0 bg-surface-2">
          <tr className="text-left text-[9px] uppercase tracking-[0.12em] text-ink-3">
            <th className="border-b border-line px-3 py-2 font-medium">Rollo</th>
            <th className="border-b border-line px-3 py-2 font-medium">Personajes</th>
            <th className="border-b border-line px-3 py-2 text-right font-medium">Takes</th>
          </tr>
        </thead>
        <tbody>
          {estadillo.rolls.map((roll) => (
            <tr key={roll.roll} className="border-b border-line/60 last:border-0 hover:bg-surface-2">
              <td className="px-3 py-2 font-mono text-ink">#{roll.roll}</td>
              <td className="px-3 py-2 text-ink-2">{roll.characters.join(" · ")}</td>
              <td className="px-3 py-2 text-right font-mono text-brass">{roll.takes}</td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  }

  function TimeTable() {
    return (
      <div className="p-4">
        <div className="grid gap-3 sm:grid-cols-2">
          {[
            {
              title: "Sala normal",
              estimate: {
                takes: takesForEstimate,
                takesPerHour: roomRate,
                minutes: estimatedMinutes,
              },
              tone: "text-brass",
              detail: `${roomRate} takes/hora`,
            },
            { title: "Banda aparte", estimate: estadillo.bandaAparte, tone: "text-info", detail: `${snapshot.settings.takesPerHourBandaAparte} takes/hora` },
          ].map((item) => (
            <div key={item.title} className="rounded-md border border-line bg-surface-2 p-3">
              <div className="pt-label">{item.title}</div>
              <div className={`mt-2 font-mono text-[26px] ${item.tone}`}>{formatMinutes(item.estimate?.minutes)}</div>
              <div className="mt-1 text-[10px] text-ink-3">
                {item.estimate?.takes ?? 0} takes · {item.detail}
              </div>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-surface-4">
                <div
                  className="h-full rounded-full bg-brass"
                  style={{ width: `${Math.min(100, percent(item.estimate?.minutes ?? 0, 780))}%` }}
                />
              </div>
            </div>
          ))}
        </div>
        <p className="mt-4 max-w-[620px] text-[10px] leading-relaxed text-ink-3">
          Las estimaciones se calculan por separado y no se suman. Un cambio en toma de sala o en los takes por
          hora de los ajustes recalcula ambos escenarios con la misma fórmula que el motor Rust.
        </p>
      </div>
    );
  }

  function RevisionsTable() {
    const revisions = snapshot.takes.filter((take) => take.state === "revision" || takeStates[take.key] === "revision");
    return (
      <div className="p-4">
        {revisions.length ? (
          revisions.map((take) => (
            <div key={take.key} className="mb-1.5 flex items-center gap-3 rounded border border-line bg-surface-2 px-3 py-2 text-[11px]">
              <span className="font-mono text-revision">{take.key}</span>
              <span className="text-ink-2">{take.tc || "sin TC"}</span>
              <span className="text-ink-3">{take.characters.join(" · ")}</span>
              <span className="ml-auto rounded bg-revision/10 px-1.5 py-0.5 text-[9px] text-revision">vigente</span>
            </div>
          ))
        ) : (
          <div className="rounded border border-dashed border-line px-4 py-8 text-center text-[11px] text-ink-3">
            No hay takes de revisión (14A/14B) en este proyecto.
          </div>
        )}
      </div>
    );
  }

  function LinesTable() {
    return (
      <table className="w-full border-collapse text-[11px]">
        <thead className="sticky top-0 bg-surface-2">
          <tr className="text-left text-[9px] uppercase tracking-[0.12em] text-ink-3">
            <th className="border-b border-line px-3 py-2 font-medium">Personaje</th>
            <th className="border-b border-line px-3 py-2 text-right font-medium">Líneas</th>
            <th className="border-b border-line px-3 py-2 text-right font-medium">Palabras</th>
            <th className="border-b border-line px-3 py-2 text-right font-medium">Takes</th>
          </tr>
        </thead>
        <tbody>
          {characters.map((character) => (
            <tr key={character.character} className="border-b border-line/60 last:border-0 hover:bg-surface-2">
              <td className="px-3 py-2 font-medium text-ink">{character.character}</td>
              <td className="px-3 py-2 text-right font-mono text-ink-2">{character.lines}</td>
              <td className="px-3 py-2 text-right font-mono text-ink-2">{character.words}</td>
              <td className="px-3 py-2 text-right font-mono text-brass">{character.takes}</td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  }

  function DetailTable({ covered }: { covered: Set<string> }) {
    return (
      <table className="w-full border-collapse text-[11px]">
        <thead className="sticky top-0 bg-surface-2">
          <tr className="text-left text-[9px] uppercase tracking-[0.12em] text-ink-3">
            <th className="border-b border-line px-3 py-2 font-medium">Personaje</th>
            <th className="border-b border-line px-3 py-2 font-medium">Actor</th>
            <th className="border-b border-line px-3 py-2 text-right font-medium">Takes</th>
            <th className="border-b border-line px-3 py-2 text-right font-medium">Pend.</th>
            <th className="border-b border-line px-3 py-2 font-medium">Convocatoria</th>
          </tr>
        </thead>
        <tbody>
          {estadillo.rows.map((row) => (
            <tr key={row.character} className="border-b border-line/60 last:border-0 hover:bg-surface-2">
              <td className="px-3 py-2 font-medium text-ink">{row.character}</td>
              <td className="px-3 py-2 text-ink-2">{row.actor || "Sin asignar"}</td>
              <td className="px-3 py-2 text-right font-mono text-brass">{row.takes}</td>
              <td className="px-3 py-2 text-right font-mono text-warning">{row.pending}</td>
              <td className="px-3 py-2">
                {covered.has(row.character) ? (
                  <span className="rounded bg-success/10 px-1.5 py-0.5 text-[9px] text-success">cubierto</span>
                ) : (
                  <span className="rounded bg-warning/10 px-1.5 py-0.5 text-[9px] text-warning">pendiente</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  }
}
