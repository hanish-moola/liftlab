import { expect, test } from "vitest";
import type { Exercise, ExerciseType, Pause, RingLift, Workout, WorkoutSet } from "../types";
import { ringPayouts } from "./bank";
import type { RustContext } from "./value";

const day = (offset: number) => Date.UTC(2026, 0, 5 + offset, 12);
const press: Exercise = { templateId: "press", title: "Press", type: "weight_reps", primaryMuscle: "chest" };
const set = (id: string, reps = 5): WorkoutSet => ({ id, exercise: press, type: "normal", weightKg: 50, reps });
const workout = (offset: number, sets = [set("a"), set("b")], id = String(offset)): Workout => ({
  id, lifterId: "sample", startTime: day(offset), createdAt: day(offset), updatedAt: day(offset), sets,
});
const ring: RingLift = { lifterId: "sample", templateId: press.templateId, addedAt: day(0), removedAt: null };

function payouts(history: readonly Workout[], pauses: readonly Pause[] = [], lifts: readonly RingLift[] = [ring], timeZone = "UTC") {
  const ctx: RustContext = { lifterId: "sample", history, pauses, timeZone };
  return ringPayouts(ctx, lifts, day(500));
}

test("RT17: after 28 days, pay the first half once, then the remainder once", () => {
  const first = workout(0);
  const history = [workout(-28), first, first, workout(7), workout(14)];
  expect(payouts(history).map(({ workoutId, points, bankPoints }) => ({ workoutId, points, bankPoints }))).toEqual([
    { workoutId: "0", points: 9, bankPoints: 1 },
    { workoutId: "7", points: 11, bankPoints: 1 },
    { workoutId: "14", points: 10, bankPoints: 0 },
  ]);
});

test("RT19: every absence from 0 through 400 days pays at most 20 over two comeback sessions", () => {
  for (let absence = 0; absence <= 400; absence++) {
    const result = payouts([workout(-absence, undefined, "previous"), workout(0), workout(7)]);
    expect(result).toHaveLength(2);
    expect(result.reduce((sum, payout) => sum + payout.points, 0), `absence: ${absence}`).toBe(20);
  }
});

test.each([[7, 12], [14, 12], [15, 10], [16, 10], [17, 10], [18, 10], [19, 10], [20, 10], [21, 10], [28, 9], [49, 8]])(
  "RT20: a second session %i days later pays %i with bank expiration or renewed rust",
  (days, points) => {
    const result = payouts([workout(-49), workout(0), workout(days)]);
    expect(result.map(p => p.points)).toEqual([8, points]);
    if (days === 21) expect(result[1]).toMatchObject({ baseValue: 9, bankPoints: 1 });
  },
);

test("RT21: bank waits for a later week despite repeat training in the same week", () => {
  expect(payouts([workout(7), workout(6), workout(2), workout(0), workout(-49)]).map(p => [p.workoutId, p.points])).toEqual([
    ["0", 8], ["7", 12],
  ]);
});

test("a Sunday night session still belongs to the previous local week", () => {
  const sunday = { ...workout(6), startTime: Date.parse("2026-01-11T23:30-05:00") };
  const monday = { ...workout(7), startTime: Date.parse("2026-01-12T00:01-05:00") };
  expect(payouts([workout(-49), workout(0), sunday, monday], [], [ring], "America/New_York").map(p => p.points)).toEqual([8, 12]);
});

test("only two eligible working sets of at least five reps earn points", () => {
  const warmup = { ...set("warmup", 20), type: "warmup" } as const;
  const other = { ...set("other"), exercise: { ...press, templateId: "other" } };
  const duration = { ...set("duration"), exercise: { ...press, type: "duration" } } as const;
  const nullReps = { ...set("null"), reps: null };
  const failure = { ...set("failure"), type: "failure" } as const;
  const drop = { ...set("drop", 15), type: "dropset" } as const;
  expect(payouts([
    workout(0, [set("a"), warmup, other, duration, nullReps, set("short", 4)]),
    workout(1, [set("a", 4), set("b", 4)]),
    workout(2, [failure, drop, warmup]),
    workout(3),
  ])).toEqual([{
    workoutId: "2", templateId: "press", startTime: day(2), points: 10,
    baseValue: 10, bankPoints: 0, setIds: ["failure", "drop"],
  }]);
});

test.each<ExerciseType>(["weight_reps", "reps_only", "bodyweight_reps", "bodyweight_assisted_reps"])(
  "%s earns ring points with two qualifying sets regardless of weight",
  type => {
    const exercise = { ...press, type };
    const sets = [
      { ...set("a"), exercise, weightKg: null },
      { ...set("b"), exercise, weightKg: 0 },
    ];
    expect(payouts([workout(-49, sets), workout(0, sets), workout(7, sets)])).toEqual([
      { workoutId: "0", templateId: "press", startTime: day(0), points: 8, baseValue: 5, bankPoints: 3, setIds: ["a", "b"] },
      { workoutId: "7", templateId: "press", startTime: day(7), points: 12, baseValue: 10, bankPoints: 2, setIds: ["a", "b"] },
    ]);
  },
);

test.each<ExerciseType>(["duration", "weight_duration", "distance_duration", "short_distance_weight"])(
  "%s earns no ring points even when sets contain rep counts",
  type => {
    const exercise = { ...press, type };
    const sets = [set("a"), set("b")].map(set => ({ ...set, exercise }));
    expect(payouts([workout(0, sets)])).toEqual([]);
  },
);

test("historical edits can change recomputed awards while leaving previously returned awards intact", () => {
  const comeback = workout(0);
  const original = payouts([workout(-49), comeback]);
  const recomputed = payouts([workout(-7), comeback]);
  expect(original[0]).toMatchObject({ workoutId: comeback.id, points: 8 });
  expect(recomputed[0]).toMatchObject({ workoutId: comeback.id, points: 10 });
});

test("a nonqualifying session records training but does not consume a waiting bank", () => {
  expect(payouts([workout(-49), workout(0), workout(7, [set("one")]), workout(14)]).map(p => p.points)).toEqual([8, 12]);
  expect(payouts([workout(-49), workout(0, [set("one")]), workout(7)]).map(p => p.points)).toEqual([10]);
});

test("pauses earn nothing, freeze rust and bank expiry, and honor start/end boundaries", () => {
  const pauses = [{ lifterId: "sample", start: day(1), end: day(31) }];
  expect(payouts([workout(-49), workout(0), workout(1), workout(20), workout(31)], pauses).map(p => p.points)).toEqual([8, 12]);
  expect(payouts([workout(-20), workout(0), workout(30)], [{ lifterId: "sample", start: day(0), end: day(30) }]).map(p => p.points)).toEqual([10]);
  expect(payouts([workout(0), workout(7)], [{ lifterId: "sample", start: day(0), end: null }])).toEqual([]);
});

test("swapping away and back does not reset the weekly payout cap; only selected lifts earn", () => {
  const memberships = [
    { ...ring, removedAt: day(1) },
    { ...ring, addedAt: day(2) },
  ];
  expect(payouts([workout(-49), workout(0), workout(1), workout(2), workout(7)], [], memberships).map(p => p.points)).toEqual([8, 10]);
});

test("different lifts may each earn in the same workout", () => {
  const squat = { ...press, templateId: "squat" };
  const sets = [set("a"), set("b"), { ...set("c"), exercise: squat }, { ...set("d"), exercise: squat }];
  expect(payouts([workout(0, sets)], [], [ring, { ...ring, templateId: squat.templateId }]).map(p => p.points)).toEqual([10, 10]);
});
