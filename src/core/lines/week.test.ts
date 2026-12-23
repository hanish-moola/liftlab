import { expect, test } from "vitest";
import { DAY_MS } from "../config";
import { weekBounds } from "../time";
import type { Workout } from "../types";
import { openWeekLine } from "./week";

const monday = Date.parse("2026-12-21T00:00Z");
const opening = { id: "week", lifterId: "sample", openedAt: monday, timeZone: "UTC", unit: "kg", goal: 3 } as const;

function workout(startTime: number, id = String(startTime)): Workout {
  return { id, lifterId: opening.lifterId, startTime, createdAt: startTime, updatedAt: startTime, sets: [] };
}

/** Counts ordered oldest to newest, ending with the last full local week. */
function history(counts: readonly number[], now = monday, timeZone = "UTC"): Workout[] {
  return counts.flatMap((count, i) => {
    const { start } = weekBounds(now, timeZone, i - counts.length);
    return Array.from({ length: count }, (_, n) => workout(start + n * 60_000));
  });
}

test("Week requires a goal and six complete calendar weeks of history", () => {
  expect(openWeekLine(history([1, 1, 1, 1, 1, 1]), { ...opening, goal: null })).toEqual({
    kind: "no_line", market: "week", reason: "no_goal",
  });
  expect(openWeekLine([], { ...opening, goal: undefined })).toEqual({
    kind: "no_line", market: "week", reason: "no_goal",
  });
  expect(openWeekLine([], opening)).toEqual({
    kind: "no_line", market: "week", reason: "insufficient_history", missing: 6,
  });
  expect(openWeekLine(history([1, 1, 1, 1, 1]), opening)).toEqual({
    kind: "no_line", market: "week", reason: "insufficient_history", missing: 1,
  });
  expect(openWeekLine(history([1, 1, 1, 1, 1, 1]), opening)).toMatchObject({
    kind: "line", status: "open", market: "week", line: 1.5, winningNumber: 2,
    ...opening, ruleVersion: "v5", p: 0.5, odds: { over: 2, under: 2 },
    locksAt: monday + DAY_MS, expiresAt: monday + 7 * DAY_MS,
    settledAt: null, workoutId: null, voidReason: null, resultValue: null,
  });
});

test("Week counts empty weeks and counts workouts irrespective of their sets", () => {
  expect(openWeekLine(history([2, 0, 0, 0, 0, 2]), opening)).toMatchObject({
    kind: "line", line: 0.5, winningNumber: 1,
  });
});

test("the first logged workout's week counts once that calendar week has finished", () => {
  const workouts = history([1, 1, 1, 1, 1, 1]);
  workouts[0] = workout(workouts[0]!.startTime + 6 * DAY_MS);
  expect(openWeekLine(workouts, opening)).toMatchObject({ kind: "line", p: 0.5 });
});

test.each([1, 6, 2.5, NaN, Infinity])("rejects an invalid weekly goal of %s", goal => {
  expect(() => openWeekLine(history([1, 1, 1, 1, 1, 1]), { ...opening, goal })).toThrow(RangeError);
});

test.each([2, 3, 4, 5])("Week never sets its line above goal %i minus 0.5", goal => {
  expect(openWeekLine(history([8, 8, 8, 8, 8, 8]), { ...opening, goal })).toMatchObject({
    kind: "line", line: goal - 0.5, winningNumber: goal,
  });
});

test("past-goal workouts do not inflate the median of a sparse Week history", () => {
  const capped = history([5, 0, 0, 0, 5, 5]);
  const extra = history([9, 0, 0, 0, 9, 9]);
  expect(openWeekLine(capped, { ...opening, goal: 5 })).toMatchObject({ kind: "line", line: 2.5 });
  expect(openWeekLine(extra, { ...opening, goal: 5 })).toEqual(openWeekLine(capped, { ...opening, goal: 5 }));
});

