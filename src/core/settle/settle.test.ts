import { expect, test } from "vitest";
import { ringPayouts } from "../rust/bank";
import type { Call, Goal, LedgerEntry, Line, Workout } from "../types";
import { toKg } from "../units";
import { applyEntries, balance, openingEntries, stakeEntries } from "./ledger";
import { settleGoalBonus, settleLine } from "./settle";

const day = 86400000;
const monday = Date.parse("2026-12-21T05:00:00Z");
const zone = "America/New_York";
const solo = { userId: "lifter", crewId: null };
const friend = { userId: "friend", crewId: "crew" };
const line: Line = { kind: "line", id: "line", lifterId: solo.userId, market: "lift", templateId: "bench",
  calledKg: toKg(200, "lb"), line: 8.5, winningNumber: 9, estimate: 8.7, p: null, odds: { over: 2, under: 2 },
  status: "open", settledAt: null, workoutId: null, resultValue: null, voidReason: null,
  unit: "lb", timeZone: zone, ruleVersion: "v5", openedAt: monday, locksAt: null, expiresAt: monday + 7 * day };
const workout: Workout = { id: "workout", lifterId: solo.userId, startTime: monday + day,
  createdAt: monday + day + 1000, updatedAt: monday + day + 1000, sets: [{ id: "set", type: "normal",
    exercise: { templateId: "bench", title: "bench", type: "weight_reps", primaryMuscle: null },
    weightKg: toKg(200, "lb"), reps: 9 }] };
const call: Call = { id: "call", callerId: solo.userId, crewId: null, lineId: line.id, side: "over", stake: 100,
  placedAt: monday + 1000 };
const late: Call = { ...call, id: "late", callerId: friend.userId, crewId: friend.crewId,
  placedAt: workout.startTime + 1000 };
const now = workout.createdAt + 1000;
function stakes(calls: Call[]): LedgerEntry[] {
  let ledger = [solo, friend].flatMap(account => openingEntries(account, monday));
  for (const placed of calls) ledger = applyEntries(ledger, stakeEntries(ledger, placed));
  return ledger;
}
function input(calls = [call], workouts = [workout]) {
  return { line, calls, workouts, pauses: [], ledger: stakes(calls), openCalls: calls, now };
}

test("RT6/7: late call is refunded independently, and repeating the same settlement pays once", () => {
  const params = input([call, late]);
  const settled = settleLine(params);
  expect(settled.line.status).toBe("settled");
  expect(settled.calls).toEqual([{ callId: call.id, result: "win", voidReason: null },
    { callId: late.id, result: "void", voidReason: "late_call" }]);
  const ledger = applyEntries(params.ledger, settled.entries);
  expect(balance(ledger, solo)).toBe(1100);
  expect(balance(ledger, friend)).toBe(1000);
  expect(settleLine({ ...params, line: settled.line, ledger, now: now + 1000 }).entries).toEqual([]);
  expect(applyEntries(ledger, settleLine(params).entries)).toEqual(ledger);
});

test("RT25: nine and fourteen reps pay the same amount", () => {
  const a = settleLine(input());
  const b = settleLine(input([call], [{ ...workout, sets: [{ ...workout.sets[0]!, reps: 14 }] }]));
  expect(a.entries).toEqual(b.entries);
  expect(a.entries.find(entry => entry.reason === "payout")?.amount).toBe(200);
});

test("RT9: no show refunds everyone", () => {
  const params = input([call, { ...late, placedAt: call.placedAt }], []);
  const result = settleLine({ ...params, now: line.expiresAt });
  expect(result.line).toMatchObject({ status: "void", voidReason: "no_show" });
  expect(result.entries.filter(entry => entry.reason === "refund").map(entry => entry.amount)).toEqual([100, 100]);
});

