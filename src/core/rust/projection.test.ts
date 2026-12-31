import { expect, test } from "vitest";
import type { Exercise, RingLift, Workout } from "../types";
import { ringPayouts } from "./bank";
import { projectedPoints, projectRing } from "./projection";
import type { RustContext } from "./value";

const day = (offset: number) => Date.UTC(2026, 0, 5 + offset, 12);
const press: Exercise = { templateId: "press", title: "Press", type: "weight_reps", primaryMuscle: "chest" };
const workout = (offset: number, exercise = press): Workout => ({
  id: String(offset), lifterId: "sample", startTime: day(offset), createdAt: day(offset), updatedAt: day(offset),
  sets: ["a", "b"].map(id => ({ id, exercise, type: "normal", weightKg: 50, reps: 5 })),
});
const ring: RingLift = { lifterId: "sample", templateId: press.templateId, addedAt: day(-100), removedAt: null };

function context(history: readonly Workout[]): RustContext {
  return { lifterId: "sample", history, pauses: [], timeZone: "UTC" };
}

test.each([[10, 0, 1.25], [10, 6, 8.75], [5, 0, 0.625], [8, 3, 4]])(
  "projection at value %i with %i full weeks trained is %f",
  (value, weeks, expected) => expect(projectedPoints(value, weeks)).toBe(expected),
);

test("projection counts distinct weeks from the last six full local weeks, with rounded lift and total display", () => {
  const history = [workout(-43), workout(-42), workout(-41), workout(-36), workout(-7), workout(-1),
    workout(0), workout(1), workout(-14, { ...press, type: "bodyweight_reps" })];
  const newLift = { ...ring, templateId: "new" };
  const removed = { ...ring, templateId: "removed", removedAt: day(-1) };
  const result = projectRing(context(history), [ring, newLift, removed], day(1));
  expect(result).toEqual({
    lifts: [
      { templateId: "press", value: 10, weeksTrained: 3, projected: 5 },
      { templateId: "new", value: 10, weeksTrained: 0, projected: 1 },
    ],
    total: 6,
  });
});

test("projection freezes during an ongoing pause and excludes training during it", () => {
  const history = [workout(-7), workout(-14), workout(7), workout(14)];
  const ctx = { ...context(history), pauses: [{ lifterId: "sample", start: day(0), end: null }] };
  expect(projectRing(ctx, [ring], day(40))).toEqual(projectRing(context(history), [ring], day(0)));
});

test("after a pause, the six-week projection counts paused weeks as empty even with logged training", () => {
  const history = [workout(-42), workout(-35), workout(-28), workout(-21), workout(-14), workout(-7)];
  const ctx = { ...context(history), pauses: [{ lifterId: "sample", start: day(-28), end: day(-7) }] };
  expect(projectRing(ctx, [ring], day(0))).toEqual({
    lifts: [{ templateId: "press", value: 10, weeksTrained: 3, projected: 5 }], total: 5,
  });
});

test("payout uses actual rust value regardless of the projection", () => {
  const ctx = context([workout(-49), workout(0)]);
  const lifts = [{ ...ring, addedAt: day(0) }];
  expect(projectRing(ctx, lifts, day(0))).toEqual({
    lifts: [{ templateId: "press", value: 5, weeksTrained: 0, projected: 1 }], total: 1,
  });
  expect(ringPayouts(ctx, lifts, day(1)).map(p => p.points)).toEqual([8]);
});
