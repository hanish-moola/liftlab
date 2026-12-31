import { expect, expectTypeOf, test } from "vitest";
import { WEIGHT_TOLERANCE_KG } from "./config";
import {
  before, isAssisted, isBodyweight, isEligibleExercise, median, sessionsByTemplate,
  topSet, volume, weightedSets, workingSets,
} from "./history";
import type { Exercise, Workout, WorkoutSet } from "./types";
import { fromKg } from "./units";

const press: Exercise = {
  templateId: "press", title: "Press", type: "weight_reps", primaryMuscle: "chest",
};
const normal = { id: "a", exercise: press, type: "normal", weightKg: 60, reps: 6 } satisfies WorkoutSet;
const warmup: WorkoutSet = { ...normal, id: "b", type: "warmup", weightKg: 90 };
const failure: WorkoutSet = { ...normal, id: "c", type: "failure", reps: 8 };
const drop: WorkoutSet = { ...normal, id: "d", type: "dropset", weightKg: 45, reps: 12 };

function workout(id: string, startTime: number, ...sets: WorkoutSet[]): Workout {
  return { id, lifterId: "sample", startTime, createdAt: startTime, updatedAt: startTime, sets };
}

test("before excludes the cutoff and future and returns a new newest-first history", () => {
  const early = workout("a", 101, normal);
  const recent = workout("b", 103, failure);
  const history = Object.freeze([early, workout("next", 105), recent, workout("at", 104)]);
  expect(before(history, 104)).toEqual([recent, early]);
  expect(before(history, 101)).toEqual([]);
  expectTypeOf<readonly Workout[]>().not.toMatchTypeOf<Parameters<typeof sessionsByTemplate>[0]>();
});

test("before excludes a workout starting at opening even if saved earlier", () => {
  const scheduled = { ...workout("scheduled", 100), startTime: 104 };
  expect(before([scheduled], 104)).toEqual([]);
});

test("before keeps earlier workouts imported or edited after opening", () => {
  const imported = { ...workout("imported", 101, normal), createdAt: 106, updatedAt: 106 };
  const edited = { ...workout("edited", 102, failure), updatedAt: 105 };
  expect(before([imported, edited], 104)).toEqual([edited, imported]);
});

test("before refuses to combine lifters and ignores future records first", () => {
  const past = workout("a", 100, normal);
  const other = { ...workout("b", 101, normal), lifterId: "other" };
  expect(before([past, other], 101)).toEqual([past]);
  expect(() => before([past, other], 102)).toThrow(/lifter/i);
});

test("one session per matching workout, even with renamed or repeated exercises", () => {
  const other = { ...normal, exercise: { ...press, templateId: "another" } };
  const renamed = { ...drop, exercise: { ...press, title: "New title" } };
  const history = before([
    workout("old", 101, renamed),
    workout("same-name", 102, other),
    workout("warmup", 103, warmup),
    workout("recent", 104, normal, other, warmup, failure),
  ], 105);
  expect(sessionsByTemplate(history, press.templateId)).toEqual([
    { workoutId: "recent", startTime: 104, sets: [normal, failure] },
    { workoutId: "old", startTime: 101, sets: [renamed] },
  ]);
});

test("working sets include failure and drop sets with no extra credit", () => {
  const sets = Object.freeze([normal, warmup, failure, drop]);
  expect(workingSets(sets)).toEqual([normal, failure, drop]);
  expect(topSet(sets)).toBe(failure);
  expect(topSet([warmup])).toBeNull();
  expect(volume(sets)).toBe(1380);
  expect(volume(sets, "lb")).toBeCloseTo(fromKg(1380, "lb"));
  expect(volume([])).toBe(0);
});

test("rep ties are judged against the heaviest weight without tolerance drift", () => {
  const near = { ...failure, weightKg: 60 - WEIGHT_TOLERANCE_KG };
  const light = { ...drop, weightKg: near.weightKg - WEIGHT_TOLERANCE_KG };
  expect(topSet([normal, near, light])).toBe(near);
  expect(topSet([light, near, normal])).toBe(near);
  expect(topSet([near, failure])).toBe(failure);
});

test("a working set can mark training without contributing weight or reps to a line", () => {
  const missing = { ...normal, reps: null };
  const past = before([workout("a", 100, warmup, missing)], 101);
  const sessions = sessionsByTemplate(past, press.templateId);
  expect(sessions).toEqual([{ workoutId: "a", startTime: 100, sets: [missing] }]);
  expect(weightedSets([warmup, missing, drop, failure])).toEqual([drop, failure]);
});

test.each([
  "bodyweight_reps", "bodyweight_assisted_reps", "reps_only", "duration",
  "weight_duration", "distance_duration", "short_distance_weight",
] as const)(
  "%s still counts as work but is excluded from weighted markets",
  (type) => {
    const set = { ...normal, exercise: { ...press, type } };
    expect(isEligibleExercise(set.exercise)).toBe(false);
    expect(isAssisted(set.exercise)).toBe(type === "bodyweight_assisted_reps");
    expect(isBodyweight(set.exercise)).toBe(type === "reps_only" || type.startsWith("bodyweight_"));
    expect(workingSets([set])).toEqual([set]);
    expect(topSet([set])).toBeNull();
    expect(volume([set])).toBe(0);
  },
);

test("missing measurements do not produce weighted sets", () => {
  expect(isEligibleExercise(press)).toBe(true);
  const sets = [
    { ...normal, weightKg: null }, { ...normal, reps: null },
    { ...normal, weightKg: 0 }, { ...normal, reps: 0 },
    { ...normal, weightKg: NaN }, { ...normal, reps: Infinity },
  ];
  expect(workingSets(sets)).toEqual(sets);
  expect(topSet(sets)).toBeNull();
  expect(volume(sets)).toBe(0);
  expect(topSet([...sets, normal])).toBe(normal);
  expect(volume([...sets, normal])).toBe(normal.weightKg * normal.reps);
});

test("median handles uneven and even samples without mutating them", () => {
  expect(median(Object.freeze([13, 1, 4]))).toBe(4);
  expect(median([13, 1, 4, 7])).toBe(5.5);
  expect(median([])).toBeNull();
});