test("RT10/11: a late sync after an already-refunded pause reverses the refund and settles", () => {
  const params = input();
  const pauses = [{ lifterId: line.lifterId, start: workout.startTime + 500, end: null }];
  const paused = settleLine({ ...params, pauses, workouts: [] });
  expect(paused.line).toMatchObject({ status: "void", voidReason: "paused" });
  const ledger = applyEntries(params.ledger, paused.entries);
  const result = settleLine({ ...params, pauses, line: paused.line, ledger, now: now + 1000 });
  expect(result.line).toMatchObject({ status: "settled", winner: "over", workoutId: workout.id });
  expect(result.entries.map(entry => [entry.reason, entry.amount])).toEqual([["reversal", -100], ["payout", 200]]);
  expect(balance(applyEntries(ledger, result.entries), solo)).toBe(1100);
});

test("RT8: deletion is judged by event time (24 hours inclusive) and appends a refund and reversal", () => {
  const params = input();
  const result = settleLine(params);
  const ledger = applyEntries(params.ledger, result.entries);
  const revise = { ...params, line: result.line, ledger, workouts: [], now: now + 3 * day };
  const event = { kind: "delete", id: "delete-event", workoutId: workout.id, occurredAt: now + day } as const;
  const deleted = settleLine({ ...revise, event });
  expect(deleted.line).toMatchObject({ status: "void", voidReason: "workout_deleted", settledAt: now,
    workoutId: workout.id, evidence: [{ workoutId: workout.id, setIds: ["set"] }] });
  expect(deleted.entries.map(entry => [entry.reason, entry.amount])).toEqual([["reversal", -200], ["refund", 100]]);
  const updatedLedger = applyEntries(ledger, deleted.entries);
  expect(updatedLedger.slice(0, ledger.length)).toEqual(ledger);
  expect(balance(updatedLedger, solo)).toBe(1000);
  expect(settleLine({ ...revise, event, line: deleted.line, ledger: updatedLedger }).entries).toEqual([]);
  expect(settleLine({ ...revise, event: { ...event, occurredAt: now + day + 1 } }).entries).toEqual([]);
});

test("edits can change a win to loss and back, with the original edit deadline", () => {
  const params = input();
  const original = settleLine(params);
  let ledger = applyEntries(params.ledger, original.entries);
  const edit = { kind: "edit", id: "edit1", workoutId: workout.id, occurredAt: now + 1000 } as const;
  const edited = settleLine({ ...params, line: original.line, ledger, now: now + 2000, event: edit,
    workouts: [{ ...workout, sets: [{ ...workout.sets[0]!, reps: 8 }] }] });
  expect(edited.line).toMatchObject({ winner: "under", settledAt: now });
  expect(edited.entries.map(entry => entry.amount)).toEqual([-200]);
  ledger = applyEntries(ledger, edited.entries);
  const restored = settleLine({ ...params, line: edited.line, ledger, now: now + 3000,
    event: { ...edit, id: "edit2", occurredAt: now + 3000 } });
  expect(restored.entries.map(entry => entry.amount)).toEqual([200]);
  expect(balance(applyEntries(ledger, restored.entries), solo)).toBe(1100);
});

test("deferred Monday check counts the still-open stake before recording a loss", () => {
  const nextMonday = monday + 7 * day;
  let ledger = stakes([call]);
  for (let i = 0; i < 9; i++) ledger = applyEntries(ledger, stakeEntries(ledger, { ...call, id: `lost-${i}` }));
  const result = settleLine({ ...input(), ledger, now: nextMonday,
    workouts: [{ ...workout, sets: [{ ...workout.sets[0]!, reps: 8 }] }] });
  expect(result.entries).toMatchObject([{ reason: "top_up", amount: 0 }]);
  expect(balance(applyEntries(ledger, result.entries), solo)).toBe(0);
});

