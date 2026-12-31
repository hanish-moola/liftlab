import type { Exercise, Instant, Unit, Workout, WorkoutSet } from "./types";
import { compareKg, fromKg } from "./units";

declare const cutoffApplied: unique symbol;
export type PastHistory = readonly Workout[] & { readonly [cutoffApplied]: true };

/**
 * Line history includes workouts that started strictly before opening,
 * newest first, even if they were imported into Hevy or edited later.
 */
export function before(history: readonly Workout[], openedAt: Instant): PastHistory {
  const past = history.filter(({ startTime }) => startTime < openedAt);
  if (past.some(workout => workout.lifterId !== past[0]?.lifterId)) {
    throw new Error("History must belong to one lifter");
  }
  past.sort((a, b) => b.startTime - a.startTime);
  return Object.freeze(past) as PastHistory;
}

export function isAssisted(exercise: Exercise): boolean {
  return exercise.type === "bodyweight_assisted_reps";
}

export function isBodyweight(exercise: Exercise): boolean {
  return exercise.type === "reps_only" || exercise.type === "bodyweight_reps" || isAssisted(exercise);
}

export function isEligibleExercise(exercise: Exercise): boolean {
  return exercise.type === "weight_reps";
}

export function workingSets(sets: readonly WorkoutSet[]): WorkoutSet[] {
  return sets.filter(set => set.type !== "warmup");
}

export interface LiftSession {
  workoutId: string;
  startTime: Instant;
  sets: readonly WorkoutSet[];
}

/** Keep all working sets for spike, absence and ring checks, even unweighted ones. */
export function sessionsByTemplate(history: PastHistory, templateId: string): LiftSession[] {
  const sessions: LiftSession[] = [];
  for (const { id, startTime, sets } of history) {
    const matching = workingSets(sets).filter(set => set.exercise.templateId === templateId);
    if (matching.length) sessions.push({ workoutId: id, startTime, sets: matching });
  }
  return sessions;
}

export type WeightedSet = WorkoutSet & {
  readonly weightKg: number;
  readonly reps: number;
};

/** For top sets and volume. Inspect all working sets for excessive jumps. */
export function weightedSets(sets: readonly WorkoutSet[]): WeightedSet[] {
  return workingSets(sets).filter((set): set is WeightedSet =>
    isEligibleExercise(set.exercise) &&
    set.weightKg !== null && Number.isFinite(set.weightKg) && set.weightKg > 0 &&
    set.reps !== null && Number.isInteger(set.reps) && set.reps > 0
  );
}

export function topSet(sets: readonly WorkoutSet[]): WeightedSet | null {
  const candidates = weightedSets(sets);
  // Anchor ties to the actual maximum so a chain of near ties cannot drift.
  const maxKg = candidates.reduce((max, set) => Math.max(max, set.weightKg), 0);
  let best: WeightedSet | null = null;
  for (const set of candidates) {
    if (compareKg(set.weightKg, maxKg) !== 0) continue;
    if (
      !best ||
      set.reps > best.reps ||
      (set.reps === best.reps && set.weightKg > best.weightKg)
    ) {
      best = set;
    }
  }
  return best;
}

export function volume(sets: readonly WorkoutSet[], unit: Unit = "kg"): number {
  const kg = weightedSets(sets).reduce((sum, set) => sum + set.weightKg * set.reps, 0);
  return fromKg(kg, unit);
}

export function median(values: readonly number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}
