import { RUST } from "../config";
import { before, isBodyweight, sessionsByTemplate, type LiftSession } from "../history";
import { daysBetween, weekBounds } from "../time";
import type { Exercise, Instant, Pause, RingLift, Workout } from "../types";

export interface RustContext {
  readonly lifterId: string;
  readonly timeZone: string;
  readonly history: readonly Workout[];
  readonly pauses: readonly Pause[];
}

export function rustValue(daysAway: number): number {
  const lost = Math.floor(Math.max(0, daysAway - RUST.graceDays) / RUST.daysPerPoint);
  return Math.max(RUST.floor, RUST.fresh - lost);
}

function lifterPauses(context: RustContext): Pause[] {
  return context.pauses
    .filter(pause => pause.lifterId === context.lifterId)
    .sort((a, b) => a.start - b.start);
}

/** Start of the continuous pause containing now, or null when active. */
export function pausedSince(context: RustContext, now: Instant): Instant | null {
  let start: Instant | null = null;
  let end = -Infinity;
  for (const pause of lifterPauses(context)) {
    if (pause.start > now) break;
    if (pause.start > end) start = pause.start;
    end = Math.max(end, pause.end ?? Infinity);
  }
  return now < end ? start : null;
}

/** Count local calendar days outside the union of the lifter's pause intervals. */
export function rustDaysBetween(context: RustContext, from: Instant, to: Instant): number {
  let cursor = from;
  let days = 0;
  for (const pause of lifterPauses(context)) {
    if (pause.start >= to) break;
    const end = Math.min(to, pause.end ?? to);
    if (end <= cursor) continue;
    if (pause.start > cursor) days += daysBetween(cursor, pause.start, context.timeZone);
    cursor = end;
  }
  return days + daysBetween(cursor, to, context.timeZone);
}

/** The ring accepts every rep-logged exercise, regardless of weight. */
function isRingEligibleExercise(exercise: Exercise): boolean {
  return exercise.type === "weight_reps" || isBodyweight(exercise);
}

/** Any eligible working set marks training. Training during a pause is ignored entirely. */
export function ringSessions(context: RustContext, templateId: string, now: Instant): LiftSession[] {
  const history = before(context.history.filter(workout => workout.lifterId === context.lifterId), now);
  return sessionsByTemplate(history, templateId).flatMap(session => {
    const sets = session.sets.filter(set => isRingEligibleExercise(set.exercise));
    return sets.length && pausedSince(context, session.startTime) === null ? [{ ...session, sets }] : [];
  });
}

/** Includes training before the lift was selected, even for a newly swapped-in lift. */
export function liftValue(context: RustContext, templateId: string, now: Instant): number {
  const last = ringSessions(context, templateId, now)[0];
  return last ? rustValue(rustDaysBetween(context, last.startTime, now)) : RUST.fresh;
}

export function activeRingLifts(
  context: RustContext, lifts: readonly RingLift[], now: Instant,
): RingLift[] {
  return lifts.filter(lift =>
    lift.lifterId === context.lifterId && lift.addedAt <= now &&
    (lift.removedAt === null || now < lift.removedAt)
  );
}

type SelectionResult =
  | { ok: true; lifts: readonly RingLift[] }
  | { ok: false; reason: "ineligible_exercise" | "already_selected" | "ring_full" | "lift_not_selected" | "weekly_swap_limit" };

/** Add an eligible lift or replace one. Preserve membership history for past payouts. */
export function selectRingLift(
  context: RustContext,
  lifts: readonly RingLift[],
  exercise: Exercise,
  now: Instant,
  replaceTemplateId?: string,
): SelectionResult {
  if (!isRingEligibleExercise(exercise)) return { ok: false, reason: "ineligible_exercise" };
  const active = activeRingLifts(context, lifts, now);
  if (active.some(lift => lift.templateId === exercise.templateId)) {
    return { ok: false, reason: "already_selected" };
  }

  let outgoing: RingLift | undefined;
  if (replaceTemplateId !== undefined) {
    outgoing = active.find(lift => lift.templateId === replaceTemplateId);
    if (!outgoing) return { ok: false, reason: "lift_not_selected" };
    const week = weekBounds(now, context.timeZone);
    const swaps = lifts.filter(lift =>
      lift.lifterId === context.lifterId && lift.removedAt !== null &&
      lift.removedAt >= week.start && lift.removedAt <= now
    ).length;
    if (swaps >= RUST.swapsPerWeek) return { ok: false, reason: "weekly_swap_limit" };
  } else if (active.length >= RUST.maxLifts) {
    return { ok: false, reason: "ring_full" };
  }

  return {
    ok: true,
    lifts: [
      ...lifts.map(lift => lift === outgoing ? { ...lift, removedAt: now } : lift),
      { lifterId: context.lifterId, templateId: exercise.templateId, addedAt: now, removedAt: null },
    ],
  };
}
