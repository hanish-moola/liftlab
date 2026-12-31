import type { JournalSource } from "../../core/journal";
import { historicalCalledKg, openLiftLine } from "../../core/lines/lift";
import { openSessionLine } from "../../core/lines/session";
import { resolveWorkout } from "../../core/settle/resolve";
import type { Exercise, Line } from "../../core/types";
import { toKg } from "../../core/units";
import { sampleRing } from "../../sample/ring";

// A sixth fictional lift makes the off-rotation log and swap flow available in Sample.
const row: Exercise = {
  title: "Cable row", templateId: "sample-row", type: "weight_reps", primaryMuscle: "back",
};

export function sampleJournal() {
  const { context, unit, now, lifts } = sampleRing();
  const workouts = context.history.map((workout, index) => {
    const sets = [...workout.sets];
    if (index % 2) {
      sets.push({ id: "row", exercise: row, type: "normal", weightKg: toKg(75, unit), reps: 8 + index % 5 });
    }
    return { ...workout, sets };
  });
  const exercises = [...new Map(workouts.flatMap(w => w.sets.map(s => [s.exercise.templateId, s.exercise] as const))).values()];
  // Four invented calls on marks opened and resolved against this sample history.
  const lines: Line[] = [];
  const calls: JournalSource["calls"][number][] = [];
  const bench = exercises.find(e => e.templateId === "sample-bench")!;
  const { lifterId, timeZone } = context;
  for (const [offset, market] of [[1, "lift"], [2, "session"], [3, "lift"], [4, "session"]] as const) {
    const workout = workouts.at(-offset)!;
    const openedAt = workout.startTime - 1;
    const opening = { id: "sample-call-" + offset, lifterId, timeZone, unit, openedAt };
    const line = market === "session" ? openSessionLine(workouts, opening) : openLiftLine({
      ...opening, history: workouts, exercise: bench, calledKg: historicalCalledKg(workouts, bench, openedAt)!,
    });
    if (line.kind !== "line") continue;
    const outcome = resolveWorkout(line, workout, workouts, workout.updatedAt);
    if (outcome?.status !== "settled") continue;
    lines.push({ ...line, ...outcome, locksAt: workout.startTime });
    calls.push({ callerId: lifterId, lineId: line.id, result: outcome.winner === "over" ? "win" : "loss", voidReason: null });
  }
  return {
    lifterId, timeZone, pauses: context.pauses,
    workouts, exercises, lines, calls, unit, now, lifts, paused: false,
  };
}
