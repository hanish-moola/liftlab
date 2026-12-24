import { expect, test } from "vitest";
import { dayBounds, daysBetween, weekBounds } from "./time";

const zone = "America/New_York";

test.each([
  ["2026-02-09T00:00-05:00", "2026-03-09T00:00-04:00"],
  ["2026-10-05T00:00-04:00", "2026-11-02T00:00-05:00"],
])("day 28 starts at local midnight despite the clock change after %s", (from, to) => {
  const start = Date.parse(from);
  const midnight = Date.parse(to);
  expect(daysBetween(start, midnight - 1, zone)).toBe(27);
  expect(daysBetween(start, midnight, zone)).toBe(28);
  expect(daysBetween(midnight, start, zone)).toBe(-28);
});

test("days away change at midnight in the requested zone", () => {
  const start = Date.parse("2026-07-05T23:30-04:00");
  const end = Date.parse("2026-07-06T00:30-04:00");
  expect(daysBetween(start, end, zone)).toBe(1);
  expect(daysBetween(start, end, "UTC")).toBe(0);
});

test.each([
  ["2026-03-08T07:00Z", "2026-03-02T05:00Z", "2026-03-09T04:00Z"],
  ["2026-11-01T06:00Z", "2026-10-26T04:00Z", "2026-11-02T05:00Z"],
])("both Mondays use their own UTC offsets around %s", (now, monday, next) => {
  const start = Date.parse(monday);
  const end = Date.parse(next);
  const bounds = { start, end };
  expect(weekBounds(Date.parse(now), zone)).toEqual(bounds);
  expect(weekBounds(start, zone)).toEqual(bounds);
  expect(weekBounds(end - 1, zone)).toEqual(bounds);
  expect(weekBounds(end, zone).start).toBe(end);
  expect(weekBounds(end, zone, -1)).toEqual(bounds);
  expect(weekBounds(start, zone, 1).start).toBe(end);
});

test("RT12: Sunday 11:30 PM belongs to the lifter's week even on UTC Monday", () => {
  const now = Date.parse("2026-07-05T23:30:00-04:00");
  expect(weekBounds(now, zone)).toEqual({
    start: Date.parse("2026-06-29T04:00Z"),
    end: Date.parse("2026-07-06T04:00Z"),
  });
  expect(weekBounds(now, "UTC").start).toBe(Date.parse("2026-07-06T00:00Z"));
});

test("local Monday bounds work with fractional offsets and across New Year", () => {
  const now = Date.parse("2025-12-28T18:20Z");
  const start = Date.parse("2025-12-28T18:15Z");
  expect(dayBounds(now, "Asia/Kathmandu")).toEqual({
    start, end: Date.parse("2025-12-29T18:15Z"),
  });
  expect(weekBounds(now, "Asia/Kathmandu")).toEqual({
    start, end: Date.parse("2026-01-04T18:15Z"),
  });
});

test("a skipped local midnight starts at the first instant of the day", () => {
  expect(dayBounds(Date.parse("2018-11-04T12:00Z"), "America/Sao_Paulo")).toEqual({
    start: Date.parse("2018-11-04T03:00Z"),
    end: Date.parse("2018-11-05T02:00Z"),
  });
});

test("a repeated midnight starts with the first occurrence", () => {
  expect(dayBounds(Date.parse("2026-11-01T05:30Z"), "America/Havana")).toEqual({
    start: Date.parse("2026-11-01T04:00Z"),
    end: Date.parse("2026-11-02T05:00Z"),
  });
});

test("a bad time zone, invalid instant or fractional offset fails explicitly", () => {
  expect(() => weekBounds(0, "Missing/Zone")).toThrow(RangeError);
  expect(() => weekBounds(NaN, zone)).toThrow(RangeError);
  expect(() => weekBounds(0, zone, 0.5)).toThrow(RangeError);
});
