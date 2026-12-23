import { CALLS, EXERCISE_VOLUME_RULE_VERSION, HALF_LINE, ODDS, SESSION } from "../config";
import { hasTrainingSpike } from "../guardrails";
import { before, isEligibleExercise, median, sessionsByTemplate, volume } from "../history";
import type { Exercise, Line, NoLine, Workout } from "../types";

type VolumeOpening = Pick<Line, "id" | "lifterId" | "unit" | "timeZone" | "openedAt"> & { exercise: Exercise };
type OpenVolumeLine = Extract<Line, { market: "exercise_volume"; status: "open" }>;

export function openExerciseVolumeLine(history: readonly Workout[], opening: VolumeOpening): OpenVolumeLine | NoLine {
  const { id, lifterId, unit, timeZone, openedAt, exercise } = opening;
  const market = "exercise_volume";
  const past = before(history, openedAt);
  if (past.length && past[0]!.lifterId !== lifterId) {
    throw new Error("History must belong to the line's lifter");
  }
  if (!isEligibleExercise(exercise)) {
    return { kind: "no_line", market, reason: "ineligible_exercise" };
  }

  const volumes: number[] = [];
  for (const session of sessionsByTemplate(past, exercise.templateId)) {
    const value = volume(session.sets, unit);
    if (value > 0) volumes.push(value);
    if (volumes.length === SESSION.historyWorkouts) break;
  }
  if (volumes.length < SESSION.historyWorkouts) {
    return { kind: "no_line", market, reason: "insufficient_history", missing: SESSION.historyWorkouts - volumes.length };
  }
  // The spike guard covers the lifter's entire training load, across all exercises.
  if (hasTrainingSpike(past, openedAt, timeZone)) {
    return { kind: "no_line", market, reason: "spike" };
  }

  // Match Session's allowance for conversion error at whole-unit boundaries.
  const line = Math.floor(median(volumes)! + 1e-6) + HALF_LINE;
  return {
    kind: "line", market, templateId: exercise.templateId, status: "open",
    id, lifterId, unit, timeZone, openedAt, ruleVersion: EXERCISE_VOLUME_RULE_VERSION,
    line, winningNumber: Math.ceil(line), p: null, odds: { over: ODDS.even, under: ODDS.even },
    locksAt: null, expiresAt: openedAt + CALLS.noShowMs,
    settledAt: null, workoutId: null, resultValue: null, voidReason: null,
  };
}