test("Week scores all eligible past weeks, including empty outcomes, against the current goal and its 50% prior", () => {
  const workouts = history([3, 3, 3, 3, 3, 3, 0, 3, 5]);
  expect(openWeekLine(workouts, opening)).toMatchObject({
    kind: "line", line: 2.5, goal: 3, p: 7 / 13, odds: { over: 1.9, under: 2.2 },
  });
  expect(openWeekLine(workouts, { ...opening, goal: 5 })).toMatchObject({
    kind: "line", line: 3.5, goal: 5, p: 6 / 13, odds: { over: 2.2, under: 1.9 },
  });
});

test("Week odds replay each historical line using that week's preceding six full weeks", () => {
  const workouts = history([1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 2]);
  // The first four historical openings hit over 1.5. The last two miss 2.5.
  expect(openWeekLine(workouts, { ...opening, goal: 5 })).toMatchObject({
    kind: "line", line: 2.5, p: 9 / 16, odds: { over: 1.8, under: 2.3 },
  });
});

test("RT12: a Sunday 11:30 PM workout is part of the prior local week even across DST", () => {
  const timeZone = "America/New_York";
  const openedAt = Date.parse("2026-03-09T04:00Z");
  const options = { ...opening, timeZone, openedAt, goal: 5 };
  const workouts = history([1, 1, 2, 2, 2, 1], openedAt, timeZone);
  const sunday = workout(Date.parse("2026-03-09T03:30Z"));
  expect(openWeekLine(workouts, options)).toMatchObject({ kind: "line", line: 1.5 });
  expect(openWeekLine([...workouts, sunday], options)).toMatchObject({
    kind: "line", line: 2.5, openedAt,
    locksAt: Date.parse("2026-03-10T04:00Z"),
    expiresAt: Date.parse("2026-03-16T04:00Z"),
  });
});

test("Week expires at the next local Monday even during a 23-hour DST transition day", () => {
  const timeZone = "America/New_York";
  const openedAt = Date.parse("2026-03-02T05:00Z");
  const workouts = history([1, 1, 1, 1, 1, 1], openedAt, timeZone);
  expect(openWeekLine(workouts, { ...opening, openedAt, timeZone })).toMatchObject({
    kind: "line", openedAt,
    locksAt: Date.parse("2026-03-03T05:00Z"),
    expiresAt: Date.parse("2026-03-09T04:00Z"),
  });
});

test("RT1 and D5: a deferred Week opening uses Monday midnight and excludes all current and later workouts", () => {
  const workouts = history([1, 2, 3, 4, 0, 1, 2, 3]);
  const original = openWeekLine(workouts, opening);
  expect(original).toMatchObject({ kind: "line" });
  const future = [workout(monday), workout(monday + DAY_MS), workout(monday + 8 * DAY_MS)];
  const deferred = { ...opening, openedAt: monday + 2 * DAY_MS };
  expect(openWeekLine([...future, ...workouts].reverse(), opening)).toEqual(original);
  expect(openWeekLine([...future, ...workouts], deferred)).toEqual(original);
  expect(openWeekLine([...future, ...history([1, 1, 1, 1, 1])], opening)).toMatchObject({
    kind: "no_line", reason: "insufficient_history", missing: 1,
  });
});

test("a deferred Week opening uses the supplied Monday goal for both the cap and historical odds", () => {
  const workouts = history([4, 4, 4, 4, 4, 4, 2]);
  const mondayGoal = { ...opening, goal: 2 };
  const original = openWeekLine(workouts, mondayGoal);
  expect(original).toMatchObject({ kind: "line", line: 1.5, goal: 2, p: 6 / 11 });
  expect(openWeekLine(workouts, { ...mondayGoal, openedAt: monday + 2 * DAY_MS })).toEqual(original);
});

test("Week rejects another lifter's past history", () => {
  expect(() => openWeekLine(history([1, 1, 1, 1, 1, 1]).map(w => ({ ...w, lifterId: "other" })), opening))
    .toThrow(/lifter/i);
});
