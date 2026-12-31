import { expect, test } from "vitest";
import { DAY_MS } from "../config";
import type { Exercise, Workout, WorkoutSet } from "../types";
import { toKg } from "../units";
import { openStepUpLine } from "./step-up";

const now = Date.parse("2026-12-22T12:00Z");
const squat: Exercise = {
  templateId: "squat", title: "Squat", type: "weight_reps", primaryMuscle: "legs",
};
const press: Exercise = { ...squat, templateId: "press", title: "Press" };

function set(weightKg = 100, reps = 8, overrides: Partial<WorkoutSet> = {}): WorkoutSet {
  return { id: "set", exercise: squat, type: "normal", weightKg, reps, ...overrides };
}

function workout(days: number, ...sets: WorkoutSet[]): Workout {
  const startTime = now - days * DAY_MS;
  return {
    id: `workout-${days}`, lifterId: "sample", startTime,
    createdAt: startTime, updatedAt: startTime,
    sets: sets.map((item, index) => ({ ...item, id: `set-${index}` })),
  };
}

function recent(days = 7, weightKg = 100): Workout[] {
  return [days, days + 7, days + 14].map(day => workout(day, set(weightKg)));
}

function open(history: readonly Workout[], overrides: Partial<Parameters<typeof openStepUpLine>[0]> = {}) {
  return openStepUpLine({
    history, exercise: squat, lifterId: "sample", id: "line",
    now, timeZone: "UTC", unit: "kg", ...overrides,
  });
}

test("requires three prior training sessions and reports the missing session count", () => {
  expect(open([])).toEqual({
    kind: "no_line", market: "step_up", reason: "insufficient_history", missing: 3,
  });
  expect(open(recent().slice(0, 2))).toMatchObject({
    kind: "no_line", reason: "insufficient_history", missing: 1,
  });
});

test("RT14: only one qualifying session is insufficient even with repeated qualifying sets", () => {
  expect(open([
    workout(7, set(), set(), set()),
    workout(14, set(90)),
    workout(21, set(90)),
  ])).toMatchObject({ kind: "no_line", reason: "step_up_not_earned" });
});

test("RT14: seven reps are insufficient, regardless of how many sessions reach that weight", () => {
  expect(open([
    workout(7, set(100, 7)),
    workout(14, set(100, 7)),
    workout(21, set(100, 7)),
  ])).toMatchObject({ kind: "no_line", reason: "step_up_not_earned" });
});

test("RT14: the line opens with two qualifying sessions at eight reps and 27 days away", () => {
  const history = [
    workout(27, set()),
    workout(34, set(100, 8, { type: "failure" })),
    workout(41, set(90)),
  ];
  expect(open(history)).toEqual({
    kind: "line", market: "step_up", status: "open", id: "line", lifterId: "sample",
    templateId: "squat", openedAt: now, expiresAt: now + 7 * DAY_MS, locksAt: null,
    settledAt: null, workoutId: null, resultValue: null, voidReason: null,
    recentBestKg: 100, maxAllowedKg: 100 * 1.1, unit: "kg", timeZone: "UTC",
    ruleVersion: "v5", p: 0.25, odds: { over: 3, under: 1.3 },
  });
});

test.each([28, 29, 200])("RT14/RT17: no scored Step-up at %i days away", days => {
  const history = [...recent(days), workout(1, set(120, 8, { type: "warmup" })), workout(0, set())];
  expect(open(history)).toMatchObject({ kind: "no_line", reason: "absence" });
});

test("RT17: local calendar dates decide the absence boundary across daylight saving", () => {
  const startTime = Date.parse("2026-02-09T00:00-05:00");
  const history = recent().map((w, i) => ({ ...w, startTime: startTime - i * 7 * DAY_MS }));
  const midnight = Date.parse("2026-03-09T00:00-04:00");
  const timeZone = "America/New_York";
  expect(open(history, { now: midnight - 1, timeZone }).kind).toBe("line");
  expect(open(history, { now: midnight, timeZone })).toMatchObject({ reason: "absence" });
});

test("RT24: spike at the limit allows a line; one additional working set blocks it", () => {
  const baseline = [7, 14, 21, 28].map(day =>
    workout(day, ...Array.from({ length: 8 }, () => set())),
  );
  const other = { ...press, type: "bodyweight_reps" } as const;
  const recentSets = Array.from({ length: 12 }, () => set(0, 8, { exercise: other }));
  expect(open([...baseline, workout(1, ...recentSets)]).kind).toBe("line");
  expect(open([...baseline, workout(1, ...recentSets, set(0, 8, { exercise: other }))]))
    .toMatchObject({ kind: "no_line", reason: "spike" });
});

test("only the three most recent eligible sessions and their working sets determine the best", () => {
  const history = [
    workout(28, set(140)),
    workout(14, set(100, 8, { exercise: { ...squat, title: "Renamed" } })),
    workout(21, set(90)),
    workout(7, set(100, 8, { type: "dropset" }), set(160, 10, { type: "warmup" }),
      set(200, 10, { exercise: { ...press, title: squat.title } })),
    workout(6, set(200, 8, { type: "warmup" })),
    workout(5, set(200, 0)),
    workout(4, set(200, 8, { exercise: { ...squat, type: "weight_duration" } })),
  ];
  expect(open(history)).toMatchObject({ kind: "line", recentBestKg: 100, maxAllowedKg: 100 * 1.1 });
});

