import { expect, test } from "vitest";
import type { Exercise, ExerciseType, Pause, RingLift, Workout } from "../types";
import { liftValue, ringSessions, rustDaysBetween, rustValue, selectRingLift, type RustContext } from "./value";

const day = (offset: number) => Date.UTC(2026, 0, 5 + offset, 12);
const press: Exercise = { templateId: "press", title: "Press", type: "weight_reps", primaryMuscle: "chest" };
const squat: Exercise = { ...press, templateId: "squat", title: "Squat" };
const row: Exercise = { ...press, templateId: "row", title: "Row" };
const ringLift = (exercise: Exercise): RingLift => ({
  lifterId: "sample", templateId: exercise.templateId, addedAt: day(0), removedAt: null,
});

function workout(at: number, exercise = press): Workout {
  return {
    id: String(at), lifterId: "sample", startTime: at, createdAt: at, updatedAt: at,
    sets: [{ id: "set", exercise, type: "normal", weightKg: 50, reps: 4 }],
  };
}

function context(history: readonly Workout[] = [], pauses: readonly Pause[] = []): RustContext {
  return { lifterId: "sample", timeZone: "UTC", history, pauses };
}

test.each([[0, 10], [14, 10], [20, 10], [21, 9], [28, 8], [35, 7], [42, 6], [49, 5], [200, 5]])(
  "RT18: %i days away gives value %i", (days, value) => expect(rustValue(days)).toBe(value),
);

test("RT22: a thirty-day pause adds no rust, including while the pause is ongoing", () => {
  const pause = { lifterId: "sample", start: day(20), end: day(50) };
  const history = [workout(day(0)), workout(day(30))];
  const ctx = context(history, [pause]);
  expect(ringSessions(ctx, press.templateId, day(51)).map(session => session.startTime)).toEqual([day(0)]);
  expect(rustDaysBetween(ctx, day(0), day(50))).toBe(20);
  expect(liftValue(ctx, press.templateId, day(50))).toBe(10);
  expect(liftValue(ctx, press.templateId, day(51))).toBe(9);
  expect(liftValue(context(history, [{ ...pause, end: null }]), press.templateId, day(100))).toBe(10);
});

test("days away use local dates and exclude the union of overlapping pauses", () => {
  const start = Date.parse("2026-03-07T23:00-05:00");
  const end = Date.parse("2026-03-10T00:00-04:00");
  const paused = { lifterId: "sample", start: start + 30 * 60_000, end: Date.parse("2026-03-09T01:00-04:00") };
  const ctx: RustContext = {
    ...context([], [paused, { ...paused, start: start - 60_000 }, { ...paused, lifterId: "another", end }]),
    timeZone: "America/New_York",
  };
  expect(rustDaysBetween(ctx, start, end)).toBe(1);
});

test("new lifts start at 10; history uses template IDs, prior eligible working sets and the same lifter", () => {
  const training = workout(day(0), press);
  const ineligible = workout(day(19), { ...press, type: "duration" });
  const warmup = workout(day(20), press);
  const history: Workout[] = [
    training,
    ineligible,
    { ...warmup, sets: warmup.sets.map(set => ({ ...set, type: "warmup" })) },
    { ...workout(day(25)), lifterId: "other" },
    workout(day(27), { ...press, templateId: "another" }),
    workout(day(28)),
  ];
  expect(liftValue(context(history), press.templateId, day(28))).toBe(8);
  expect(liftValue(context(history), squat.templateId, day(28))).toBe(10);
});

test("a swap preserves the incoming lift's real history and only one swap is allowed per local week", () => {
  const ctx = context([workout(day(-49), squat)]);
  const original = [ringLift(press)];
  const change = selectRingLift(ctx, original, squat, day(0), press.templateId);
  expect(change.ok).toBe(true);
  if (!change.ok) throw new Error("Expected a swap");
  expect(change.lifts).toEqual([
    { ...original[0], removedAt: day(0) },
    ringLift(squat),
  ]);
  expect(liftValue(ctx, squat.templateId, day(0))).toBe(5);
  expect(selectRingLift(ctx, change.lifts, row, day(6), squat.templateId)).toEqual({
    ok: false, reason: "weekly_swap_limit",
  });
  expect(selectRingLift(ctx, change.lifts, row, day(7), squat.templateId).ok).toBe(true);
  expect(original[0]?.removedAt).toBeNull();
});

test("selecting ring lifts enforces the five-lift limit, uniqueness and eligibility", () => {
  const lifts = Array.from({ length: 5 }, (_, i) => ringLift({ ...press, templateId: String(i) }));
  const ctx = context();
  expect(selectRingLift(ctx, lifts, press, day(1))).toEqual({ ok: false, reason: "ring_full" });
  expect(selectRingLift(ctx, lifts, { ...press, templateId: "0" }, day(1))).toEqual({ ok: false, reason: "already_selected" });
  expect(selectRingLift(ctx, lifts.slice(1), press, day(1)).ok).toBe(true);
  expect(selectRingLift(ctx, lifts, press, day(1), "missing")).toEqual({ ok: false, reason: "lift_not_selected" });
});

test.each<ExerciseType>(["weight_reps", "reps_only", "bodyweight_reps", "bodyweight_assisted_reps"])(
  "%s can be selected and records training even without a logged weight",
  type => {
    const exercise = { ...press, type };
    const training = workout(day(-49), exercise);
    const ctx = context([{ ...training, sets: training.sets.map(set => ({ ...set, weightKg: null })) }]);
    expect(selectRingLift(ctx, [], exercise, day(0))).toEqual({ ok: true, lifts: [ringLift(exercise)] });
    expect(liftValue(ctx, exercise.templateId, day(0))).toBe(5);
  },
);

test.each<ExerciseType>(["duration", "weight_duration", "distance_duration", "short_distance_weight"])(
  "%s cannot be selected or update ring training history",
  type => {
    const exercise = { ...press, type };
    const ctx = context([workout(day(-49), press), workout(day(-1), exercise)]);
    expect(selectRingLift(ctx, [], exercise, day(0))).toEqual({ ok: false, reason: "ineligible_exercise" });
    expect(liftValue(ctx, exercise.templateId, day(0))).toBe(5);
  },
);
