import { expect, test } from "vitest";
import { calculateOdds } from "../odds";
import type { Line, Workout, WorkoutSet } from "../types";
import { toKg } from "../units";
import { resolveLine } from "./resolve";

const day = 86400000;
const monday = Date.parse("2026-12-21T05:00:00Z");
const zone = "America/New_York";
const common = {
  kind: "line", id: "line", lifterId: "lifter", unit: "lb", timeZone: zone,
  ruleVersion: "v5", openedAt: monday, locksAt: null, expiresAt: monday + 7 * day,
  status: "open", settledAt: null, workoutId: null, resultValue: null, voidReason: null,
} as const;
const lift: Line = { ...common, market: "lift", templateId: "bench", calledKg: toKg(200, "lb"),
  line: 8.5, winningNumber: 9, estimate: 8.7, p: null, odds: { over: 2, under: 2 } };
const session: Line = { ...common, market: "session", line: 1499.5, winningNumber: 1500,
  p: null, odds: { over: 2, under: 2 } };
const volume: Line = { ...session, market: "exercise_volume", templateId: "bench", ruleVersion: "v6" };
const week: Line = { ...common, market: "week", goal: 3, line: 1.5, winningNumber: 2,
  ...calculateOdds(3, 5, "week") };
function step(best: number, max: number): Line {
  return { ...common, market: "step_up", templateId: "bench", recentBestKg: toKg(best, "lb"),
    maxAllowedKg: toKg(max, "lb"), ...calculateOdds(0, 0, "step_up") };
}
function set(id: string, pounds: number, reps: number, overrides: Partial<WorkoutSet> = {}): WorkoutSet {
  return { id, exercise: { templateId: "bench", title: "Bench", type: "weight_reps", primaryMuscle: null },
    type: "normal", weightKg: toKg(pounds, "lb"), reps, ...overrides };
}
function workout(id: string, startTime: number, sets: WorkoutSet[]): Workout {
  return { id, lifterId: "lifter", startTime, createdAt: startTime, updatedAt: startTime, sets };
}
const trained = workout("previous", monday - day, [set("old", 200, 8)]);
const now = monday + 2 * day;

test("Lift uses the most reps at or above called weight, excluding warmups and other exercises", () => {
  const w = workout("first", monday + day, [set("heavier", 205, 9), set("heaviest", 210, 5),
    set("warm", 200, 20, { type: "warmup" }), set("light", 195, 20),
    set("other", 200, 30, { exercise: { ...set("x", 200, 1).exercise, templateId: "other" } })]);
  expect(resolveLine(lift, [w, trained], [], now)).toMatchObject({ status: "settled", winner: "over",
    resultValue: 9, workoutId: w.id, locksAt: w.startTime, evidence: [{ workoutId: w.id, setIds: ["heavier", "heaviest"] }] });
});

test("Lift below called weight voids; warmup-only and wrong exercise types cannot decide it", () => {
  const warm = workout("warm", monday + 1000, [set("w", 200, 9, { type: "warmup" })]);
  const ineligible = workout("bw", monday + 2000, [set("bw", 200, 9, {
    exercise: { ...set("a", 200, 9).exercise, type: "bodyweight_assisted_reps" },
  })]);
  expect(resolveLine(lift, [warm, ineligible, trained], [], now).status).toBe("open");
  const low = workout("low", monday + day, [set("low", 195, 20)]);
  expect(resolveLine(lift, [warm, ineligible, trained, low], [], now)).toMatchObject({ status: "void",
    voidReason: "weight_not_reached", workoutId: low.id, evidence: [{ workoutId: low.id, setIds: ["low"] }] });
});

test("RT13: Session sums eligible working volume in the line unit", () => {
  const w = workout("volume", monday + day, [set("real", 150, 10), set("warm", 200, 20, { type: "warmup" }),
    set("bw", 80, 20, { exercise: { ...set("a", 80, 20).exercise, type: "bodyweight_reps" } })]);
  const resolved = resolveLine(session, [w], [], now);
  expect(resolved).toMatchObject({ status: "settled", winner: "over", evidence: [{ workoutId: w.id, setIds: ["real"] }] });
  expect(resolved.resultValue).toBeCloseTo(1500);
});

test("exercise volume locks on the first matching workout and traces only the deciding sets in pounds", () => {
  const bench = set("bench", 150, 8);
  const other = set("other", 200, 10, { exercise: { ...bench.exercise, templateId: "other" } });
  const excluded = [other, set("warm", 200, 10, { type: "warmup" }), set("zero", 0, 10),
    set("bw", 150, 10, { exercise: { ...bench.exercise, type: "bodyweight_reps" } }),
    set("assisted", 150, 10, { exercise: { ...bench.exercise, type: "bodyweight_assisted_reps" } })];
  const first = workout("skip", monday + 1000, excluded);
  const next = workout("next", monday + day, [...excluded, bench, set("drop", 100, 2, { type: "dropset" })]);
  expect(resolveLine(volume, [first], [], now)).toEqual(volume);
  expect(resolveLine(volume, [first], [], volume.expiresAt)).toMatchObject({ status: "void", voidReason: "no_show" });
  const result = resolveLine(volume, [next, first], [], now);
  expect(result).toMatchObject({ status: "settled", winner: "under", workoutId: next.id, locksAt: next.startTime,
    evidence: [{ workoutId: next.id, setIds: ["bench", "drop"] }] });
  expect(result.resultValue).toBeCloseTo(1400);
});

