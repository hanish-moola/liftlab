import { GUARDRAILS } from "../config";
import { restartWeightKg } from "../guardrails";
import { weightedSets, workingSets } from "../history";
import { goalFor } from "../live";
import { pausedSince, type RustContext } from "../rust/value";
import { orderedWorkouts } from "../settle/resolve";
import { daysBetween, weekBounds } from "../time";
import type { Goal, Line } from "../types";
import { compareKg } from "../units";

// A primary muscle counts once per training day, even across split workouts.
const groups = [
  ["chest"], ["shoulders"], ["abdominals", "abs", "core"],
  ["biceps", "triceps", "forearms"], ["upper_back", "lower_back", "lats", "traps", "back"],
  ["glutes"], ["quadriceps", "quads", "hamstrings", "calves", "abductors", "adductors"],
];

interface Input extends RustContext {
  now: number;
  goals: readonly Goal[];
  lines: readonly Line[];
}

// Recompute from this lifter’s current log so corrections also correct badges.
export function habitBadges(context: Input) {
  const { lifterId, timeZone, goals, lines, now } = context;
  const history = orderedWorkouts(context.history, lifterId);
  const badges = {
    streak: false, balanced: false, comeback: false,
    step: lines.some(l => l.lifterId === lifterId && l.market === "step_up" &&
      l.status === "settled" && l.settledAt <= now && l.winner === "over"),
  };
  const last = new Map<string, number>();
  let week, target;
  let count = 0, streak = 0;
  let days = groups.map(() => new Set<number>());
  for (const workout of history) {
    const at = workout.startTime;
    if (at > now) break;
    const active = pausedSince(context, at) === null;
    // A pause suppresses awards but never changes the real comeback interval.
    const tops = new Map<string, number>();
    for (const { exercise: { templateId }, weightKg } of weightedSets(workout.sets)) {
      tops.set(templateId, Math.max(tops.get(templateId) ?? 0, weightKg));
    }
    for (const [id, top] of tops) {
      const previous = last.get(id);
      last.set(id, at);
      if (active && !badges.comeback && previous !== undefined &&
        daysBetween(previous, at, timeZone) >= GUARDRAILS.absenceDays) {
        const restart = restartWeightKg(history, id, at, timeZone);
        if (restart !== null && compareKg(top, restart) <= 0) badges.comeback = true;
      }
    }
    if (!active) continue;
    if (!week || at >= week.end) {
      const next = weekBounds(at, timeZone);
      if (week?.end !== next.start || !target || count < target) streak = 0;
      week = next;
      target = goalFor(goals, at, timeZone)?.targetWorkouts;
      count = 0;
      days = groups.map(() => new Set<number>());
    }
    count++;
    if (count === target) {
      streak++;
      if (streak >= GUARDRAILS.goalStreakWeeks) badges.streak = true;
    }
    if (badges.balanced) continue;
    const day = daysBetween(week.start, at, timeZone);
    for (const set of workingSets(workout.sets)) {
      if ((set.reps ?? 0) <= 0 && !set.exercise.type.endsWith("duration")) continue;
      const muscle = set.exercise.primaryMuscle?.toLowerCase().replaceAll(" ", "_");
      if (muscle) days[groups.findIndex(group => group.includes(muscle))]?.add(day);
    }
    badges.balanced = days.every(group => group.size >= GUARDRAILS.balancedWeekPerMuscle);
  }
  return badges;
}
