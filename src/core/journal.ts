import { LIFT } from "./config";
import { isBodyweight, topSet, volume, workingSets } from "./history";
import { orderedWorkouts } from "./settle/resolve";
import { weekBounds } from "./time";
import type { Exercise, Line, Side, Unit, Workout, WorkoutSet } from "./types";
import { fromKg } from "./units";

export interface JournalSource {
  lifterId: string;
  timeZone: string;
  unit: Unit;
  workouts: readonly Workout[];
  exercises: readonly Exercise[];
  lines: readonly (Pick<Line, "lifterId" | "status" | "market" | "workoutId"> & {
    templateId?: string;
    winner?: Side | null;
  })[];
}

export interface LiftEntry {
  workoutId: string;
  startTime: number;
  sets: WorkoutSet[];
  top: WorkoutSet | null;
  estimatedMax: number | null;
  volume: number;
  mark?: string;
}

export interface LiftHistory {
  exercise: Exercise;
  entries: LiftEntry[];
}

function liftEntry(workout: Workout, sets: WorkoutSet[], unit: Unit): LiftEntry {
  const top = topSet(sets);
  // Assistance isn't lifted weight. Compare reps only for unweighted lifts.
  const best = top ?? workingSets(sets).reduce<WorkoutSet | null>((best, set) =>
    isBodyweight(set.exercise) && (set.reps ?? 0) > (best?.reps ?? 0) ? set : best, null);
  return {
    workoutId: workout.id, startTime: workout.startTime, sets, top: best,
    estimatedMax: top ? fromKg(top.weightKg, unit) * (1 + top.reps / LIFT.epleyDivisor) : null,
    volume: volume(sets, unit),
  };
}

/** Index once per snapshot. Keep warm-ups, non-rep exercises and even empty workouts in the log. */
export function journal(source: JournalSource) {
  const { workouts, lifterId, unit, exercises, lines } = source;
  const history = orderedWorkouts(workouts, lifterId).reverse();
  const lifts = new Map<string, LiftHistory>();
  const byWorkout = new Map<string, Map<string, LiftEntry>>();
  let total = 0;
  let sets = 0;
  const sessions = history.map(workout => {
    const groups = new Map<string, WorkoutSet[]>();
    for (const set of workout.sets) {
      const id = set.exercise.templateId;
      if (!groups.has(id)) groups.set(id, []);
      groups.get(id)!.push(set);
    }
    const entries = new Map<string, LiftEntry>();
    let weight = 0;
    for (const [id, group] of groups) {
      if (!lifts.has(id)) lifts.set(id, { exercise: group[0]!.exercise, entries: [] });
      const entry = liftEntry(workout, group, unit);
      lifts.get(id)!.entries.push(entry);
      entries.set(id, entry);
      weight += entry.volume;
    }
    byWorkout.set(workout.id, entries);
    total += weight;
    sets += workout.sets.length;
    return { workout, volume: weight, entries };
  });
  // Catalog-only lifts can be selected before their first workout.
  for (const exercise of exercises) {
    if (!lifts.has(exercise.templateId)) lifts.set(exercise.templateId, { exercise, entries: [] });
  }

  const marks = new Map<string, string>();
  for (const line of lines) {
    if (line.lifterId !== lifterId || line.status !== "settled" || !line.workoutId || !line.winner) continue;
    const entries = byWorkout.get(line.workoutId);
    if (!entries) continue;
    const result = line.winner === "over" ? "Met" : "Missed";
    if (line.market === "session") marks.set(line.workoutId, result);
    if (line.market === "lift" && line.templateId) {
      const entry = entries.get(line.templateId);
      if (entry) entry.mark = result;
    }
  }
  return { history, sessions, total, sets, lifts, marks };
}

export type Journal = ReturnType<typeof journal>;

/** Input is newest first. Only resolve local midnights for weeks on the current page. */
export function byWeek(sessions: Journal["sessions"], timeZone: string) {
  const weeks: { start: number; sessions: Journal["sessions"] }[] = [];
  for (const session of sessions) {
    const last = weeks.at(-1);
    const time = session.workout.startTime;
    if (last && time >= last.start) last.sessions.push(session);
    else weeks.push({ start: weekBounds(time, timeZone).start, sessions: [session] });
  }
  return weeks;
}
