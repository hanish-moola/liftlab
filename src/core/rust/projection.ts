import { RUST } from "../config";
import { weekBounds } from "../time";
import type { Instant, RingLift } from "../types";
import { activeRingLifts, liftValue, pausedSince, ringSessions, type RustContext } from "./value";

/** Exact projection, before display rounding. It is independent of session awards. */
export function projectedPoints(value: number, weeksTrained: number): number {
  return value * (weeksTrained + RUST.projectionPriorHits) / RUST.projectionDivisor;
}

export interface LiftProjection {
  templateId: string;
  value: number;
  weeksTrained: number;
  projected: number;
}

export interface RingProjection {
  lifts: readonly LiftProjection[];
  total: number;
}

export function projectRing(context: RustContext, lifts: readonly RingLift[], now: Instant): RingProjection {
  const asOf = pausedSince(context, now) ?? now;
  // After resuming, the literal PRD formula counts fully paused weeks as empty weeks
  // within the last six full calendar weeks. Training during a pause is ignored.
  const firstWeek = weekBounds(asOf, context.timeZone, -RUST.projectionWeeks).start;
  const currentWeek = weekBounds(asOf, context.timeZone).start;
  let total = 0;

  const projections = activeRingLifts(context, lifts, now).map(({ templateId }) => {
    const value = liftValue(context, templateId, asOf);
    const weeks = new Set(
      ringSessions(context, templateId, currentWeek)
        .filter(session => session.startTime >= firstWeek)
        .map(session => weekBounds(session.startTime, context.timeZone).start)
    );
    const projected = projectedPoints(value, weeks.size);
    total += projected;
    return { templateId, value, weeksTrained: weeks.size, projected: Math.round(projected) };
  });

  return { lifts: projections, total: Math.round(total) };
}
