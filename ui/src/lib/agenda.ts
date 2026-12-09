import type { AgendaConvocation, AgendaPlan, Convocation } from "../types";
import { estimatedEnd } from "./format";

export function planAgendaLocally(
  convocations: Convocation[],
  projectTotal: number,
  defaultTakesPerHour = 15,
): AgendaPlan {
  const seen = new Map<string, number>();
  const duplicates = new Set<string>();
  const conflicts = new Map<string, { actor: string; first: number; second: number }>();

  convocations.forEach((convocation, index) => {
    for (const assignment of convocation.assignments) {
      const first = seen.get(assignment.actor);
      if (first === undefined) {
        seen.set(assignment.actor, index);
      } else {
        duplicates.add(assignment.actor);
        if (!conflicts.has(assignment.actor)) {
          conflicts.set(assignment.actor, { actor: assignment.actor, first, second: index });
        }
      }
    }
  });

  let totalTakes = 0;
  const planned: AgendaConvocation[] = convocations.map((convocation, index) => {
    const assignments = convocation.assignments.map((assignment) => {
      const rate = Math.max(1, assignment.takesPerHour || defaultTakesPerHour);
      const endMinute = estimatedEnd(assignment.startMinute, assignment.takes, rate);
      totalTakes += assignment.takes;
      return {
        ...assignment,
        takesPerHour: rate,
        endMinute,
        status: duplicates.has(assignment.actor) && seen.get(assignment.actor) !== index ? "conflict" : "confirmed",
      } as const;
    });
    const ends = assignments
      .map((assignment) => assignment.endMinute)
      .filter((value): value is number => value !== undefined);
    const starts = assignments.map((assignment) => assignment.startMinute);
    const firstStart = starts.length ? Math.min(...starts) : 0;
    const endMinute = ends.length ? Math.max(...ends) : null;
    const usagePercent =
      endMinute === null ? 0 : Math.min(100, Math.round(((endMinute - firstStart) / 480) * 100));
    return {
      ...convocation,
      assignments,
      totalTakes: assignments.reduce((sum, assignment) => sum + assignment.takes, 0),
      endMinute,
      usagePercent,
    };
  });

  return {
    convocations: planned,
    conflicts: Array.from(conflicts.values()),
    totalTakes,
    remainingTakes: Math.max(0, projectTotal - totalTakes),
  };
}

export function agendaHasConflict(plan: AgendaPlan, index: number, actor: string): boolean {
  return plan.conflicts.some(
    (conflict) =>
      conflict.actor === actor && (conflict.first === index || conflict.second === index),
  );
}
