import { RUST } from "../config";
import { weekBounds } from "../time";
import type { Instant, RingLift } from "../types";
import { activeRingLifts, ringSessions, rustDaysBetween, rustValue, type RustContext } from "./value";

export interface RingPayout {
  readonly workoutId: string;
  readonly templateId: string;
  readonly startTime: Instant;
  readonly points: number;
  readonly baseValue: number;
  readonly bankPoints: number;
  readonly setIds: readonly string[];
}

interface Bank {
  membership: RingLift;
  openedAt: Instant;
  weekStart: Instant;
  remaining: number;
}

function payoutsForLift(
  context: RustContext, memberships: readonly RingLift[], templateId: string, now: Instant,
): RingPayout[] {
  const sessions = ringSessions(context, templateId, now)
    .sort((a, b) => a.startTime - b.startTime || a.workoutId.localeCompare(b.workoutId));
  const payouts: RingPayout[] = [];
  let previousSession: Instant | null = null;
  let paidWeek: Instant | null = null;
  let paidThisWeek = 0;
  let bank: Bank | null = null;

  for (const session of sessions) {
    const baseValue = previousSession === null
      ? RUST.fresh
      : rustValue(rustDaysBetween(context, previousSession, session.startTime));
    previousSession = session.startTime;

    const membership = activeRingLifts(context, memberships, session.startTime)[0];
    if (bank && (
      bank.membership !== membership ||
      rustDaysBetween(context, bank.openedAt, session.startTime) > RUST.bankExpiryDays
    )) bank = null;
    if (!membership) continue;

    const qualifying = session.sets.filter(set =>
      set.reps !== null && Number.isInteger(set.reps) && set.reps >= RUST.minReps
    );
    if (qualifying.length < RUST.minSets) continue;

    const weekStart = weekBounds(session.startTime, context.timeZone).start;
    if (paidWeek !== weekStart) paidThisWeek = 0;
    if (paidThisWeek >= RUST.payoutsPerLiftPerWeek) continue;

    let value: number = baseValue;
    let bankPoints: number;
    if (bank && weekStart > bank.weekStart) {
      value = RUST.fresh;
      bankPoints = bank.remaining;
      bank = null;
    } else {
      const lost = RUST.fresh - value;
      bankPoints = Math.ceil(lost * RUST.bankFirstShare);
      const remaining = lost - bankPoints;
      if (remaining > 0) bank = { membership, openedAt: session.startTime, weekStart, remaining };
    }

    payouts.push({
      workoutId: session.workoutId, templateId, startTime: session.startTime,
      points: value + bankPoints, baseValue: value, bankPoints,
      setIds: qualifying.map(set => set.id),
    });
    paidWeek = weekStart;
    paidThisWeek++;
  }
  return payouts;
}

/**
 * Derive session awards from canonical workout and ring membership history strictly
 * before now. Include removed memberships so changing the ring cannot erase earlier awards.
 * Each award identifies a workout and lift for the caller's ledger idempotency key.
 * Recomputed amounts may differ after historical edits. Callers must never rewrite
 * past awards from a recomputation.
 */
export function ringPayouts(
  context: RustContext, lifts: readonly RingLift[], now: Instant,
): RingPayout[] {
  const memberships = lifts.filter(lift => lift.lifterId === context.lifterId);
  const templates = new Set(memberships.map(lift => lift.templateId));
  return [...templates].flatMap(templateId =>
    payoutsForLift(context, memberships.filter(lift => lift.templateId === templateId), templateId, now)
  ).sort((a, b) => a.startTime - b.startTime || a.workoutId.localeCompare(b.workoutId) ||
    a.templateId.localeCompare(b.templateId));
}
