import { expect, test } from "vitest";
import { DAY_MS } from "../config";
import type { Exercise, Workout, WorkoutSet } from "../types";
import { historicalCalledKg, openLiftLine } from "./lift";

const now = Date.parse("2026-12-22T12:00Z");
const press: Exercise = {
  templateId: "press", title: "Press", type: "weight_reps", primaryMuscle: "chest",
};

function set(weightKg: number, reps = 8, overrides: Partial<WorkoutSet> = {}): WorkoutSet {
  return { id: "set", exercise: press, type: "normal", weightKg, reps, ...overrides };
}

function workout(days: number, ...sets: WorkoutSet[]): Workout {
  const startTime = now - days * DAY_MS;
  return {
    id: `workout-${days}-${sets[0]?.exercise.templateId}`, lifterId: "sample",
    startTime, createdAt: startTime, updatedAt: startTime, sets,
  };
}

function baseline(days = 1, reps = 8, weightKg = 100): Workout[] {
  return [days, days + 1, days + 2].map(day => workout(day, set(weightKg, reps)));
}

function open(history: readonly Workout[], overrides: Partial<Parameters<typeof openLiftLine>[0]> = {}) {
  return openLiftLine({
    id: "line", lifterId: "sample", exercise: press, calledKg: 100,
    history, openedAt: now, timeZone: "UTC", unit: "kg", ...overrides,
  });
}

test("RT2: two sessions are insufficient even with multiple working sets, three open", () => {
  const history = [workout(2, set(100), set(100)), workout(1, set(100))];
  expect(open(history)).toEqual({
    kind: "no_line", market: "lift", reason: "insufficient_history", missing: 1,
  });
  expect(open([])).toMatchObject({ kind: "no_line", reason: "insufficient_history", missing: 3 });
  expect(open([...history, workout(3, set(100))])).toMatchObject({
    kind: "line", line: 8.5, winningNumber: 9,
  });
});

test.each([94.89, 110.11, 0, -1, NaN, Infinity])("RT3: rejects called weight %s", calledKg => {
  const history = [workout(1, set(110)), workout(2, set(105)), workout(3, set(100))];
  expect(open(history, { calledKg })).toEqual({
    kind: "no_line", market: "lift", reason: "weight_out_of_range",
  });
});

test.each([94.9, 95, 110, 110.1])("RT3/D10: accepts weight %s within the inclusive bounds and kg tolerance", calledKg => {
  const history = [workout(1, set(110)), workout(2, set(105)), workout(3, set(100))];
  expect(open(history, { calledKg }).kind).toBe("line");
});

test("RT4: uses the latest three top sets, median estimated max and median reps", () => {
  const renamed = { ...press, title: "Renamed" };
  const sameName = { ...press, templateId: "other" };
  const history = [
    workout(4, set(200)), // Too old.
    workout(3, set(100, 12, { exercise: renamed })),
    workout(2, set(105, 5), set(105, 6, { type: "failure" }), set(90, 20, { type: "dropset" })),
    workout(1, set(110), set(120, 20, { type: "warmup" }), set(200, 20, { exercise: sameName })),
    workout(0.5, set(200, 20, { type: "warmup" })),
  ];
  const result = open(history, { calledKg: 105, unit: "lb" });
  expect(result).toMatchObject({
    kind: "line", id: "line", lifterId: "sample", market: "lift", templateId: press.templateId,
    calledKg: 105, unit: "lb", openedAt: now, timeZone: "UTC", ruleVersion: "v5",
    locksAt: null, expiresAt: now + 7 * DAY_MS,
    status: "open", settledAt: null, workoutId: null, resultValue: null, voidReason: null,
    line: 8.5, winningNumber: 9, odds: { over: 2, under: 2 }, p: null,
  });
  if (result.kind !== "line") throw new Error("Expected a line");
  expect(result.estimate).toBeCloseTo(8.9047619047619);
});

test("RT17: at 27 local days open, at 28 and beyond refuse, ignoring warm-ups", () => {
  expect(open(baseline(27)).kind).toBe("line");
  for (const days of [28, 56, 200]) {
    expect(open([...baseline(days), workout(1, set(100, 8, { type: "warmup" }))])).toEqual({
      kind: "no_line", market: "lift", reason: "absence",
    });
  }
});

test("RT17: local midnight changes the absence gate across daylight saving", () => {
  const history = baseline().map((w, i) => ({
    ...w, startTime: Date.parse("2026-02-09T00:00-05:00") - i * DAY_MS,
  }));
  const midnight = Date.parse("2026-03-09T00:00-04:00");
  const timeZone = "America/New_York";
  expect(open(history, { openedAt: midnight - 1, timeZone }).kind).toBe("line");
  expect(open(history, { openedAt: midnight, timeZone })).toMatchObject({ reason: "absence" });
});

test.each([1, 20])("implied reps exactly %i are permitted", reps => {
  expect(open(baseline(1, reps, 82.5), { calledKg: 82.5 })).toMatchObject({
    kind: "line", estimate: reps, line: reps + 0.5,
  });
});

test("implied reps below one or above twenty refuse despite an allowed called weight", () => {
  const low = [workout(1, set(100, 1)), workout(2, set(98, 1)), workout(3, set(98, 1))];
  expect(open(low)).toMatchObject({ kind: "no_line", reason: "implied_reps_out_of_range" });
  expect(open(baseline(1, 21))).toMatchObject({ kind: "no_line", reason: "implied_reps_out_of_range" });
});

