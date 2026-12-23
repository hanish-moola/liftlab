import { expect, test } from "vitest";
import type { Call, Line } from "../types";
import { callVoidReason, canOpenLine, validateCall } from "./calls";

const monday = Date.parse("2026-12-21T05:00:00Z");
const line: Line = {
  kind: "line", id: "line", lifterId: "lifter", market: "session", unit: "lb",
  timeZone: "America/New_York", ruleVersion: "v5", openedAt: monday,
  locksAt: null, expiresAt: monday + 7 * 86400000, odds: { over: 2, under: 2 },
  line: 500.5, winningNumber: 501, p: null, status: "open", settledAt: null,
  workoutId: null, resultValue: null, voidReason: null,
};
const call: Call = {
  id: "call", lineId: line.id, callerId: "lifter", side: "over", crewId: null,
  stake: 50, placedAt: monday + 1000,
};

test("RT5: only over is allowed on one's own live line", () => {
  expect(() => validateCall(line, { ...call, side: "under" }, [])).toThrow(/own/i);
  expect(() => validateCall(line, call, [])).not.toThrow();
  expect(() => validateCall(line, { ...call, callerId: "friend", side: "under" }, [])).not.toThrow();
});

test("D8: only one call per person per line, across balances", () => {
  expect(() => validateCall(line, { ...call, id: "second", crewId: "crew" }, [call])).toThrow(/already/i);
  expect(() => validateCall(line, { ...call, id: "second", callerId: "friend" }, [call])).not.toThrow();
});

test("RT6: a call one second after the workout start is late, one at the start is valid", () => {
  const start = monday + 2000;
  expect(callVoidReason({ ...call, placedAt: start }, start)).toBeNull();
  expect(callVoidReason({ ...call, placedAt: start + 1000 }, start)).toBe("late_call");
  expect(() => validateCall({ ...line, locksAt: start }, { ...call, placedAt: start + 1000 }, [])).toThrow(/lock/i);
});

test("Week accepts calls through Monday in the opening time zone", () => {
  const week: Line = { ...line, market: "week", goal: 3, p: 0.5, line: 2.5, winningNumber: 3 };
  const tuesday = Date.parse("2026-12-22T05:00:00Z");
  expect(() => validateCall(week, { ...call, placedAt: tuesday - 1 }, [])).not.toThrow();
  expect(() => validateCall(week, { ...call, placedAt: tuesday }, [])).toThrow(/lock/i);
});

test("D8: a separate open Lift slot exists for each template, other markets have one", () => {
  const lift: Line = { ...line, market: "lift", templateId: "bench", calledKg: 90, estimate: 8.5 };
  expect(canOpenLine(line, [line])).toBe(false);
  expect(canOpenLine(lift, [line])).toBe(true);
  expect(canOpenLine(lift, [lift])).toBe(false);
  expect(canOpenLine(lift, [{ ...lift, templateId: "squat" }])).toBe(true);
  expect(canOpenLine(line, [{ ...line, lifterId: "other" }])).toBe(true);
});
