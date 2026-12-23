import { expect, test } from "vitest";
import { DAY_MS } from "../config";
import type { Exercise, Workout, WorkoutSet } from "../types";
import { toKg } from "../units";
import { openSessionLine } from "./session";

const openedAt = Date.parse("2026-12-22T12:00Z");
const opening = { id: "session", lifterId: "sample", openedAt, timeZone: "UTC", unit: "kg" } as const;
const press: Exercise = { templateId: "press", title: "Press", type: "weight_reps", primaryMuscle: "chest" };

function set(weightKg: number, overrides: Partial<WorkoutSet> = {}): WorkoutSet {
  return { id: "set", exercise: press, weightKg, reps: 10, type: "normal", ...overrides };
}

function workout(daysAgo: number, ...sets: WorkoutSet[]): Workout {
  const startTime = openedAt - daysAgo * DAY_MS;
  return {
    id: String(daysAgo), lifterId: opening.lifterId, startTime, createdAt: startTime,
    updatedAt: startTime, sets,
  };
}

const history = [2, 5, 8, 11, 15, 19, 24, 29].map((days, i) =>
  workout(days, set((i + 1) * 10)),
);

test("Session requires eight past workouts and reports the shortfall", () => {
  expect(openSessionLine([], opening)).toEqual({
    kind: "no_line", market: "session", reason: "insufficient_history", missing: 8,
  });
  expect(openSessionLine(history.slice(0, 7), opening)).toEqual({
    kind: "no_line", market: "session", reason: "insufficient_history", missing: 1,
  });
  expect(openSessionLine(history, opening)).toMatchObject({
    kind: "line", status: "open", market: "session", line: 450.5, winningNumber: 451,
    p: null, odds: { over: 2, under: 2 },
    ...opening, ruleVersion: "v5", expiresAt: openedAt + 7 * DAY_MS,
    locksAt: null, settledAt: null, workoutId: null, resultValue: null, voidReason: null,
  });
});

test("D20: Session uses the eight most recent workouts with positive eligible volume", () => {
  const workouts = [
    ...history, workout(1), workout(9, set(2000, { type: "warmup" })),
    workout(40, set(10000)),
  ].reverse();
  expect(openSessionLine(Object.freeze(workouts), opening)).toMatchObject({
    kind: "line", line: 450.5, winningNumber: 451,
  });
});

test("D20: workouts with no eligible volume do not satisfy the history requirement", () => {
  const zeroVolume = [
    workout(1), workout(3, set(2000, { type: "warmup" })),
    workout(9, set(2000, { exercise: { ...press, type: "bodyweight_reps" } })),
    workout(12, set(2000, { exercise: { ...press, type: "bodyweight_assisted_reps" } })),
    workout(16, set(0)), workout(20, set(100, { reps: 0 })),
    workout(25, set(100, { reps: null })), workout(30),
  ];
  expect(openSessionLine(zeroVolume, opening)).toEqual({
    kind: "no_line", market: "session", reason: "insufficient_history", missing: 8,
  });
  expect(openSessionLine([...zeroVolume, ...history.slice(0, 7)], opening)).toEqual({
    kind: "no_line", market: "session", reason: "insufficient_history", missing: 1,
  });
});

test("Session volume includes only eligible working sets, including dropsets and failure sets", () => {
  const workouts = history.map(w => ({
    ...w,
    sets: [
      ...w.sets, set(5, { id: "drop", type: "dropset", reps: 3 }),
      set(8, { id: "failure", type: "failure", reps: 5 }),
      set(2000, { id: "warm", type: "warmup" }),
      ...(["bodyweight_reps", "bodyweight_assisted_reps", "reps_only", "weight_duration",
        "duration", "distance_duration", "short_distance_weight"] as const).map(type =>
        set(2000, { id: type, exercise: { ...press, type } }),
      ),
      set(2000, { id: "unknown", reps: null }),
    ],
  }));
  expect(openSessionLine(workouts, opening)).toMatchObject({ kind: "line", line: 505.5 });
});

test.each([["kg", 450.5, 451], ["lb", 992.5, 993]] as const)(
  "RT4: Session floors the median in the opening unit %s before adding the half",
  (unit, line, winningNumber) => {
    expect(openSessionLine(history, { ...opening, unit })).toMatchObject({
      kind: "line", unit, line, winningNumber,
    });
  },
);

test.each([[165, 1650.5], [164.99, 1649.5]])(
  "RT4: a set at %s lb produces the correct half-line after conversion to and from kg",
  (weight, line) => {
    const workouts = history.map(w => ({ ...w, sets: [set(toKg(weight, "lb"))] }));
    expect(openSessionLine(workouts, { ...opening, unit: "lb" })).toMatchObject({
      kind: "line", line,
    });
  },
);

test.each([["kg", 0.1, 10.5], ["lb", 45, 4500.5]] as const)(
  "RT4: Session floors a sum of 100 one-rep sets correctly in %s",
  (unit, weight, line) => {
    const workouts = history.map(w => ({
      ...w,
      sets: Array.from({ length: 100 }, (_, i) =>
        set(toKg(weight, unit), { id: String(i), reps: 1 }),
      ),
    }));
    expect(openSessionLine(workouts, { ...opening, unit })).toMatchObject({
      kind: "line", line, winningNumber: Math.ceil(line),
    });
  },
);

test("RT24: Session blocks only above the shared spike limit", () => {
  const sets = (count: number) => Array.from({ length: count }, (_, i) => set(10, { id: String(i) }));
  const baseline = [7, 14, 21, 28].map(days => workout(days, ...sets(8)));
  const recent = [1, 2, 3, 4].map(days => workout(days, ...sets(3)));
  expect(openSessionLine([...baseline, ...recent], opening)).toMatchObject({ kind: "line" });
  const excess = { ...recent[0]!, sets: sets(4) };
  expect(openSessionLine([...baseline, excess, ...recent.slice(1)], opening)).toEqual({
    kind: "no_line", market: "session", reason: "spike",
  });
});

test("RT24: workouts with zero eligible volume still contribute working sets to the spike check", () => {
  const bodyweight = set(0, { exercise: { ...press, type: "bodyweight_reps" } });
  expect(openSessionLine([...history, workout(1, bodyweight)], opening)).toEqual({
    kind: "no_line", market: "session", reason: "spike",
  });
});

test("RT1: workouts on or after opening affect neither the median, spike nor history requirement", () => {
  const future = [workout(0, set(100000)), workout(-1, ...Array.from({ length: 100 }, () => set(100)))];
  expect(openSessionLine([...future, ...history], opening)).toEqual(openSessionLine(history, opening));
  expect(openSessionLine([...future, ...history.slice(0, 7)], opening)).toMatchObject({
    kind: "no_line", reason: "insufficient_history", missing: 1,
  });
});

test("Session rejects another lifter's past history", () => {
  expect(() => openSessionLine(history.map(w => ({ ...w, lifterId: "other" })), opening))
    .toThrow(/lifter/i);
});
