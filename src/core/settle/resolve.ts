import { CALLS, STEP_UP } from "../config";
import { daysAway, isAbsenceBlocked } from "../guardrails";
import { isEligibleExercise, volume, weightedSets, workingSets } from "../history";
import { weekBounds } from "../time";
import type { Evidence, Instant, Line, Outcome, Pause, Side, VoidReason, Workout, WorkoutSet } from "../types";
import { compareKg, fromKg } from "../units";
import { mondayLock } from "./calls";

function evidence(workout: Workout, sets: readonly WorkoutSet[]): Evidence {
  return { workoutId: workout.id, setIds: sets.map(set => set.id) };
}

function settled(winner: Side, resultValue: number, now: Instant, evidence: readonly Evidence[]): Outcome {
  return { status: "settled", winner, resultValue, settledAt: now, voidReason: null,
    workoutId: evidence.at(-1)?.workoutId ?? null, evidence };
}

export function voidOutcome(
  reason: VoidReason, now: Instant, evidence: readonly Evidence[] = [], resultValue: number | null = null,
): Outcome {
  return { status: "void", winner: null, resultValue, settledAt: now, voidReason: reason,
    workoutId: evidence.at(-1)?.workoutId ?? null, evidence };
}

/** Canonical workout history belongs to one lifter; duplicate deliveries count once. */
export function orderedWorkouts(workouts: readonly Workout[], lifterId: string): Workout[] {
  const byId = new Map<string, Workout>();
  for (const workout of workouts) {
    if (workout.lifterId !== lifterId) continue;
    const previous = byId.get(workout.id);
    if (!previous || workout.updatedAt >= previous.updatedAt) byId.set(workout.id, workout);
  }
  return [...byId.values()].sort((a, b) => a.startTime - b.startTime || a.id.localeCompare(b.id));
}

function liftSets(workout: Workout, templateId: string): WorkoutSet[] {
  return workingSets(workout.sets).filter(set => set.exercise.templateId === templateId && isEligibleExercise(set.exercise));
}

/** Resolve the specified workout for a non-Week market, or return null if it does not qualify. */
export function resolveWorkout(
  line: Line, workout: Workout, history: readonly Workout[], now: Instant,
): Outcome | null {
  if (workout.lifterId !== line.lifterId || line.market === "week") return null;
  if (line.market === "session" || line.market === "exercise_volume") {
    const sets = weightedSets(workout.sets).filter(set =>
      line.market === "session" || set.exercise.templateId === line.templateId);
    if (!sets.length) return null;
    const result = volume(sets, line.unit);
    return settled(result > line.line ? "over" : "under", result, now, [evidence(workout, sets)]);
  }

  const sets = liftSets(workout, line.templateId);
  const trained = sets.filter(set => set.reps !== null && set.reps > 0);
  if (!trained.length) return null;
  if (isAbsenceBlocked(daysAway(history.filter(item => item.lifterId === line.lifterId),
    line.templateId, workout.startTime, line.timeZone))) {
    return voidOutcome("absence", now, [evidence(workout, trained)]);
  }
  const weighted = weightedSets(sets);
  if (line.market === "lift") {
    const reached = weighted.filter(set => compareKg(set.weightKg, line.calledKg) >= 0);
    if (!reached.length) return voidOutcome("weight_not_reached", now, [evidence(workout, trained)]);
    const reps = Math.max(...reached.map(set => set.reps));
    return settled(reps > line.line ? "over" : "under", reps, now, [evidence(workout, reached)]);
  }

  // Any eligible working attempt above the stored limit voids the market, even with too few reps to win.
  const jumps = sets.filter(set => set.weightKg !== null && Number.isFinite(set.weightKg) &&
    compareKg(set.weightKg, line.maxAllowedKg) > 0);
  if (jumps.length) return voidOutcome("excessive_jump", now, [evidence(workout, jumps)]);
  const qualifying = weighted.filter(set => set.reps >= STEP_UP.winReps);
  const bestKg = Math.max(0, ...qualifying.map(set => set.weightKg));
  const winner = compareKg(bestKg, line.recentBestKg) > 0 ? "over" : "under";
  return settled(winner, fromKg(bestKg, line.unit), now, [evidence(workout, trained)]);
}

function firstPause(line: Line, pauses: readonly Pause[], now: Instant): Instant {
  return pauses.reduce((first, pause) => pause.lifterId === line.lifterId && pause.start <= now &&
    (pause.end === null || pause.end > line.openedAt)
    ? Math.min(first, Math.max(pause.start, line.openedAt)) : first, Infinity);
}

export function lineCutoff(line: Line, pauses: readonly Pause[], now: Instant): { end: Instant; reason: "paused" | "no_show" } {
  const pause = firstPause(line, pauses, now);
  const expires = line.market === "week" ? weekBounds(line.openedAt, line.timeZone).end
    : Math.min(line.expiresAt, line.openedAt + CALLS.noShowMs);
  return { end: Math.min(pause, expires), reason: pause < expires ? "paused" : "no_show" };
}

/** Resolve from the known workout starts, including workouts synced after their cutoff. */
export function resolveLine(line: Line, workouts: readonly Workout[], pauses: readonly Pause[], now: Instant): Line {
  const history = orderedWorkouts(workouts, line.lifterId);
  const cutoff = lineCutoff(line, pauses, now);
  const candidates = history.filter(workout => workout.startTime >= line.openedAt &&
    workout.startTime < cutoff.end && workout.startTime <= now);

  if (line.market === "week") {
    const locksAt = Math.min(mondayLock(line), line.locksAt ?? Infinity, candidates[0]?.startTime ?? Infinity);
    const counted = candidates.slice(0, line.goal);
    const trace = counted.map(workout => evidence(workout, []));
    const count = counted.length;
    const winner = count > line.line ? "over" : "under";
    if (cutoff.reason === "paused") {
      const outcome = winner === "over" ? settled(winner, count, now, trace) : voidOutcome("paused", now, trace, count);
      return { ...line, locksAt, ...outcome };
    }
    if (now >= cutoff.end) return { ...line, locksAt, ...settled(winner, count, now, trace) };
    return { ...line, locksAt };
  }

  for (const workout of candidates) {
    const outcome = resolveWorkout(line, workout, history, now);
    if (outcome) return { ...line, locksAt: workout.startTime, ...outcome };
  }
  if (now >= cutoff.end) return { ...line, ...voidOutcome(cutoff.reason, now) };
  return line;
}
