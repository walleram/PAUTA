import { useEffect, useMemo, useState } from "react";
import { Icon } from "../../components/Icons";
import { useStudio } from "../../state/StudioContext";
import { downloadText, slug } from "../../lib/download";
import { formatClock, minutesToClock, clockToMinutes } from "../../lib/timecode";
import { percent } from "../../lib/format";
import { exportSave, isTauri } from "../../lib/ipc";

interface ConvocatoriasViewProps {
  onOpenDubCard: () => void;
}

export function ConvocatoriasView({ onOpenDubCard }: ConvocatoriasViewProps) {
  const {
    snapshot,
    cast,
    agenda,
    agendaPlan,
    actors,
    addConvocation,
    updateConvocation,
    buildExportRequest,
    deleteConvocation,
    assignActor,
    removeAssignment,
    notify,
    totalTakes,
    roomRate,
  } = useStudio();
  const [activeId, setActiveId] = useState(agenda[0]?.id ?? "");
  const [pendingActor, setPendingActor] = useState<string | null>(null);
  const [takesDraft, setTakesDraft] = useState("1");
  const [startDraft, setStartDraft] = useState("08:30");
  const [rateDraft, setRateDraft] = useState("15");

  useEffect(() => {
    if (!agenda.some((convocation) => convocation.id === activeId)) {
      setActiveId(agenda[0]?.id ?? "");
    }
  }, [agenda, activeId]);

  useEffect(() => {
    setPendingActor(null);
  }, [activeId]);

  const active = agenda.find((convocation) => convocation.id === activeId) ?? agenda[0];
  const activePlan = agendaPlan.convocations.find((convocation) => convocation.id === active?.id);
  const projectTakes = Math.max(totalTakes, snapshot.estadillo.totalTakes);

  const actorInfo = useMemo(
    () =>
      actors.map((actor) => {
        const characters = cast
          .filter((member) => member.actor === actor)
          .map((member) => member.character);
        const assignment = agenda
          .flatMap((convocation) =>
            convocation.assignments
              .filter((item) => item.actor === actor)
              .map((item) => ({ convocation, assignment: item })),
          )
          .at(0);
        const takes = snapshot.dubCardActors.find((item) => item.actor === actor)?.takes ?? 0;
        const color =
          cast.find((member) => member.actor === actor && member.color)?.color ?? null;
        return { actor, characters, assignment, takes, color };
      }),
    [actors, agenda, cast, snapshot.dubCardActors],
  );

  const activeConflicts = activePlan?.assignments.filter((assignment) => assignment.status === "conflict") ?? [];
  const remaining = agendaPlan.remainingTakes;
  const estimateMinutes = (assignments: Array<{ takes: number; takesPerHour?: number }>) =>
    assignments.reduce(
      (sum, assignment) =>
        sum +
        Math.ceil(
          (assignment.takes * 60) /
            Math.max(1, assignment.takesPerHour || roomRate),
        ),
      0,
    );

  const beginAssign = (actor: string) => {
    if (actorInfo.find((item) => item.actor === actor)?.assignment) {
      notify(`${actor} ya está asignado en otra convocatoria`);
      return;
    }
    const takes = actorInfo.find((item) => item.actor === actor)?.takes ?? 0;
    setPendingActor(actor);
    setTakesDraft(String(Math.max(1, takes)));
    setStartDraft(active?.shift === "Tarde" ? "15:30" : "08:30");
    setRateDraft(String(roomRate));
  };

  const confirmAssign = () => {
    if (!active || !pendingActor) return;
    const takes = Math.max(1, Number(takesDraft) || 1);
    const startMinute = clockToMinutes(startDraft);
    const rate = Math.max(1, Number(rateDraft) || roomRate);
    const characters = cast
      .filter((member) => member.actor === pendingActor)
      .map((member) => member.character);
    const error = assignActor(active.id, {
      actor: pendingActor,
      characters,
      takes,
      startMinute,
      takesPerHour: rate,
      status: "confirmed",
    });
    if (!error) {
      setPendingActor(null);
    }
  };

  const exportAgenda = async (format: "agenda-pdf" | "agenda-csv") => {
    if (!isTauri) {
      notify("La exportación de convocatorias está disponible en la app de escritorio");
      return;
    }
    const dto = await exportSave(buildExportRequest(format));
    if (dto) notify(`Convocatorias exportadas · ${dto.path}`);
  };

  const exportRtf = () => {
    if (!active) return;
    const rows = (activePlan?.assignments ?? [])
      .map(
        (assignment) =>
          `\\trowd\\cellx2500\\cellx4300\\cellx5600\\cellx7000\\cellx8500\\intbl ${assignment.actor}\\cell ${assignment.characters.join(", ")}\\cell ${assignment.takes}\\cell ${minutesToClock(assignment.startMinute)}\\cell ${formatClock(assignment.endMinute)}\\cell\\row`,
      )
      .join("\n");
    const content = `{\\rtf1\\ansi\\deff0{\\fonttbl{\\f0 Arial;}}\\fs20\\b ${snapshot.title}\\b0\\par ${active.date} · ${active.shift} · ${active.room} · ${active.technician}\\par\\par\\trowd\\cellx2500\\cellx4300\\cellx5600\\cellx7000\\cellx8500\\intbl Actor\\cell Personajes\\cell Takes\\cell Inicio\\cell Fin\\cell\\row\n${rows}\\par}`;
    downloadText(`${slug(snapshot.title)} CONVOCATORIA ${active.date.replace(/\//g, "-")}.rtf`, content, "application/rtf");
    notify("Convocatoria exportada a RTF");
  };

  return (
    <div className="flex min-h-0 flex-1">
      <aside className="flex w-[292px] shrink-0 flex-col border-r border-line bg-surface-1">
        <div className="border-b border-line px-3 py-2.5">
          <div className="flex items-center justify-between">
            <div>
              <div className="pt-label">Convocatorias</div>
              <div className="mt-0.5 text-[12px] text-ink">Agenda de sala</div>
            </div>
            <button
              type="button"
              className="pt-button-primary px-2 py-1"
              onClick={() => setActiveId(addConvocation())}
            >
              <Icon name="plus" size={13} />
              Nueva
            </button>
          </div>
          <div className="mt-3 rounded border border-danger/25 bg-danger/10 px-2.5 py-2 text-[10px] text-danger">
            Takes restantes del proyecto: <strong className="font-mono text-[12px]">{remaining}</strong>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {agenda.map((convocation) => {
            const planned = agendaPlan.convocations.find((item) => item.id === convocation.id);
            const selected = convocation.id === active?.id;
            const hasConflict = planned?.assignments.some((item) => item.status === "conflict") ?? false;
            return (
              <button
                key={convocation.id}
                type="button"
                onClick={() => setActiveId(convocation.id)}
                className={[
                  "mb-1.5 w-full rounded-md border px-2.5 py-2 text-left transition-colors",
                  selected
                    ? "border-brass/40 bg-brass/10"
                    : "border-line bg-surface-2 hover:border-line-strong",
                ].join(" ")}
              >
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] text-ink">{convocation.date}</span>
                  <span className="rounded bg-surface-3 px-1.5 py-0.5 text-[9px] text-ink-2">
                    {convocation.shift}
                  </span>
                  {hasConflict ? (
                    <span className="ml-auto h-1.5 w-1.5 rounded-full bg-danger" title="Conflicto" />
                  ) : (
                    <span className="ml-auto h-1.5 w-1.5 rounded-full bg-success" />
                  )}
                </div>
                <div className="mt-1 flex items-center gap-2 text-[10px] text-ink-3">
                  <span>{convocation.room}</span>
                  <span>·</span>
                  <span>{convocation.technician}</span>
                  <span className="ml-auto font-mono">
                    {convocation.assignments.reduce((sum, item) => sum + item.takes, 0)} tk
                    {" · ~"}
                    {estimateMinutes(convocation.assignments)}m
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-0.5">
                  {convocation.assignments.map((assignment) => (
                    <span
                      key={assignment.actor}
                      className="h-1.5 w-3 rounded-[1px] border border-black/20"
                      style={{
                        background:
                          actorInfo.find((item) => item.actor === assignment.actor)?.color ??
                          "#64748b",
                      }}
                      title={assignment.actor}
                    />
                  ))}
                </div>
              </button>
            );
          })}
          {agenda.length === 0 ? (
            <div className="rounded border border-dashed border-line p-4 text-center text-[10px] text-ink-3">
              Sin convocatorias. Crea la primera para empezar.
            </div>
          ) : null}

          <div className="mt-3 px-1">
            <div className="pt-label mb-1.5">Actores</div>
            {actorInfo.map((item) => {
              const status = item.assignment ? "asignado" : "libre";
              const rate = item.assignment?.assignment.takesPerHour || roomRate;
              return (
                <button
                  key={item.actor}
                  type="button"
                  onClick={() => beginAssign(item.actor)}
                  className={[
                    "mb-1 flex w-full items-center gap-2 rounded border px-2 py-1.5 text-left text-[10px] transition-colors",
                    item.assignment
                      ? "border-line bg-surface-3/60 text-ink-2"
                      : "border-line bg-surface-2 text-ink-2 hover:border-brass/35 hover:bg-surface-3",
                  ].join(" ")}
                  title={item.assignment ? `${item.assignment.convocation.date} · ${item.assignment.convocation.room}` : `Asignar ${item.actor}`}
                >
                  <span
                    className="h-2 w-2 rounded-full border border-black/25"
                    style={{ background: item.color ?? (item.assignment ? "#f59e0b" : "#22c55e") }}
                    title={item.color ? "Color de reparto" : item.assignment ? "Asignado" : "Libre"}
                  />
                  <span className="min-w-0 flex-1 truncate">{item.actor}</span>
                  <span className="font-mono text-[9px] text-ink-3">
                    {item.takes} tk · ~{Math.ceil((item.takes * 60) / Math.max(1, rate))}m
                  </span>
                  <span className={`text-[8px] ${item.assignment ? "text-warning" : "text-success"}`}>{status}</span>
                </button>
              );
            })}
            {actorInfo.length === 0 ? (
              <div className="text-[10px] text-ink-3">Carga actores desde El Gráfico → Cast.</div>
            ) : null}
          </div>
        </div>
      </aside>

      <section className="flex min-w-0 flex-1 flex-col bg-canvas">
        {active ? (
          <>
            <div className="flex flex-wrap items-center gap-3 border-b border-line bg-surface-1 px-4 py-2.5">
              <div>
                <div className="pt-label">Convocatoria seleccionada</div>
                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[12px] text-ink">
                  <input
                    value={active.date}
                    onChange={(event) => updateConvocation(active.id, { date: event.target.value })}
                    className="w-[92px] rounded border border-transparent bg-transparent font-mono text-[12px] hover:border-line focus:border-brass/60 focus:outline-none"
                  />
                  <select
                    value={active.shift}
                    onChange={(event) =>
                      updateConvocation(active.id, { shift: event.target.value as "Mañana" | "Tarde" })
                    }
                    className="rounded border border-transparent bg-transparent text-[12px] hover:border-line focus:border-brass/60 focus:outline-none"
                  >
                    <option>Mañana</option>
                    <option>Tarde</option>
                  </select>
                  <input
                    value={active.room}
                    onChange={(event) => updateConvocation(active.id, { room: event.target.value })}
                    className="w-[72px] rounded border border-transparent bg-transparent text-[12px] hover:border-line focus:border-brass/60 focus:outline-none"
                  />
                  <span className="text-ink-3">· Técnico:</span>
                  <input
                    value={active.technician}
                    onChange={(event) => updateConvocation(active.id, { technician: event.target.value })}
                    className="w-[84px] rounded border border-transparent bg-transparent text-[12px] hover:border-line focus:border-brass/60 focus:outline-none"
                  />
                </div>
              </div>
              <div className="ml-auto flex items-center gap-1.5">
                <button type="button" className="pt-button h-7 px-2" onClick={exportRtf}>
                  <Icon name="download" size={12} />
                  RTF
                </button>
                <button
                  type="button"
                  className="pt-button h-7 px-2"
                  onClick={() => void exportAgenda("agenda-pdf")}
                >
                  <Icon name="download" size={12} />
                  PDF
                </button>
                <button
                  type="button"
                  className="pt-button h-7 px-2"
                  onClick={() => void exportAgenda("agenda-csv")}
                >
                  <Icon name="download" size={12} />
                  CSV
                </button>
                <button type="button" className="pt-button h-7 px-2" onClick={onOpenDubCard}>
                  <Icon name="dubcard" size={12} />
                  DubCard
                </button>
                <button
                  type="button"
                  className="pt-button h-7 px-2 text-danger"
                  onClick={() => deleteConvocation(active.id)}
                >
                  <Icon name="close" size={11} />
                  Eliminar
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto p-4">
              <div className="mx-auto max-w-[940px] space-y-3">
                {pendingActor ? (
                  <div className="rounded-md border border-brass/40 bg-brass/10 p-3">
                    <div className="flex flex-wrap items-end gap-2">
                      <div>
                        <div className="pt-label">Asignar actor</div>
                        <div className="mt-0.5 text-[12px] font-medium text-ink">{pendingActor}</div>
                      </div>
                      <label className="ml-4 text-[9px] text-ink-3">
                        Takes
                        <input
                          type="number"
                          min={1}
                          value={takesDraft}
                          onChange={(event) => setTakesDraft(event.target.value)}
                          className="pt-field ml-1 h-7 w-20 text-[11px]"
                        />
                      </label>
                      <label className="text-[9px] text-ink-3">
                        Inicio
                        <input
                          type="time"
                          value={startDraft}
                          onChange={(event) => setStartDraft(event.target.value)}
                          className="pt-field ml-1 h-7 w-24 text-[11px]"
                        />
                      </label>
                      <label className="text-[9px] text-ink-3">
                        tk/h
                        <input
                          type="number"
                          min={1}
                          value={rateDraft}
                          onChange={(event) => setRateDraft(event.target.value)}
                          className="pt-field ml-1 h-7 w-16 text-[11px]"
                        />
                      </label>
                      <div className="ml-auto flex gap-1.5">
                        <button type="button" className="pt-button h-7 px-2" onClick={() => setPendingActor(null)}>
                          Cancelar
                        </button>
                        <button type="button" className="pt-button-primary h-7 px-3" onClick={confirmAssign}>
                          Confirmar
                        </button>
                      </div>
                    </div>
                  </div>
                ) : null}

                <div className="rounded-md border border-line bg-surface-2">
                  <div className="flex items-center gap-2 border-b border-line px-3 py-2">
                    <Icon name="users" size={14} className="text-brass" />
                    <span className="text-[11px] font-medium text-ink">Actores asignados</span>
                    <span className="ml-auto font-mono text-[10px] text-ink-3">
                      {activePlan?.totalTakes ?? 0} takes · {activePlan?.assignments.length ?? 0} actores
                    </span>
                  </div>
                  <table className="w-full border-collapse text-[11px]">
                    <thead>
                      <tr className="text-left text-[9px] uppercase tracking-[0.12em] text-ink-3">
                        <th className="px-3 py-1.5 font-medium">Actor</th>
                        <th className="px-3 py-1.5 font-medium">Personajes</th>
                        <th className="px-3 py-1.5 text-right font-medium">Takes</th>
                        <th className="px-3 py-1.5 text-right font-medium">Inicio</th>
                        <th className="px-3 py-1.5 text-right font-medium">Fin</th>
                        <th className="px-3 py-1.5 font-medium">Estado</th>
                        <th className="px-3 py-1.5" />
                      </tr>
                    </thead>
                    <tbody>
                      {(activePlan?.assignments ?? []).map((assignment) => (
                        <tr
                          key={assignment.actor}
                          className={[
                            "border-t border-line/60",
                            assignment.status === "conflict" ? "bg-danger/5" : "hover:bg-surface-3/60",
                          ].join(" ")}
                        >
                          <td className="px-3 py-2 font-medium text-ink">
                            <span className="flex items-center gap-2">
                              <span
                                className="h-2 w-2 rounded-full border border-black/25"
                                style={{
                                  background:
                                    actorInfo.find((item) => item.actor === assignment.actor)?.color ??
                                    "#64748b",
                                }}
                              />
                              {assignment.actor}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-ink-2">{assignment.characters.join(" · ")}</td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-ink">{assignment.takes}</td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-ink-2">
                            {minutesToClock(assignment.startMinute)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-ink-2">
                            {formatClock(assignment.endMinute)}
                          </td>
                          <td className="px-3 py-2">
                            {assignment.status === "conflict" ? (
                              <span className="inline-flex items-center gap-1 rounded bg-danger/10 px-1.5 py-0.5 text-[9px] text-danger">
                                <Icon name="alert" size={10} /> Conflicto
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded bg-success/10 px-1.5 py-0.5 text-[9px] text-success">
                                <Icon name="check" size={10} /> Confirmada
                              </span>
                            )}
                          </td>
                          <td className="px-2 py-2 text-right">
                            <button
                              type="button"
                              className="rounded border border-line px-1.5 py-0.5 text-[9px] text-ink-3 hover:border-danger/40 hover:text-danger"
                              onClick={() => removeAssignment(active.id, assignment.actor)}
                            >
                              Liberar
                            </button>
                          </td>
                        </tr>
                      ))}
                      {(activePlan?.assignments.length ?? 0) === 0 ? (
                        <tr>
                          <td colSpan={7} className="px-3 py-8 text-center text-[10px] text-ink-3">
                            Sin actores. Selecciona uno del panel izquierdo para convocarlo.
                          </td>
                        </tr>
                      ) : null}
                    </tbody>
                  </table>
                </div>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <div className="rounded-md border border-line bg-surface-2 p-3">
                    <div className="flex items-center justify-between">
                      <span className="pt-label">Uso de sala</span>
                      <span className="font-mono text-[10px] text-brass">{activePlan?.usagePercent ?? 0}%</span>
                    </div>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-4">
                      <div
                        className="h-full rounded-full bg-info"
                        style={{ width: `${activePlan?.usagePercent ?? 0}%` }}
                      />
                    </div>
                    <div className="mt-2 flex justify-between text-[9px] text-ink-3">
                      <span>{activePlan?.assignments.length ? minutesToClock(Math.min(...activePlan.assignments.map((item) => item.startMinute))) : "—"}</span>
                      <span>
                        {formatClock(activePlan?.endMinute ?? undefined)} · ~
                        {estimateMinutes(activePlan?.assignments ?? [])} min
                      </span>
                    </div>
                  </div>

                  <div className="rounded-md border border-line bg-surface-2 p-3">
                    <div className="flex items-center justify-between">
                      <span className="pt-label">Cobertura</span>
                      <span className="font-mono text-[10px] text-brass">
                        {percent(activePlan?.totalTakes ?? 0, Math.max(1, projectTakes))}%
                      </span>
                    </div>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-4">
                      <div
                        className="h-full rounded-full bg-brass"
                        style={{ width: `${percent(activePlan?.totalTakes ?? 0, Math.max(1, projectTakes))}%` }}
                      />
                    </div>
                    <div className="mt-2 text-[9px] text-ink-3">
                      {activePlan?.totalTakes ?? 0} de {projectTakes} takes del proyecto
                    </div>
                  </div>
                </div>

                {activeConflicts.length ? (
                  <div className="rounded-md border border-danger/30 bg-danger/10 p-3 text-[10px] text-danger">
                    <div className="flex items-center gap-1.5 font-medium">
                      <Icon name="alert" size={12} />
                      Conflicto de agenda
                    </div>
                    <p className="mt-1 leading-relaxed text-danger/80">
                      {activeConflicts.map((item) => item.actor).join(", ")} ya está asignado en otra
                      convocatoria. Libera la asignación anterior o mueve al actor antes de guardar.
                    </p>
                  </div>
                ) : null}
              </div>
            </div>
          </>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 text-ink-3">
            <Icon name="calendar" size={28} />
            <span className="text-[11px]">Crea una convocatoria para empezar.</span>
          </div>
        )}
      </section>
    </div>
  );
}
