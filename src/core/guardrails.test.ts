import { expect, test } from "vitest";
import { DAY_MS } from "./config";
import { daysAway, hasTrainingSpike, isAbsenceBlocked, restartWeightKg } from "./guardrails";
import type { Exercise, Pause, Workout, WorkoutSet } from "./types";

const now = Date.parse("2026-12-22T12:00Z");
const zone = "UTC";
const press: Exercise = {
  templateId: "press", title: "Press", type: "weight_reps", primaryMuscle: "chest",
};

function set(weightKg: number, overrides: Partial<WorkoutSet> = {}): WorkoutSet {
  return { id: "set", exercise: press, type: "normal", weightKg, reps: 8, ...overrides };
}

function workout(days: number, ...sets: WorkoutSet[]): Workout {
  const startTime = now - days * DAY_MS;
  return { id: `workout-${days}`, lifterId: "sample", startTime, createdAt: startTime, updatedAt: startTime, sets };
}

function historyAt(days: number): Workout[] {
  return [
    workout(days + 3, set(200)), // Outside the three most recent sessions.
    workout(days + 1, set(100), set(70)),
    workout(days, set(120), set(300, { type: "warmup" })),
    workout(days + 2, set(80)),
  ];
}

test.each([[27, false], [28, true], [200, true]])(
  "%i days away blocks absence: %s",
  (days, blocked) => {
    expect(daysAway(historyAt(days), press.templateId, now, zone)).toBe(days);
    expect(isAbsenceBlocked(daysAway(historyAt(days), press.templateId, now, zone))).toBe(blocked);
  },
);

test("absence changes at the lifter's local midnight across daylight saving", () => {
  const last = workout(28, set(100));
  const history = [{ ...last, startTime: Date.parse("2026-02-09T00:00-05:00") }];
  const midnight = Date.parse("2026-03-09T00:00-04:00");
  const timeZone = "America/New_York";
  expect(daysAway(history, press.templateId, midnight - 1, timeZone)).toBe(27);
  expect(daysAway(history, press.templateId, midnight, timeZone)).toBe(28);
});

test.each([[27, null], [28, 90], [56, 90], [57, 80], [200, 80]])(
  "restart uses the median top weight at %i days away (kg: %s)",
  (days, expected) => {
    expect(restartWeightKg(historyAt(days), press.templateId, now, zone)).toBe(expected);
  },
);

test("RT22: thirty days paused still count toward absence and restart", () => {
  const pause: Pause = { lifterId: "sample", start: now - 30 * DAY_MS, end: now };
  const history = historyAt(30);
  const resumedAt = pause.end!;
  expect(history.find(w => w.startTime === pause.start)).toBeDefined();
  expect(daysAway(history, press.templateId, resumedAt, zone)).toBe(30);
  expect(isAbsenceBlocked(daysAway(history, press.templateId, resumedAt, zone))).toBe(true);
  expect(restartWeightKg(history, press.templateId, resumedAt, zone)).toBe(90);
});

test("only past working sets for the same eligible template mark a lift session", () => {
  const history = [
    workout(-1, set(400)),
    workout(0, set(400)),
    workout(1, set(400, { type: "warmup" })),
    workout(2, set(400, { exercise: { ...press, templateId: "other" } })),
    workout(3, set(400, { exercise: { ...press, type: "weight_duration" } })),
    workout(28, set(100, { exercise: { ...press, title: "Renamed press" } })),
    workout(29, set(80)),
    workout(30, set(120)),
  ];
  expect(daysAway(history, press.templateId, now, zone)).toBe(28);
  expect(restartWeightKg(history, press.templateId, now, zone)).toBe(90);
  expect(daysAway(history, "missing", now, zone)).toBeNull();
  expect(isAbsenceBlocked(null)).toBe(false);
  expect(restartWeightKg([], press.templateId, now, zone)).toBeNull();
});