test.each([
  set("bodyweight", 80, 20, { exercise: { ...set("a", 80, 20).exercise, type: "bodyweight_reps" } }),
  set("assisted", 80, 20, { exercise: { ...set("a", 80, 20).exercise, type: "bodyweight_assisted_reps" } }),
  set("warmup", 200, 20, { type: "warmup" }),
  set("zero-weight", 0, 20),
  set("zero-reps", 200, 0),
  set("missing-weight", 200, 20, { weightKg: null }),
  set("missing-reps", 200, 20, { reps: null }),
])("D20: a Session waits for eligible volume after $id, or expires as a no-show", ineligible => {
  const first = workout("no-volume", monday + 1000, [ineligible]);
  const next = workout("volume", monday + day, [set("real", 200, 9)]);
  expect(resolveLine(session, [first], [], now)).toEqual(session);
  expect(resolveLine(session, [first, next], [], now)).toMatchObject({ status: "settled", winner: "over",
    workoutId: next.id, locksAt: next.startTime, evidence: [{ workoutId: next.id, setIds: ["real"] }] });
  expect(resolveLine(session, [first], [], session.expiresAt)).toMatchObject({ status: "void", voidReason: "no_show" });
});

test.each([[200, 220, 220, "settled", "over"], [200, 220, 225, "void", null],
  [20, 25, 25, "settled", "over"], [20, 25, 30, "void", null]] as const)(
  "RT15: recent best %i, maximum %i, actual %i", (best, max, actual, status, winner) => {
    const w = workout("step", monday + day, [set("try", actual, 5)]);
    expect(resolveLine(step(best, max), [trained, w], [], now)).toMatchObject({ status, winner,
      voidReason: status === "void" ? "excessive_jump" : null, evidence: [{ workoutId: w.id, setIds: ["try"] }] });
  },
);

test("RT13: four reps cannot win Step-up; even a short excessive jump voids", () => {
  const short = workout("short", monday + day, [set("four", 210, 4), set("warm", 220, 8, { type: "warmup" })]);
  expect(resolveLine(step(200, 220), [trained, short], [], now)).toMatchObject({ status: "settled", winner: "under" });
  const excessive = { ...short, sets: [...short.sets, set("jump", 225, 1)] };
  expect(resolveLine(step(200, 220), [trained, excessive], [], now)).toMatchObject({ status: "void", voidReason: "excessive_jump" });
});

test.each([lift, step(200, 220)])("RT17: $market voids at 28 local days, not 27", line => {
  const w = workout("back", monday + day, [set("back", 210, 9)]);
  const previous = workout("old", w.startTime - 28 * day + 3600000, [set("old", 200, 8)]);
  expect(resolveLine(line, [previous, w], [], now)).toMatchObject({ status: "void", voidReason: "absence", workoutId: w.id });
  expect(resolveLine(line, [{ ...previous, startTime: previous.startTime + day }, w], [], now).status).toBe("settled");
});

test("RT9: expires exactly seven days after opening; a workout just before expiry still counts", () => {
  expect(resolveLine(session, [], [], session.expiresAt - 1).status).toBe("open");
  expect(resolveLine(session, [], [], session.expiresAt)).toMatchObject({ status: "void", voidReason: "no_show" });
  const w = workout("last", session.expiresAt - 1, [set("a", 200, 9)]);
  expect(resolveLine(session, [w], [], session.expiresAt + day).status).toBe("settled");
  expect(resolveLine(session, [{ ...w, startTime: session.expiresAt }], [], session.expiresAt).status).toBe("void");
});

test("RT10/11: pause voids, but a workout started before pause still decides the result", () => {
  const pause = { lifterId: "lifter", start: monday + day, end: null };
  expect(resolveLine(session, [], [pause], now)).toMatchObject({ status: "void", voidReason: "paused" });
  const w = workout("late-sync", pause.start - 1000, [set("a", 200, 9)]);
  expect(resolveLine(session, [w], [pause], now)).toMatchObject({ status: "settled", workoutId: w.id });
  expect(resolveLine(session, [{ ...w, startTime: pause.start }], [pause], now).status).toBe("void");
});

test("Week locks at first workout or end of Monday; D4 settles over or voids on pause", () => {
  const a = workout("a", monday + 3600000, []);
  const b = workout("b", monday + day, []);
  expect(resolveLine(week, [], [], now).locksAt).toBe(monday + day - 1);
  expect(resolveLine(week, [a], [], now)).toMatchObject({ status: "open", locksAt: a.startTime });
  const pause = { lifterId: "lifter", start: now, end: null };
  expect(resolveLine(week, [a], [pause], now)).toMatchObject({ status: "void", voidReason: "paused", resultValue: 1 });
  expect(resolveLine(week, [a, b], [pause], now)).toMatchObject({ status: "settled", winner: "over", resultValue: 2 });
});

test("RT16: Week caps count and evidence at goal; later workouts still resolve other markets", () => {
  const workouts = [1, 2, 3, 4].map(i => workout(String(i), monday + i * day, [set(String(i), 210, 9)]));
  const result = resolveLine(week, workouts, [], monday + 7 * day);
  expect(result).toMatchObject({ status: "settled", winner: "over", resultValue: 3, workoutId: "3",
    evidence: ["1", "2", "3"].map(workoutId => ({ workoutId, setIds: [] })) });
  expect(resolveLine(week, workouts.slice(0, 3), [], monday + 7 * day)).toEqual(result);
  for (const line of [lift, session, step(200, 220)]) {
    expect(resolveLine({ ...line, openedAt: monday + 3 * day + 1 }, workouts, [], monday + 7 * day))
      .toMatchObject({ status: "settled", workoutId: "4", winner: "over" });
  }
});