test.each([
  "bodyweight_reps", "bodyweight_assisted_reps", "reps_only", "duration",
  "weight_duration", "distance_duration", "short_distance_weight",
] as const)("does not offer Lift for %s", type => {
  const exercise = { ...press, type };
  const history = [1, 2, 3].map(day => workout(day, set(100, 8, { exercise })));
  expect(open(history, { exercise })).toEqual({
    kind: "no_line", market: "lift", reason: "ineligible_exercise",
  });
});

test("missing measurements in a recent training session do not supply a top set", () => {
  const history = [...baseline(2), workout(1, set(100, 8, { weightKg: null }))];
  expect(open(history)).toMatchObject({ kind: "no_line", reason: "insufficient_history", missing: 1 });
  expect(historicalCalledKg(history, press, now)).toBeNull();
});

test("C3: historical called weight uses the prior session, excluding the session at opening", () => {
  const history = [workout(0, set(120)), workout(1, set(100), set(140, 8, { type: "warmup" })),
    workout(2, set(90)), workout(3, set(110))];
  expect(historicalCalledKg(history, press, now)).toBe(100);
  expect(historicalCalledKg([], press, now)).toBeNull();
});

// Each other lift has exactly one possible historical opening. Its actual top
// weight is above the allowable historical call, and its best reps at or above
// the previous weight determine the residual. Warm-ups and lighter sets are decoys.
function biasHistory(residuals: readonly number[]): Workout[] {
  return residuals.flatMap((residual, index) => {
    const exercise = { ...press, templateId: `other-${index}` };
    const day = 4 + (residuals.length - index) * 4;
    return [
      ...[1, 2, 3].map(offset => workout(day + offset, set(100, 8, { exercise }))),
      workout(day,
        set(105, 1, { exercise }),
        set(100, 8 + residual, { exercise }),
        set(99, 30, { exercise }),
        set(110, 30, { exercise, type: "warmup" }),
      ),
    ];
  });
}

test("bias begins at ten settled historical lines across all lifts, and estimate stays uncorrected", () => {
  const nine = biasHistory(Array(9).fill(3));
  expect(open([...baseline(), ...nine])).toMatchObject({ kind: "line", estimate: 8, line: 8.5 });
  const ten = biasHistory(Array(10).fill(3));
  expect(open([...baseline(), ...ten])).toMatchObject({ kind: "line", estimate: 8, line: 11.5, winningNumber: 12 });
});

test("bias uses exactly the most recent forty valid residuals, across lifts", () => {
  // Last 40 contain twenty -4 and twenty +3: median -0.5.
  const history = [...baseline(), ...biasHistory([...Array(21).fill(-4), ...Array(20).fill(3)])];
  expect(open(history)).toMatchObject({ kind: "line", estimate: 8, line: 7.5, winningNumber: 8 });
});

test("historical lines with weight not reached, or at least 28 days away, do not enter bias", () => {
  const history = [...baseline(), ...biasHistory(Array(9).fill(3))];
  const missed = { ...press, templateId: "missed" };
  history.push(...[11, 12, 13].map(day => workout(day, set(100, 8, { exercise: missed }))),
    workout(10, set(99, 20, { exercise: missed }), set(100, 20, { exercise: missed, type: "warmup" })));
  const absent = { ...press, templateId: "absent" };
  history.push(...[38, 39, 40].map(day => workout(day, set(100, 8, { exercise: absent }))),
    workout(10, set(100, 20, { exercise: absent })));
  expect(open(history)).toMatchObject({ kind: "line", estimate: 8, line: 8.5 });
});

test("RT4: negative bias cannot make a line lower than 1.5", () => {
  const history = [...baseline(1, 2), ...biasHistory(Array(10).fill(-7))];
  expect(open(history)).toMatchObject({ kind: "line", estimate: 2, line: 1.5, winningNumber: 2 });
});

test("RT1: workouts added or edited at or after opening change neither estimate nor bias", () => {
  const history = [...baseline(), ...biasHistory(Array(10).fill(3))];
  const expected = open(history);
  const newest = [workout(0, set(100, 20)), workout(-1, set(100, 1))];
  expect(open(Object.freeze([...newest, ...history].reverse()))).toEqual(expected);
  expect(open([...history, ...newest.map(w => ({ ...w, sets: [set(300, 30)] }))])).toEqual(expected);
});

test("RT1: a future session on another lift cannot become the tenth bias residual", () => {
  const other = { ...press, templateId: "future-bias" };
  const history = [...baseline(), ...biasHistory(Array(9).fill(3)),
    ...[1, 2, 3].map(day => workout(day, set(100, 8, { exercise: other })))];
  const expected = open(history);
  expect(expected).toMatchObject({ kind: "line", estimate: 8, line: 8.5 });
  expect(open([...history, workout(0, set(100, 11, { exercise: other }))])).toEqual(expected);
  expect(open([...history, workout(-1, set(100, 11, { exercise: other }))])).toEqual(expected);
});

test("line history must belong to the requested lifter", () => {
  expect(() => open(baseline().map(w => ({ ...w, lifterId: "other" })))).toThrow(/lifter/i);
  expect(() => open([...baseline(), { ...workout(4, set(100)), lifterId: "other" }])).toThrow(/lifter/i);
});
