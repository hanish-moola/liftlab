import { LIFT } from "./config";
import { isBodyweight, topSet, volume, workingSets } from "./history";
import { orderedWorkouts } from "./settle/resolve";
import { weekBounds } from "./time";
import type { CallResult } from "./settle/settle";
import type { Call, Exercise, Line, Side, Unit, Workout, WorkoutSet } from "./types";
import { fromKg } from "./units";

export interface JournalSource {
  lifterId: string;
  timeZone: string;
  unit: Unit;
  workouts: readonly Workout[];
  exercises: readonly Exercise[];
  calls: readonly (Pick<Call, "lineId" | "callerId"> & {
    result: CallResult["result"] | null;
    voidReason: CallResult["voidReason"];
  })[];
  lines: readonly (Pick<Line, "id" | "lifterId" | "status" | "market" | "workoutId" | "settledAt"> & {
    templateId?: string;
    winner?: Side | null;
  })[];
}

export interface JournalMark {
  lineId: string;
  result: "Met" | "Missed";
  edited: boolean;
}

export interface LiftEntry {
  workoutId: string;
  startTime: number;
  sets: WorkoutSet[];
  top: WorkoutSet | null;
  estimatedMax: number | null;
  volume: number;
  marks: JournalMark[];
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
    estimatedMax: top ? fromKg(top.weightKg, unit) * (top.reps === 1 ? 1 : 1 + top.reps / LIFT.epleyDivisor) : null,
    volume: volume(sets, unit), marks: [],
  };
}

// Hevy set IDs are exerciseIndex:setIndex. Sort before grouping so both indices
// follow the workout order. Other sources already supply sets in order.
const setOrder = new Intl.Collator("en", { numeric: true });

/** Index once per snapshot. Keep warm-ups, non-rep exercises and even empty workouts in the log. */
export function journal(source: JournalSource) {
  const { workouts, lifterId, unit, exercises, lines, calls } = source;
  const history = orderedWorkouts(workouts, lifterId).reverse();
  const lifts = new Map<string, LiftHistory>();
  let total = 0;
  let sets = 0;
  const sessions = history.map(original => {
    const workout = original.sets.some(set => /^\d+:\d+$/.test(set.id))
      ? { ...original, sets: [...original.sets].sort((a, b) => setOrder.compare(a.id, b.id)) }
      : original;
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
    total += weight;
    sets += workout.sets.length;
    const marks: JournalMark[] = [];
    return { workout, volume: weight, entries, marks };
  });
  // Catalog-only lifts can be selected before their first workout.
  for (const exercise of exercises) {
    if (!lifts.has(exercise.templateId)) lifts.set(exercise.templateId, { exercise, entries: [] });
  }

  // A lifter can back the same line in several balances. Count it only once.
  const called = new Set(calls.filter(call => call.callerId === lifterId &&
    call.result !== "void" && !call.voidReason).map(call => call.lineId));
  const byWorkout = new Map(sessions.map(session => [session.workout.id, session]));
  for (const line of lines) {
    if (line.lifterId !== lifterId || line.status !== "settled" || !line.workoutId ||
        !line.winner || line.settledAt === null || !called.has(line.id)) continue;
    const session = byWorkout.get(line.workoutId);
    if (!session) continue;
    const mark: JournalMark = {
      lineId: line.id, result: line.winner === "over" ? "Met" : "Missed",
      edited: session.workout.updatedAt > line.settledAt,
    };
    if (line.market === "session") session.marks.push(mark);
    if (line.market === "lift" && line.templateId) {
      session.entries.get(line.templateId)?.marks.push(mark);
    }
  }
  const marks = sessions.flatMap(session => session.marks);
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
