import { expect, test } from "vitest";
import { byWeek, journal, type JournalSource } from "./journal";
import type { Exercise, Workout, WorkoutSet } from "./types";
import { toKg } from "./units";

const bench: Exercise = { templateId: "a", title: "Bench", primaryMuscle: "chest", type: "weight_reps" };
const second = { ...bench, templateId: "b" };
const set: WorkoutSet = { exercise: bench, weightKg: toKg(120, "lb"), type: "normal", reps: 5, id: "1" };
const startTime = Date.parse("2026-03-09T03:30Z"); // Sunday after the DST change in New York.
const workout: Workout = { lifterId: "mine", id: "first", startTime, updatedAt: 1, createdAt: 1, sets: [set] };
const source: JournalSource = {
  lifterId: "mine", unit: "lb", timeZone: "America/New_York", workouts: [workout], exercises: [], lines: [],
};

test("all workouts in local Monday weeks, newest first, including empty and edited sessions", () => {
  const next = { ...workout, id: "next", startTime: Date.parse("2026-03-09T04:00Z"), sets: [] };
  const earlier = { ...workout, id: "early", startTime: Date.parse("2026-03-02T05:00Z") };
  const updated = { ...workout, updatedAt: 2, sets: [{ ...set, reps: 6 }] };
  const log = journal({ ...source, workouts: [updated, next, earlier, workout] });
  expect(log.sets).toBe(2);
  expect(log.total).toBeCloseTo(1320);
  expect(byWeek(log.sessions, source.timeZone).map(week => ({
    monday: new Date(week.start).toISOString(),
    ids: week.sessions.map(s => s.workout.id),
  }))).toEqual([
    { monday: "2026-03-09T04:00:00.000Z", ids: ["next"] },
    { monday: "2026-03-02T05:00:00.000Z", ids: ["first", "early"] },
  ]);
});

test("every set is traceable, but volume and Epley estimates use weighted working sets per template", () => {
  const sets: WorkoutSet[] = [
    { ...set, id: "warm", type: "warmup", weightKg: 100 },
    set, { ...set, id: "tie", reps: 7 }, { ...set, id: "other", exercise: second, reps: 10 },
  ];
  const log = journal({ ...source, workouts: [{ ...workout, sets }] });
  expect(log.total).toBeCloseTo(2640);
  expect(log.sets).toBe(4);
  const entry = log.lifts.get("a")!.entries[0]!;
  expect(entry.sets).toEqual(sets.slice(0, 3));
  expect(entry.volume).toBeCloseTo(1440);
  expect(entry.top?.id).toBe("tie");
  expect(entry.estimatedMax).toBeCloseTo(148);
  expect(log.lifts.get("b")!.entries[0]!.estimatedMax).toBeCloseTo(160);
  const kg = journal({ ...source, unit: "kg", workouts: [{ ...workout, sets }] });
  expect(kg.total).toBeCloseTo(toKg(2640, "lb"));
  expect(kg.lifts.get("a")!.entries[0]!.estimatedMax).toBeCloseTo(toKg(148, "lb"));
});

test("reps, assistance, missing values and warm-up-only sessions never invent a weighted max", () => {
  const sets: WorkoutSet[] = [
    { ...set, type: "warmup" },
    { ...set, id: "2", exercise: { ...second, type: "bodyweight_assisted_reps" } },
    { ...set, id: "3", exercise: { ...second, type: "bodyweight_assisted_reps" }, reps: 11 },
    { ...set, id: "4", exercise: { ...bench, templateId: "c", type: "duration" }, reps: null, weightKg: null },
  ];
  const log = journal({ ...source, workouts: [{ ...workout, sets }] });
  expect(log.total).toBe(0);
  expect([...log.lifts.values()].map(lift => lift.entries[0]!.estimatedMax)).toEqual([null, null, null]);
  expect(log.lifts.get("a")!.entries[0]!.top).toBeNull();
  expect(log.lifts.get("b")!.entries[0]!.top?.reps).toBe(11);
  expect(log.lifts.get("c")!.entries[0]!.top).toBeNull();
});

test("only the owner's workouts and settled session and lift marks with matching IDs are used", () => {
  const mark = { status: "settled", lifterId: "mine", workoutId: "first", winner: "over", market: "session" } as const;
  const foreign = { ...workout, lifterId: "other", updatedAt: 3, sets: [{ ...set, exercise: second }] };
  const log = journal({
    ...source, workouts: [workout, foreign, { ...foreign, id: "private" }],
    lines: [
      mark, { ...mark, market: "lift", templateId: "a", winner: "under" },
      { ...mark, market: "week", winner: "under" },
      { ...mark, market: "lift", templateId: "a", status: "void" },
      { ...mark, market: "lift", templateId: "a", lifterId: "other" },
      { ...mark, lifterId: "other", winner: "under" },
      { ...mark, workoutId: "deleted" },
    ],
  });
  expect(log.history).toEqual([workout]);
  expect([...log.lifts.keys()]).toEqual(["a"]);
  expect([...log.marks]).toEqual([["first", "Met"]]);
  expect(log.lifts.get("a")!.entries[0]!.mark).toBe("Missed");
});