test("RT16: goal bonus pays every selected recipient and solo once, independent of a Week call", () => {
  const goal: Goal = { lifterId: solo.userId, weekStart: monday, targetWorkouts: 2 };
  const second = { ...workout, id: "second", startTime: workout.startTime + day };
  const third = { ...workout, id: "third", startTime: workout.startTime + 2 * day };
  const ledger = stakes([]);
  const params = { goal, timeZone: zone, workouts: [workout], pauses: [], ledger,
    recipients: [friend], openCalls: [], now: monday + 4 * day };
  expect(settleGoalBonus(params)).toEqual([]);
  const bonus = settleGoalBonus({ ...params, workouts: [workout, second] });
  expect(bonus.map(entry => entry.amount)).toEqual([10, 10]);
  const paid = applyEntries(ledger, bonus);
  expect(balance(paid, solo)).toBe(1010);
  expect(balance(paid, friend)).toBe(1010);
  expect(settleGoalBonus({ ...params, ledger: paid, workouts: [workout, second, third] })).toEqual([]);
});

test("RT16: a past-goal workout can still earn ring points", () => {
  const other = { ...workout, sets: [] };
  const second = { ...other, id: "second", startTime: workout.startTime + day };
  const third = { ...workout, id: "third", startTime: workout.startTime + 2 * day,
    sets: [...workout.sets, { ...workout.sets[0]!, id: "set2" }] };
  const payouts = ringPayouts({ lifterId: solo.userId, timeZone: zone, pauses: [], history: [other, second, third] },
    [{ lifterId: solo.userId, templateId: "bench", addedAt: monday, removedAt: null }], monday + 4 * day);
  expect(payouts).toMatchObject([{ workoutId: "third", points: 10, setIds: ["set", "set2"] }]);
});

test("Week honors stored odds and refunds calls after Monday even without a Monday workout", () => {
  const week: Line = { ...line, market: "week", goal: 2, line: 1.5, winningNumber: 2,
    p: 0.4, odds: { over: 2.5, under: 1.7 } };
  const second = { ...workout, id: "second", startTime: workout.startTime + day };
  const params = input([call, late], [workout, second]);
  const result = settleLine({ ...params, line: week, now: week.expiresAt });
  expect(result.line).toMatchObject({ winner: "over", resultValue: 2, locksAt: monday + day - 1 });
  expect(result.calls).toEqual([{ callId: call.id, result: "win", voidReason: null },
    { callId: late.id, result: "void", voidReason: "late_call" }]);
  expect(result.entries.filter(entry => entry.callId !== null).map(entry => entry.amount)).toEqual([250, 100]);
});

test("Week late sync updates its count without extending an already-settled edit window", () => {
  const week: Line = { ...line, market: "week", goal: 3, line: 1.5, winningNumber: 2, p: 0.5 };
  const params = { ...input(), line: week, now: week.expiresAt };
  const original = settleLine(params);
  expect(original.line).toMatchObject({ winner: "under", resultValue: 1 });
  const second = { ...workout, id: "second", startTime: workout.startTime + day };
  const ledger = applyEntries(params.ledger, original.entries);
  const sync = settleLine({ ...params, line: original.line, workouts: [workout, second], ledger,
    now: params.now + day / 2, event: { kind: "sync", id: "new-workout", workoutId: second.id, occurredAt: params.now + day / 2 } });
  expect(sync.line).toMatchObject({ winner: "over", resultValue: 2, settledAt: params.now });
  expect(sync.entries.find(entry => entry.reason === "payout")?.amount).toBe(200);
});

test("an edit moving the deciding workout beyond expiry voids the original result", () => {
  const params = input();
  const original = settleLine(params);
  const ledger = applyEntries(params.ledger, original.entries);
  const edited = settleLine({ ...params, line: original.line, ledger, now: line.expiresAt + 1000,
    openCalls: [],
    event: { kind: "edit", id: "moved", workoutId: workout.id, occurredAt: now + 1000 },
    workouts: [{ ...workout, startTime: line.expiresAt }] });
  expect(edited.line).toMatchObject({ status: "void", voidReason: "no_show", workoutId: workout.id });
  expect(edited.entries.map(entry => [entry.reason, entry.amount])).toEqual([["top_up", 0], ["reversal", -200], ["refund", 100]]);
});
