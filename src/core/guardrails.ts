import { DAYS_PER_WEEK, GUARDRAILS, RECENT_SESSIONS } from "./config";
import { before, isEligibleExercise, median, sessionsByTemplate, topSet, workingSets } from "./history";
import { daysBetween } from "./time";
import type { Instant, Workout, WorkoutSet } from "./types";

function hasPositiveReps(set: WorkoutSet): boolean {
  return set.reps !== null && set.reps > 0;
}

function liftSessions(history: readonly Workout[], templateId: string, now: Instant) {
  return sessionsByTemplate(before(history, now), templateId).filter(session =>
    session.sets.some(set => isEligibleExercise(set.exercise) && hasPositiveReps(set)),
  );
}

/** Real local calendar days since the last eligible working session with positive reps. Pauses do not affect this. */
export function daysAway(
  history: readonly Workout[], templateId: string, now: Instant, timeZone: string,
): number | null {
  const last = liftSessions(history, templateId, now)[0];
  return last ? daysBetween(last.startTime, now, timeZone) : null;
}

/** A lift with no history has no known absence. History requirements apply separately. */
export function isAbsenceBlocked(days: number | null): boolean {
  return days !== null && days >= GUARDRAILS.absenceDays;
}

/** Return an unrounded restart weight in kg, when an absence and measured baseline exist.
 * The screen must round down after converting to the lifter's display unit.
 */
export function restartWeightKg(
  history: readonly Workout[], templateId: string, now: Instant, timeZone: string,
): number | null {
  const sessions = liftSessions(history, templateId, now);
  const last = sessions[0];
  if (!last) return null;

  const days = daysBetween(last.startTime, now, timeZone);
  if (!isAbsenceBlocked(days)) return null;

  const topWeights = sessions.slice(0, RECENT_SESSIONS).flatMap(session => {
    const top = topSet(session.sets);
    return top ? [top.weightKg] : [];
  });
  const baseline = median(topWeights);
  if (baseline === null) return null;

  const ratio = days <= GUARDRAILS.restartThroughDays
    ? GUARDRAILS.restartRatio : GUARDRAILS.longRestartRatio;
  return baseline * ratio;
}

/** Compare the latest calendar-day window (including today) to the preceding weeks. */
export function hasTrainingSpike(history: readonly Workout[], now: Instant, timeZone: string): boolean {
  const baselineDays = GUARDRAILS.spikeBaselineWeeks * DAYS_PER_WEEK;
  const windowDays = GUARDRAILS.spikeDays + baselineDays;
  let recentSets = 0;
  let baselineSets = 0;

  for (const workout of before(history, now)) {
    const days = daysBetween(workout.startTime, now, timeZone);
    if (days >= windowDays) break;

    // Working sets with positive reps contribute, including unweighted exercises.
    const count = workingSets(workout.sets).filter(hasPositiveReps).length;
    if (days < GUARDRAILS.spikeDays) recentSets += count;
    else baselineSets += count;
  }

  // Divide by the full number of baseline weeks, so empty weeks contribute zero.
  const weeklyAverage = baselineSets / GUARDRAILS.spikeBaselineWeeks;
  return recentSets > weeklyAverage * GUARDRAILS.spikeMultiplier;
}
