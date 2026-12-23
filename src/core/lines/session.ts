import { CALLS, HALF_LINE, ODDS, RULE_VERSION, SESSION } from "../config";
import { hasTrainingSpike } from "../guardrails";
import { before, median, volume } from "../history";
import type { Line, NoLine, Workout } from "../types";

type SessionOpening = Pick<Line, "id" | "lifterId" | "unit" | "timeZone" | "openedAt">;
type OpenSessionLine = Extract<Line, { market: "session"; status: "open" }>;

/** Estimate the next workout's volume in the unit that will be stored on the line. */
export function openSessionLine(history: readonly Workout[], opening: SessionOpening): OpenSessionLine | NoLine {
  const { id, lifterId, unit, timeZone, openedAt } = opening;
  const past = before(history, openedAt);
  if (past.length && past[0]!.lifterId !== lifterId) {
    throw new Error("History must belong to the line's lifter");
  }
  // D20: only workouts with positive eligible volume count toward the history.
  const volumes: number[] = [];
  for (const workout of past) {
    const workoutVolume = volume(workout.sets, unit);
    if (workoutVolume > 0) volumes.push(workoutVolume);
    if (volumes.length === SESSION.historyWorkouts) break;
  }
  if (volumes.length < SESSION.historyWorkouts) {
    return {
      kind: "no_line", market: "session", reason: "insufficient_history",
      missing: SESSION.historyWorkouts - volumes.length,
    };
  }
  if (hasTrainingSpike(past, openedAt, timeZone)) {
    return { kind: "no_line", market: "session", reason: "spike" };
  }

  const estimate = median(volumes)!;
  // Avoid flooring an exact whole-unit volume one unit too low because of
  // accumulated floating-point error in the sum and unit conversion.
  const line = Math.floor(estimate + 1e-6) + HALF_LINE;
  return {
    kind: "line", market: "session", status: "open",
    id, lifterId, unit, timeZone, openedAt, ruleVersion: RULE_VERSION,
    line, winningNumber: Math.ceil(line), p: null,
    odds: { over: ODDS.even, under: ODDS.even },
    locksAt: null, expiresAt: openedAt + CALLS.noShowMs,
    settledAt: null, workoutId: null, resultValue: null, voidReason: null,
  };
}
