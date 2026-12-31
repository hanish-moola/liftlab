import { topSet, volume } from "../../core/history";
import type { JournalSource } from "../../core/journal";
import type { Exercise } from "../../core/types";
import { toKg } from "../../core/units";
import { sampleRing } from "../../sample/ring";

// A sixth fictional lift makes the off-rotation log and swap flow available in Sample.
const row: Exercise = {
  title: "Cable row", templateId: "sample-row", type: "weight_reps", primaryMuscle: "back",
};

export function sampleJournal() {
  const { context, unit, now, lifts } = sampleRing();
  const lines: JournalSource["lines"][number][] = [];
  const workouts = context.history.map((workout, index) => {
    const sets = [...workout.sets];
    if (index % 2) {
      sets.push({ id: "row", exercise: row, type: "normal", weightKg: toKg(75, unit), reps: 8 + index % 5 });
    }
    // Fictional session and bench marks. Never saved or used for scoring.
    const result = { lifterId: context.lifterId, status: "settled", workoutId: workout.id } as const;
    if (index % 3) {
      lines.push({ ...result, market: "session", winner: volume(sets, unit) > 4000 ? "over" : "under" });
      const templateId = "sample-bench";
      const bench = topSet(sets.filter(set => set.exercise.templateId === templateId));
      if (bench) lines.push({ ...result, market: "lift", templateId, winner: bench.reps >= 10 ? "over" : "under" });
    }
    return { ...workout, sets };
  });
  const exercises = [...new Map(workouts.flatMap(w => w.sets.map(s => [s.exercise.templateId, s.exercise] as const))).values()];
  return {
    lifterId: context.lifterId, timeZone: context.timeZone, pauses: context.pauses,
    workouts, exercises, lines, unit, now, lifts, paused: false,
  };
}