test.each([null, 0, -1])("sets with %s reps do not end an absence or enter the restart baseline", reps => {
  const incomplete = workout(1, set(100, { reps }));
  const baseline = [...historyAt(28), workout(28.5, set(100, { reps }))];
  const history = [...baseline, incomplete];
  expect(daysAway([incomplete], press.templateId, now, zone)).toBeNull();
  expect(restartWeightKg([incomplete], press.templateId, now, zone)).toBeNull();
  expect(daysAway(history, press.templateId, now, zone)).toBe(28);
  expect(isAbsenceBlocked(daysAway(history, press.templateId, now, zone))).toBe(true);
  expect(restartWeightKg(history, press.templateId, now, zone)).toBe(90);
  expect(restartWeightKg(baseline, press.templateId, now, zone)).toBe(90);
});

test("a positive-rep working set marks training even without a measured weight", () => {
  const history = [...historyAt(28), workout(1, set(100, { reps: 1, weightKg: null }))];
  expect(daysAway(history, press.templateId, now, zone)).toBe(1);
  expect(isAbsenceBlocked(daysAway(history, press.templateId, now, zone))).toBe(false);
  expect(restartWeightKg(history, press.templateId, now, zone)).toBeNull();
});

test("restart returns the unrounded weight in kg", () => {
  expect(restartWeightKg([workout(28, set(82.5))], press.templateId, now, zone)).toBe(74.25);
});

test("restart uses available recent sessions when there are fewer than three", () => {
  expect(restartWeightKg([workout(28, set(100))], press.templateId, now, zone)).toBe(90);
  expect(restartWeightKg([workout(28, set(80)), workout(29, set(100))], press.templateId, now, zone)).toBe(81);
});

function countSets(count: number): WorkoutSet[] {
  return Array.from({ length: count }, (_, i) => set(100, { id: `set-${i}` }));
}

test("spike is false at exactly 1.5 times the average and true above it", () => {
  const baseline = [7, 14, 21, 28].map(days => workout(days, ...countSets(8)));
  expect(hasTrainingSpike([...baseline, workout(6, ...countSets(12))], now, zone)).toBe(false);
  expect(hasTrainingSpike([...baseline, workout(6, ...countSets(13))], now, zone)).toBe(true);
});

test("D12: empty baseline weeks count as zero, including with no history", () => {
  expect(hasTrainingSpike([], now, zone)).toBe(false);
  expect(hasTrainingSpike([workout(1, set(100))], now, zone)).toBe(true);
  const baseline = workout(7, ...countSets(8));
  expect(hasTrainingSpike([baseline, workout(1, ...countSets(3))], now, zone)).toBe(false);
  expect(hasTrainingSpike([baseline, workout(1, ...countSets(4))], now, zone)).toBe(true);
});

test.each([null, 0, -1])("spike excludes sets with %s reps from both windows", reps => {
  const incomplete = countSets(3).map(s => ({ ...s, reps }));
  const baseline = workout(7, ...countSets(8));
  expect(hasTrainingSpike([workout(1, ...incomplete)], now, zone)).toBe(false);
  expect(hasTrainingSpike([baseline, workout(1, ...countSets(3), ...incomplete)], now, zone)).toBe(false);
  expect(hasTrainingSpike([
    workout(7, ...countSets(8), ...incomplete),
    workout(1, ...countSets(4)),
  ], now, zone)).toBe(true);
});

test("spike counts working sets across exercises, excludes warm-ups and honors window boundaries", () => {
  const history = [
    workout(35, ...countSets(100)), // Too old.
    workout(34, ...countSets(8)),
    workout(7, ...countSets(8)),
    workout(6, ...countSets(3)),
    workout(0.25, set(0, { exercise: { ...press, type: "bodyweight_reps" } })),
    workout(1, set(100, { type: "failure" }), set(60, { type: "dropset" }), set(100, { type: "warmup" })),
    workout(0, ...countSets(100)), // At opening, excluded.
    workout(-1, ...countSets(100)),
  ];
  // 6 recent working sets vs a baseline average of 4: exactly 1.5x.
  expect(hasTrainingSpike(history, now, zone)).toBe(false);
  expect(hasTrainingSpike([...history, workout(2, set(0, { exercise: { ...press, type: "duration" } }))], now, zone)).toBe(true);
});
