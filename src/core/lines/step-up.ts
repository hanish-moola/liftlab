import { CALLS, RECENT_SESSIONS, RULE_VERSION, STEP_UP } from "../config";
import { daysAway, hasTrainingSpike, isAbsenceBlocked } from "../guardrails";
import { before, isEligibleExercise, sessionsByTemplate, topSet, weightedSets, workingSets } from "../history";
import type { PastHistory } from "../history";
import { calculateOdds } from "../odds";
import type { Exercise, Instant, Line, NoLine, NoLineReason, Unit, Workout, WorkoutSet } from "../types";
import { compareKg, toKg } from "../units";

export interface StepUpLineInput {
  history: readonly Workout[];
  exercise: Exercise;
  lifterId: string;
  id: string;
  now: Instant;
  timeZone: string;
  unit: Unit;
}

type StepUpLine = Extract<Line, { market: "step_up"; status: "open" }>;
type StepUpTerms = Pick<StepUpLine, "templateId" | "recentBestKg" | "maxAllowedKg">;

function noLine(reason: NoLineReason): NoLine {
  return { kind: "no_line", market: "step_up", reason };
}

function isTrainingSet(set: WorkoutSet): boolean {
  return isEligibleExercise(set.exercise) && set.reps !== null && set.reps > 0;
}

/** Opening terms independent of historical odds. Reused at every replay cutoff. */
function earnedTerms(
  past: PastHistory, templateId: string, now: Instant, timeZone: string, unit: Unit,
): StepUpTerms | NoLine {
  if (isAbsenceBlocked(daysAway(past, templateId, now, timeZone))) return noLine("absence");

  const sessions = sessionsByTemplate(past, templateId)
    .filter(session => session.sets.some(isTrainingSet))
    .slice(0, RECENT_SESSIONS);
  if (sessions.length < RECENT_SESSIONS) {
    return { ...noLine("insufficient_history"), missing: RECENT_SESSIONS - sessions.length };
  }

  const topWeights = sessions.flatMap(session => {
    const top = topSet(session.sets);
    return top ? [top.weightKg] : [];
  });
  if (!topWeights.length) return noLine("step_up_not_earned");

  const recentBestKg = Math.max(...topWeights);
  const qualifyingSessions = sessions.filter(session =>
    weightedSets(session.sets).some(set =>
      compareKg(set.weightKg, recentBestKg) === 0 && set.reps >= STEP_UP.qualifyingReps,
    ),
  );
  if (qualifyingSessions.length < STEP_UP.requiredSessions) return noLine("step_up_not_earned");

  const maxAllowedKg = Math.max(
    recentBestKg * STEP_UP.maxJumpMultiplier,
    recentBestKg + toKg(STEP_UP.minJumpAllowance[unit], unit),
  );
  return { templateId, recentBestKg, maxAllowedKg };
}

/** Classify a historical attempt for the odds estimate. Excessive jumps are void. */
function historicalHit(sets: readonly WorkoutSet[], terms: StepUpTerms): boolean | null {
  const matching = workingSets(sets).filter(set =>
    set.exercise.templateId === terms.templateId && isEligibleExercise(set.exercise),
  );
  // Every measured working set matters for the jump limit, even with too few reps to win.
  if (matching.some(set => set.weightKg !== null && Number.isFinite(set.weightKg) &&
    compareKg(set.weightKg, terms.maxAllowedKg) > 0)) return null;

  return weightedSets(matching).some(set =>
    compareKg(set.weightKg, terms.recentBestKg) > 0 && set.reps >= STEP_UP.winReps,
  );
}

/** Replay each past workout at its start, across all lifts in the lifter's history. */
function pastOdds(past: PastHistory, timeZone: string, unit: Unit) {
  let hits = 0;
  let tries = 0;

  for (const workout of past) {
    const prior = before(past, workout.startTime);
    if (hasTrainingSpike(prior, workout.startTime, timeZone)) continue;

    const templates = new Set(workingSets(workout.sets).filter(isTrainingSet)
      .map(set => set.exercise.templateId));
    for (const templateId of templates) {
      const terms = earnedTerms(prior, templateId, workout.startTime, timeZone, unit);
      if ("kind" in terms) continue;

      const hit = historicalHit(workout.sets, terms);
      if (hit === null) continue;
      tries++;
      if (hit) hits++;
    }
  }

  return calculateOdds(hits, tries, "step_up");
}

/** Open a Step-up line using a single lifter's strictly prior workouts. */
export function openStepUpLine({
  history, exercise, lifterId, id, now, timeZone, unit,
}: StepUpLineInput): StepUpLine | NoLine {
  const past = before(history, now);
  if (past.some(workout => workout.lifterId !== lifterId)) {
    throw new Error("History must belong to the line's lifter");
  }
  if (!isEligibleExercise(exercise)) return noLine("ineligible_exercise");

  const terms = earnedTerms(past, exercise.templateId, now, timeZone, unit);
  if ("kind" in terms) return terms;
  if (hasTrainingSpike(past, now, timeZone)) return noLine("spike");

  return {
    kind: "line", market: "step_up", status: "open", id, lifterId,
    ...terms, ...pastOdds(past, timeZone, unit),
    unit, timeZone, ruleVersion: RULE_VERSION, openedAt: now,
    locksAt: null, expiresAt: now + CALLS.noShowMs,
    settledAt: null, workoutId: null, resultValue: null, voidReason: null,
  };
}
