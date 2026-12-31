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
  lifterId: "mine", unit: "lb", timeZone: "America/New_York", workouts: [workout], exercises: [], lines: [], calls: [],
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

test("a single rep uses the actual weight in the selected unit", () => {
  const workouts = [{ ...workout, sets: [{ ...set, reps: 1 }] }];
  for (const unit of ["kg", "lb"] as const) {
    const entry = journal({ ...source, unit, workouts }).lifts.get("a")!.entries[0]!;
    expect(entry.estimatedMax).toBeCloseTo(unit === "kg" ? set.weightKg! : 120);
  }
});

test("Hevy exercise and set indices sort numerically before grouping, without changing the snapshot", () => {
  const sets = Array.from({ length: 11 }, (_, index) => ({
    ...set, id: index + ":0", exercise: { ...bench, templateId: String(index) },
  }));
  sets.push({ ...sets[2]!, id: "2:10" }, { ...sets[2]!, id: "2:2" });
  sets.sort((a, b) => a.id.localeCompare(b.id));
  const original = sets.map(s => s.id);
  const session = journal({ ...source, workouts: [{ ...workout, sets }] }).sessions[0]!;
  expect([...session.entries.keys()]).toEqual(Array.from({ length: 11 }, (_, index) => String(index)));
  expect(session.entries.get("2")!.sets.map(s => s.id)).toEqual(["2:0", "2:2", "2:10"]);
  expect(sets.map(s => s.id)).toEqual(original);
});

const mark = {
  id: "session", status: "settled", settledAt: 1, lifterId: "mine", workoutId: "first",
  winner: "over", market: "session",
} as const;
const lift = { ...mark, id: "lift", market: "lift", templateId: "a", winner: "under" } as const;
const call = { lineId: mark.id, callerId: "mine", result: "win", voidReason: null } as const;
const liftCall = { ...call, lineId: lift.id, result: "loss" } as const;

test.each([
  { reason: "no call", calls: [] },
  { reason: "another person's calls", calls: [call, liftCall].map(c => ({ ...c, callerId: "other" })) },
  { reason: "refunded calls", calls: [call, liftCall].map(c => ({ ...c, result: "void" as const })) },
  { reason: "late calls", calls: [call, liftCall].map(c => ({ ...c, result: "void" as const, voidReason: "late_call" as const })) },
  { reason: "a call on a different line", calls: [{ ...call, lineId: "unrelated" }] },
])("settled lines don't count with $reason", ({ calls }) => {
  const log = journal({ ...source, lines: [mark, lift], calls });
  expect(log.marks).toEqual([]);
  expect(log.sessions[0]!.marks).toEqual([]);
  expect(log.lifts.get("a")!.entries[0]!.marks).toEqual([]);
});

test("multiple valid calls and a refund on the same line count once, with edit status per line", () => {
  const log = journal({
    ...source, lines: [mark, { ...lift, settledAt: 0 }],
    calls: [call, call, liftCall, liftCall, { ...call, result: "void" }],
  });
  expect(log.marks).toEqual([{ lineId: "session", result: "Met", edited: false }]);
  expect(log.sessions[0]!.marks).toEqual(log.marks);
  expect(log.lifts.get("a")!.entries[0]!.marks).toEqual([{ lineId: "lift", result: "Missed", edited: true }]);
});

test("only the owner's workouts and settled session and lift marks with matching IDs are used", () => {
  const foreign = { ...workout, lifterId: "other", updatedAt: 3, sets: [{ ...set, exercise: second }] };
  const log = journal({
    ...source, workouts: [workout, foreign, { ...foreign, id: "private" }], calls: [call, liftCall],
    lines: [
      mark, lift,
      { ...mark, market: "week", winner: "under" },
      { ...mark, market: "lift", templateId: "a", status: "void" },
      { ...mark, market: "lift", templateId: "a", lifterId: "other" },
      { ...mark, lifterId: "other", winner: "under" },
      { ...mark, workoutId: "deleted" },
    ],
  });
  expect(log.history).toEqual([workout]);
  expect([...log.lifts.keys()]).toEqual(["a"]);
  expect(log.marks).toEqual([{ lineId: "session", result: "Met", edited: false }]);
  expect(log.lifts.get("a")!.entries[0]!.marks).toEqual([{ lineId: "lift", result: "Missed", edited: false }]);
});