test("an unmeasured training session occupies one of the three recent session slots", () => {
  const history = [
    workout(28, set()), workout(21, set()), workout(14, set(90)),
    workout(7, set(100, 8, { weightKg: null })),
  ];
  expect(open(history)).toMatchObject({ reason: "step_up_not_earned" });
});

test("qualifying weight comparisons use the shared kg tolerance", () => {
  expect(open([workout(7, set()), workout(14, set(99.9)), workout(21, set(90))]).kind).toBe("line");
  expect(open([workout(7, set()), workout(14, set(99.89)), workout(21, set(90))]))
    .toMatchObject({ reason: "step_up_not_earned" });
});

test.each([
  "bodyweight_reps", "bodyweight_assisted_reps", "reps_only", "duration",
  "weight_duration", "distance_duration", "short_distance_weight",
] as const)("refuses %s exercises", type => {
  expect(open(recent(), { exercise: { ...squat, type } }))
    .toMatchObject({ kind: "no_line", reason: "ineligible_exercise" });
});

test.each([
  [200, "lb", 220], [20, "lb", 25], [100, "kg", 110], [20, "kg", 22.5],
] as const)("returns the permitted jump from %i %s to %i in the same unit", (weight, unit, maximum) => {
  const result = open(recent(7, toKg(weight, unit)), { unit });
  expect(result.kind).toBe("line");
  if (result.kind !== "line") throw new Error("Expected Step-up line");
  expect(result.recentBestKg).toBeCloseTo(toKg(weight, unit));
  expect(result.maxAllowedKg).toBeCloseTo(toKg(maximum, unit));
});

function replayBaseline(): Workout[] {
  return [14, 21, 28].map(days => workout(days, set(), set(40, 8, { exercise: press })));
}

test("odds use hits and misses from historical earned openings across different lifts", () => {
  const history = [
    ...replayBaseline().map(w => ({ ...w, startTime: w.startTime - 7 * DAY_MS })),
    workout(14, set(42.5, 5, { exercise: press }), set(42.5, 8, { exercise: press })),
    workout(7, set()),
  ];
  // One press hit and one squat miss; duplicate sets are one attempt.
  expect(open(history)).toMatchObject({ kind: "line", p: 3.5 / 12, odds: { over: 3, under: 1.4 } });
});

test.each([
  { description: "exact jump limit", sets: [set(44, 5, { exercise: press })], p: 3.5 / 11 },
  { description: "four reps", sets: [set(44, 4, { exercise: press })], p: 2.5 / 11 },
  { description: "same weight", sets: [set(40, 12, { exercise: press })], p: 2.5 / 11 },
  { description: "within weight tolerance", sets: [set(40.1, 12, { exercise: press })], p: 2.5 / 11 },
  { description: "warm-up jump", sets: [set(44, 8, { exercise: press, type: "warmup" }), set(40, 8, { exercise: press })], p: 2.5 / 11 },
  { description: "excessive jump with a valid hit", sets: [set(42.5, 5, { exercise: press }), set(45, 1, { exercise: press })], p: 0.25 },
  { description: "excessive jump even with zero reps", sets: [set(42.5, 5, { exercise: press }), set(45, 0, { exercise: press })], p: 0.25 },
  { description: "warm-up only", sets: [set(44, 8, { exercise: press, type: "warmup" })], p: 0.25 },
])("historical odds treat $description according to the Step-up rules", ({ sets, p }) => {
  expect(open([...replayBaseline(), workout(7, ...sets)])).toMatchObject({ kind: "line", p });
});

test("historical spike blocks attempts even when the current opening has no spike", () => {
  const history = [
    ...replayBaseline(),
    workout(8, ...Array.from({ length: 20 }, () =>
      set(0, 8, { exercise: { ...press, templateId: "other", type: "bodyweight_reps" } }))),
    workout(7, set(44, 5, { exercise: press })),
  ];
  expect(open(history)).toMatchObject({ kind: "line", p: 0.25 });
});

test("historical return after 28 days away cannot contribute to odds", () => {
  const history = [
    ...recent(),
    ...[35, 42, 49].map(days => workout(days, set(40, 8, { exercise: press }))),
    workout(7, set(44, 5, { exercise: press })),
  ];
  expect(open(history)).toMatchObject({ kind: "line", p: 0.25 });
});

test("RT1: loading or changing workouts at or after the opening cannot change odds or limits", () => {
  const history = [...replayBaseline(), workout(7, set(44, 5, { exercise: press }))];
  const expected = open(history);
  expect(expected).toMatchObject({ kind: "line", p: 3.5 / 11 });
  const later = [workout(0, set(200)), workout(-7, set(300))];
  expect(open(Object.freeze([...later, ...history].reverse()))).toEqual(expected);
  expect(open([...history, workout(0, set(1)), { ...workout(-1, set(500)), lifterId: "other" }]))
    .toEqual(expected);
});

test("rejects history from another lifter", () => {
  expect(() => open(recent().map(w => ({ ...w, lifterId: "other" })))).toThrow(/lifter/i);
});
