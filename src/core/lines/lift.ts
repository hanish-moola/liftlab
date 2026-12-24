import { CALLS, HALF_LINE, LIFT, ODDS, RECENT_SESSIONS, RULE_VERSION } from "../config";
import { daysAway, isAbsenceBlocked } from "../guardrails";
import {
  before, isEligibleExercise, median, sessionsByTemplate, topSet, weightedSets,
  type PastHistory,
} from "../history";
import type { Exercise, Instant, Line, NoLine, Unit, Workout } from "../types";
import { compareKg } from "../units";

export interface LiftLineInput {
  id: string;
  lifterId: string;
  exercise: Exercise;
  calledKg: number;
  history: readonly Workout[];
  openedAt: Instant;
  timeZone: string;
  unit: Unit;
}

function recentTops(history: PastHistory, templateId: string) {
  return sessionsByTemplate(history, templateId)
    .filter(session => session.sets.some(set =>
      isEligibleExercise(set.exercise) && set.reps !== null && set.reps > 0,
    ))
    .slice(0, RECENT_SESSIONS)
    .map(session => topSet(session.sets));
}

/** Use the prior session's top weight for Replay, backtests and bias correction. */
export function historicalCalledKg(
  history: readonly Workout[], exercise: Exercise, openedAt: Instant,
): number | null {
  if (!isEligibleExercise(exercise)) return null;
  return recentTops(before(history, openedAt), exercise.templateId)[0]?.weightKg ?? null;
}

function noLine(reason: NoLine["reason"]): NoLine {
  return { kind: "no_line", market: "lift", reason };
}

/** Remove floating-point noise at whole-rep boundaries before range checks or flooring. */
function snapReps(value: number): number {
  const whole = Math.round(value);
  const tolerance = Number.EPSILON * (LIFT.epleyDivisor + Math.abs(value));
  return Math.abs(value - whole) <= tolerance ? whole : value;
}

function rawEstimate(
  history: PastHistory, exercise: Exercise, calledKg: number, openedAt: Instant, timeZone: string,
): { estimate: number } | NoLine {
  if (!isEligibleExercise(exercise)) return noLine("ineligible_exercise");

  const tops = recentTops(history, exercise.templateId).filter(top => top !== null);
  if (tops.length < RECENT_SESSIONS) {
    return { ...noLine("insufficient_history"), missing: RECENT_SESSIONS - tops.length };
  }

  if (isAbsenceBlocked(daysAway(history, exercise.templateId, openedAt, timeZone))) {
    return noLine("absence");
  }

  const weights = tops.map(top => top.weightKg);
  if (
    !Number.isFinite(calledKg) || calledKg <= 0 ||
    compareKg(calledKg, Math.min(...weights) * LIFT.minWeightRatio) < 0 ||
    compareKg(calledKg, Math.max(...weights) * LIFT.maxWeightRatio) > 0
  ) {
    return noLine("weight_out_of_range");
  }

  // Scale the Epley estimate by its divisor to avoid premature division and
  // preserve exact rep counts when the called weight matches the top weights.
  const scaledMax = median(tops.map(top => top.weightKg * (LIFT.epleyDivisor + top.reps)))!;
  const implied = snapReps(scaledMax / calledKg - LIFT.epleyDivisor);
  if (!Number.isFinite(implied) || implied < LIFT.minImpliedReps || implied > LIFT.maxImpliedReps) {
    return noLine("implied_reps_out_of_range");
  }

  const medianReps = median(tops.map(top => top.reps))!;
  return { estimate: snapReps(implied * LIFT.impliedShare + medianReps * (1 - LIFT.impliedShare)) };
}

function historicalBias(history: PastHistory, timeZone: string): number {
  const residuals: number[] = [];
  for (const workout of history) {
    const sets = weightedSets(workout.sets);
    const exercises = new Map(sets.map(set => [set.exercise.templateId, set.exercise]));
    if (!exercises.size) continue;
    const past = before(history, workout.startTime);

    for (const exercise of exercises.values()) {
      const calledKg = historicalCalledKg(past, exercise, workout.startTime);
      if (calledKg === null) continue;

      const result = rawEstimate(past, exercise, calledKg, workout.startTime, timeZone);
      if ("kind" in result) continue;

      // The historical line is scored with the best reps at the called weight
      // or above. Sessions that never reach the weight contribute no residual.
      const reached = sets.filter(set =>
        set.exercise.templateId === exercise.templateId && compareKg(set.weightKg, calledKg) >= 0,
      );
      if (!reached.length) continue;

      const actual = Math.max(...reached.map(set => set.reps));
      residuals.push(actual - result.estimate);
      if (residuals.length === LIFT.biasWindow) return median(residuals)!;
    }
  }
  return residuals.length >= LIFT.biasMinimum ? median(residuals)! : 0;
}

/** Open a line with immutable terms based only on sessions before its opening. */
export function openLiftLine(input: LiftLineInput): Extract<Line, { market: "lift"; status: "open" }> | NoLine {
  const { id, lifterId, exercise, calledKg, history, openedAt, timeZone, unit } = input;
  const past = before(history, openedAt);
  if (past.some(workout => workout.lifterId !== lifterId)) {
    throw new Error("History must belong to the line's lifter");
  }

  const result = rawEstimate(past, exercise, calledKg, openedAt, timeZone);
  if ("kind" in result) return result;

  const { estimate } = result;
  const corrected = snapReps(estimate + historicalBias(past, timeZone));
  const line = Math.max(LIFT.minLine, Math.floor(corrected) + HALF_LINE);

  return {
    kind: "line", id, lifterId, market: "lift", templateId: exercise.templateId, calledKg,
    line, estimate, winningNumber: Math.ceil(line), p: null,
    unit, timeZone, ruleVersion: RULE_VERSION, openedAt, locksAt: null,
    expiresAt: openedAt + CALLS.noShowMs, odds: { over: ODDS.even, under: ODDS.even },
    status: "open", settledAt: null, workoutId: null, resultValue: null, voidReason: null,
  };
}
