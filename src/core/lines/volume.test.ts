import { expect, test } from "vitest";
import { DAY_MS } from "../config";
import type { Exercise, Workout, WorkoutSet } from "../types";
import { toKg } from "../units";
import { openExerciseVolumeLine } from "./volume";

const openedAt = Date.parse("2026-12-22T12:00Z");
const squat: Exercise = { templateId: "squat", title: "Squat", type: "weight_reps", primaryMuscle: "legs" };
const opening = { id: "volume", lifterId: "sample", openedAt, timeZone: "UTC", unit: "kg", exercise: squat } as const;

function set(weightKg: number, overrides: Partial<WorkoutSet> = {}): WorkoutSet {
  return { id: "set", exercise: squat, type: "normal", weightKg, reps: 5, ...overrides };
}

function workout(daysAgo: number, ...sets: WorkoutSet[]): Workout {
  const startTime = openedAt - daysAgo * DAY_MS;
  return { id: String(daysAgo), lifterId: opening.lifterId, startTime, createdAt: startTime, updatedAt: startTime, sets };
}

const history = [2, 5, 8, 11, 15, 19, 24, 29].map((day, i) => workout(day, set((i + 1) * 10)));
const other = set(500, { id: "other", exercise: { ...squat, templateId: "other" } });

test("RT1: only prior workouts with eligible volume for the chosen template count", () => {
  const excluded = [
    workout(0, set(1000)), workout(-1, set(1000)), workout(1, other),
    workout(9, set(1000, { type: "warmup" })), workout(10, set(0)), workout(12, set(100, { reps: 0 })),
    workout(13, set(100, { exercise: { ...squat, type: "bodyweight_reps" } })),
    workout(14, set(100, { exercise: { ...squat, type: "bodyweight_assisted_reps" } })),
  ];
  expect(openExerciseVolumeLine(excluded, opening)).toEqual({
    kind: "no_line", market: "exercise_volume", reason: "insufficient_history", missing: 8,
  });
  expect(openExerciseVolumeLine([...excluded, ...history.slice(0, 7)], opening)).toMatchObject({
    kind: "no_line", reason: "insufficient_history", missing: 1,
  });
  expect(openExerciseVolumeLine([...excluded, ...history], opening)).toEqual(openExerciseVolumeLine(history, opening));
});

test("RT4: use the last eight exercise totals, including all working sets even after a rename", () => {
  const workouts = history.map(w => ({ ...w, sets: [
    ...w.sets, other, set(900, { id: "warm", type: "warmup" }),
    set(12.5, { id: "drop", type: "dropset", exercise: { ...squat, title: "Old title" } }),
    set(10, { id: "failure", type: "failure" }),
  ] }));
  // Median of the normal sets is 225 kg. Each workout adds 62.5 kg and 50 kg.
  expect(openExerciseVolumeLine([workout(40, set(900)), ...workouts.reverse()], opening)).toMatchObject({
    kind: "line", market: "exercise_volume", templateId: squat.templateId, status: "open",
    line: 337.5, winningNumber: 338, unit: "kg", ruleVersion: "v6", p: null, odds: { over: 2, under: 2 },
    openedAt, locksAt: null, expiresAt: openedAt + 7 * DAY_MS,
  });
});

test("RT4: floor the median in the opening unit after conversion", () => {
  const workouts = history.map(w => ({ ...w, sets: [set(toKg(165, "lb"), { reps: 10 })] }));
  expect(openExerciseVolumeLine(workouts, { ...opening, unit: "lb" })).toMatchObject({
    kind: "line", unit: "lb", line: 1650.5, winningNumber: 1651,
  });
});

test.each(["bodyweight_reps", "bodyweight_assisted_reps", "reps_only", "weight_duration"] as const)(
  "rejects a %s exercise even when its template has weighted history", type => {
    expect(openExerciseVolumeLine(history, { ...opening, exercise: { ...squat, type } })).toEqual({
      kind: "no_line", market: "exercise_volume", reason: "ineligible_exercise",
    });
  },
);

test("RT24: working sets for other exercises can block the line, including unweighted ones", () => {
  const bodyweight = set(0, { exercise: { ...squat, templateId: "pullup", type: "bodyweight_reps" } });
  expect(openExerciseVolumeLine(history, opening).kind).toBe("line");
  expect(openExerciseVolumeLine([...history, workout(1, bodyweight)], opening)).toEqual({
    kind: "no_line", market: "exercise_volume", reason: "spike",
  });
});

test("rejects history belonging to another lifter", () => {
  expect(() => openExerciseVolumeLine(history, { ...opening, lifterId: "other" })).toThrow(/lifter/i);
});
