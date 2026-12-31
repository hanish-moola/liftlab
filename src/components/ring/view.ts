import { restartWeightKg } from "../../core/guardrails";
import { ringPayouts } from "../../core/rust/bank";
import { projectRing } from "../../core/rust/projection";
import { pausedSince, ringSessions, type RustContext } from "../../core/rust/value";
import { daysBetween, weekBounds } from "../../core/time";
import type { Exercise, Instant, RingLift, Unit } from "../../core/types";
import { fromKg } from "../../core/units";

type Candidate = { value: number; daysAway: number; paid: boolean };

export function trainNext<T extends Candidate>(lifts: readonly T[]): T | undefined {
  return lifts.filter(lift => !lift.paid)
    .sort((a, b) => a.value - b.value || b.daysAway - a.daysAway)[0];
}

interface RingInput {
  context: RustContext;
  lifts: readonly RingLift[];
  now: Instant;
  unit: Unit;
  exercises?: readonly Exercise[];
}

export function ringView({ context, lifts, now, unit, exercises }: RingInput) {
  const projection = projectRing(context, lifts, now);
  const week = weekBounds(now, context.timeZone);
  // Only qualification matters here. Earlier weeks affect bank amounts, never eligibility.
  const thisWeek = context.history.filter(workout => workout.startTime >= week.start);
  const paid = new Set(ringPayouts({ ...context, history: thisWeek }, lifts, now)
    .map(payout => payout.templateId));

  const rows = projection.lifts.map(lift => {
    const { templateId } = lift;
    // Ring sessions include bodyweight and assisted lifts, unlike weighted guardrails.
    const last = ringSessions(context, templateId, now)[0];
    const restart = restartWeightKg(context.history, templateId, now, context.timeZone);
    return {
      ...lift,
      title: last?.sets[0]?.exercise.title ?? exercises?.find(e => e.templateId === templateId)?.title ?? templateId,
      trained: !!last,
      daysAway: last ? daysBetween(last.startTime, now, context.timeZone) : 0,
      paid: paid.has(templateId),
      restart: restart === null ? null : `${Math.floor(fromKg(restart, unit))} ${unit}`,
    };
  });
  return { lifts: rows, total: projection.total, next: pausedSince(context, now) === null ? trainNext(rows) : undefined };
}

export type RingView = ReturnType<typeof ringView>;
