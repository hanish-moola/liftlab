import { expect, test } from "vitest";
import { DAY_MS } from "./config";
import { openLiftLine } from "./lines/lift";
import { openSessionLine } from "./lines/session";
import { openStepUpLine } from "./lines/step-up";
import { openWeekLine } from "./lines/week";
import { ringPayouts } from "./rust/bank";
import { projectRing } from "./rust/projection";
import { selectRingLift } from "./rust/value";
import { canOpenLine, validateCall } from "./settle/calls";
import {
  applyEntries, balance, mondayTopUpEntries, openingEntries, ringEntries,
  seasonResetEntries, stakeEntries, type BalanceAccount,
} from "./settle/ledger";
import { settleGoalBonus, settleLine } from "./settle/settle";
import { weekBounds } from "./time";
import type { Call, Exercise, Instant, LedgerEntry, Line, NoLine, Pause, RingLift, Workout, WorkoutSet } from "./types";

// A wholly synthetic February 2027 season. Local dates and weeks use UTC.
const monday = Date.UTC(2027, 1, 1);
const day = (offset: number) => monday + offset * DAY_MS;
const solo = { userId: "lifter", crewId: null };
const friend = { userId: "friend", crewId: "crew" };
const timeZone = "UTC";
const bench: Exercise = { templateId: "bench", title: "Bench", type: "weight_reps", primaryMuscle: "chest" };
const row: Exercise = { templateId: "row", title: "Row", type: "weight_reps", primaryMuscle: "back" };

function sets(exercise: Exercise, reps = 8, weightKg = 100): WorkoutSet[] {
  return [1, 2].map(index => ({ id: `${exercise.templateId}-${index}`, exercise, type: "normal", weightKg, reps }));
}

function workout(offset: number, ...sets: WorkoutSet[]): Workout {
  const startTime = day(offset);
  return { id: `workout-${offset}`, lifterId: solo.userId, startTime,
    createdAt: startTime + 1000, updatedAt: startTime + 1000, sets };
}

function opening(id: string, openedAt: Instant) {
  return { id, lifterId: solo.userId, timeZone, openedAt, unit: "kg" as const };
}

function requireLine<T extends Line>(result: T | NoLine): T {
  expect(result.kind).toBe("line");
  if (result.kind !== "line") throw new Error(`Expected a line: ${result.reason}`);
  return result;
}

function liftLine(history: readonly Workout[], exercise: Exercise, openedAt: Instant, id: string) {
  return requireLine(openLiftLine({ ...opening(id, openedAt), history, exercise, calledKg: 100 }));
}

function makeCall(line: Line, account: BalanceAccount, side: Call["side"], placedAt: Instant): Call {
  return { id: `${line.id}-${account.userId}`, lineId: line.id, callerId: account.userId,
    crewId: account.crewId, side, placedAt, stake: 100 };
}

function selected(exercise: Exercise): RingLift {
  return { lifterId: solo.userId, templateId: exercise.templateId, addedAt: monday, removedAt: null };
}

test("RT29: a full season reconciles each balance after opens, calls, workouts, settlements, pause, deletion and top-up", () => {
  let ledger: LedgerEntry[] = [];
  const history = [-14, -10, -7, -3].map(offset => workout(offset, ...sets(bench), ...sets(row)));
  const pauses: Pause[] = [];
  let expectedSolo = 0;
  let expectedFriend = 0;

  // Track expected balances independently of the returned ledger deltas.
  function checkBalances() {
    expect(new Set(ledger.map(entry => entry.idempotencyKey)).size).toBe(ledger.length);
    for (const [account, expected] of [[solo, expectedSolo], [friend, expectedFriend]] as const) {
      const sum = ledger.filter(entry => entry.userId === account.userId && entry.crewId === account.crewId)
        .reduce((total, entry) => total + entry.amount, 0);
      expect(sum).toBe(expected);
      expect(balance(ledger, account)).toBe(expected);
    }
  }
  function append(entries: readonly LedgerEntry[], soloDelta: number, friendDelta: number) {
    ledger = applyEntries(ledger, entries);
    expectedSolo += soloDelta;
    expectedFriend += friendDelta;
    checkBalances();
  }

  append(openingEntries(solo, monday), 1000, 0);
  append(openingEntries(friend, monday), 0, 1000);

  function openAndCall(exercise: Exercise, at: Instant, id: string, existing: readonly Line[] = []) {
    const line = liftLine(history, exercise, at, id);
    expect(canOpenLine(line, existing)).toBe(true);
    checkBalances();
    const calls = [makeCall(line, solo, "over", at + 1), makeCall(line, friend, "under", at + 1)];
    for (const [index, call] of calls.entries()) {
      validateCall(line, call, calls.slice(0, index));
      append(stakeEntries(ledger, call), call.callerId === solo.userId ? -100 : 0,
        call.callerId === friend.userId ? -100 : 0);
    }
    return { line, calls };
  }

  // Five workouts with two independently called lifts. The friend loses ten
  // calls of 100 points, so the third Monday must actually credit a top-up.
  for (const [offset, reps] of [[1, 9], [3, 10], [5, 11], [8, 12], [10, 15]] as const) {
    const at = day(offset) - 2000;
    const first = openAndCall(bench, at, `bench-${offset}`);
    const second = openAndCall(row, at, `row-${offset}`, [first.line]);
    let openCalls = [...first.calls, ...second.calls];
    const trained = workout(offset, ...sets(bench, reps), ...sets(row, reps));
    history.push(trained);
    checkBalances();
    for (const item of [first, second]) {
      const result = settleLine({ ...item, ledger, openCalls, workouts: history, pauses, now: trained.createdAt });
      expect(result.line).toMatchObject({ status: "settled", workoutId: trained.id, winner: "over" });
      expect(result.calls.map(call => call.result)).toEqual(["win", "loss"]);
      append(result.entries, 200, 0);
      openCalls = openCalls.filter(call => call.lineId !== item.line.id);
      const repeated = settleLine({ ...item, line: result.line, ledger, openCalls,
        workouts: history, pauses, now: trained.createdAt });
      expect(repeated.entries).toEqual([]);
      append(repeated.entries, 0, 0);
    }
  }
  expect(expectedFriend).toBe(0);
  const topUp = mondayTopUpEntries(ledger, friend, [], day(14), timeZone);
  expect(topUp).toMatchObject([{ reason: "top_up", amount: 100 }]);
  append(topUp, 0, 100);
  append(mondayTopUpEntries(ledger, friend, [], day(14), timeZone), 0, 0);

  const pending = openAndCall(bench, day(14) + 1000, "pause");
  pauses.push({ lifterId: solo.userId, start: day(15), end: day(21) });
  checkBalances();
  const paused = settleLine({ ...pending, ledger, openCalls: pending.calls, workouts: history, pauses, now: day(15) });
  expect(paused.line).toMatchObject({ status: "void", voidReason: "paused" });
  expect(paused.calls.map(call => call.result)).toEqual(["void", "void"]);
  append(paused.entries, 100, 100);

  const resumed = openAndCall(bench, day(21), "resumed");
  const trained = workout(22, ...sets(bench, 18));
  history.push(trained);
  checkBalances();
  const settled = settleLine({ ...resumed, ledger, openCalls: resumed.calls, workouts: history, pauses, now: trained.createdAt });
  expect(settled.line).toMatchObject({ status: "settled", winner: "over", workoutId: trained.id });
  append(settled.entries, 200, 0);

  history.pop();
  checkBalances();
  const deletedAt = trained.createdAt + 1000;
  const deletion = { ...resumed, line: settled.line, openCalls: [], workouts: history, pauses, now: deletedAt,
    event: { kind: "delete" as const, id: "deleted", workoutId: trained.id, occurredAt: deletedAt } };
  const deleted = settleLine({ ...deletion, ledger });
  expect(deleted.line).toMatchObject({ status: "void", voidReason: "workout_deleted" });
  append(deleted.entries, -100, 100);
  const repeatedDeletion = settleLine({ ...deletion, line: deleted.line, ledger });
  expect(repeatedDeletion.entries).toEqual([]);
  append(repeatedDeletion.entries, 0, 0);

  const nextSeason = day(28);
  append(seasonResetEntries(ledger, solo, nextSeason, timeZone), 0, 0);
  const reset = seasonResetEntries(ledger, friend, nextSeason, timeZone);
  expect(reset).toMatchObject([{ reason: "season_reset", amount: 900 }]);
  append(reset, 0, 900);
  append(seasonResetEntries(ledger, friend, nextSeason, timeZone), 0, 0);
  expect(balance(ledger, solo)).toBe(2000);
  expect(balance(ledger, friend)).toBe(1000);
});

test("RT23: swapping to a rusted lift changes the ring while preserving line terms and recorded awards", () => {
  const history = [workout(-47, ...sets(row)), ...[-14, -7, -3].map(offset => workout(offset, ...sets(bench)))];
  const initial = [selected(bench)];
  const firstLine = liftLine(history, bench, monday, "first");
  const call = makeCall(firstLine, solo, "over", monday + 1);
  validateCall(firstLine, call, []);
  let ledger = openingEntries(solo, monday);
  ledger = applyEntries(ledger, stakeEntries(ledger, call));
  const trained = workout(1, ...sets(bench, 9));
  history.push(trained);
  const input = { line: firstLine, calls: [call], openCalls: [call], workouts: history, pauses: [], now: trained.createdAt };
  const settled = settleLine({ ...input, ledger });
  expect(settled.line).toMatchObject({ status: "settled", winner: "over", resultValue: 9 });
  ledger = applyEntries(ledger, settled.entries);
  const context = { lifterId: solo.userId, timeZone, history, pauses: [] };
  const swapAt = day(2);
  const awards = ringPayouts(context, initial, swapAt);
  expect(awards).toMatchObject([{ workoutId: trained.id, points: 10 }]);
  const awardEntries = awards.flatMap(award => ringEntries(solo, award.templateId,
    weekBounds(award.startTime, timeZone).start, award.points, trained.createdAt, timeZone));
  ledger = applyEntries(ledger, awardEntries);
  const previousLedger = structuredClone(ledger);
  const previousResult = structuredClone(settled.line);
  expect(balance(ledger, solo)).toBe(1110);

  const beforeSwap = liftLine(history, bench, swapAt, "next");
  expect(projectRing(context, initial, swapAt).lifts).toMatchObject([{ templateId: bench.templateId, value: 10 }]);
  const swap = selectRingLift(context, initial, row, swapAt, bench.templateId);
  expect(swap.ok).toBe(true);
  if (!swap.ok) throw new Error(swap.reason);
  expect(projectRing(context, swap.lifts, swapAt).lifts).toMatchObject([{ templateId: row.templateId, value: 5 }]);
  expect(liftLine(history, bench, swapAt, "next")).toEqual(beforeSwap);
  expect(ringPayouts(context, swap.lifts, swapAt)).toEqual(awards);
  const retriedAwards = ringPayouts(context, swap.lifts, swapAt).flatMap(award => ringEntries(solo, award.templateId,
    weekBounds(award.startTime, timeZone).start, award.points, swapAt, timeZone));
  ledger = applyEntries(ledger, retriedAwards);
  const retry = settleLine({ ...input, line: settled.line, ledger, openCalls: [], now: swapAt });
  expect(retry.line).toEqual(previousResult);
  expect(retry.entries).toEqual([]);
  expect(ledger).toEqual(previousLedger);
  expect(balance(ledger, solo)).toBe(1110);
});

test("RT16: a workout beyond the goal leaves Week and bonus unchanged and earns Lift, Session, Step-up and ring points", () => {
  const history = Array.from({ length: 6 }, (_, index) => index + 1).flatMap(weeks =>
    [-7 * weeks, -7 * weeks + 3].map(offset => workout(offset, ...sets(bench), ...sets(row))));
  const goal = { lifterId: solo.userId, weekStart: monday, targetWorkouts: 2 };
  const week = requireLine(openWeekLine(history, { ...opening("week", monday), goal: goal.targetWorkouts }));
  expect(week.line).toBe(1.5);
  const weekCall = makeCall(week, solo, "over", monday + 1);
  validateCall(week, weekCall, []);
  let ledger = applyEntries(openingEntries(solo, monday), openingEntries(friend, monday));
  ledger = applyEntries(ledger, stakeEntries(ledger, weekCall));
  const first = workout(1, ...sets(row));
  const second = workout(2, ...sets(row));
  const bonusInput = { goal, timeZone, pauses: [], recipients: [friend], openCalls: [weekCall] };
  history.push(first);
  expect(settleGoalBonus({ ...bonusInput, ledger, workouts: history, now: first.createdAt })).toEqual([]);
  history.push(second);
  const bonus = settleGoalBonus({ ...bonusInput, ledger, workouts: history, now: second.createdAt });
  expect(bonus.map(entry => [entry.userId, entry.amount])).toEqual([[solo.userId, 10], [friend.userId, 10]]);
  ledger = applyEntries(ledger, bonus);
  const context = { lifterId: solo.userId, timeZone, history, pauses: [] };
  const ring = [selected(bench)];
  const openedAt = day(4);
  expect(ringPayouts(context, ring, openedAt)).toEqual([]);

  const lift = liftLine(history, bench, openedAt, "lift");
  const session = requireLine(openSessionLine(history, opening("session", openedAt)));
  const stepUp = requireLine(openStepUpLine({ ...opening("step-up", openedAt), now: openedAt, history, exercise: bench }));
  const liveCalls = [lift, session, stepUp].map(line => makeCall(line, solo, "over", openedAt + 1));
  for (const [index, line] of [lift, session, stepUp].entries()) {
    const call = liveCalls[index]!;
    validateCall(line, call, []);
    ledger = applyEntries(ledger, stakeEntries(ledger, call));
  }

  const atGoal = [...history];
  const extra = workout(5, ...sets(bench, 9, 105), ...sets(row, 9));
  history.push(extra);
  expect(settleGoalBonus({ ...bonusInput, ledger, workouts: history, now: extra.createdAt })).toEqual([]);
  for (const [index, line] of [lift, session, stepUp].entries()) {
    const call = liveCalls[index]!;
    const result = settleLine({ line, calls: [call], openCalls: [weekCall, ...liveCalls.slice(index)], ledger,
      workouts: history, pauses: [], now: extra.createdAt });
    expect(result.line).toMatchObject({ status: "settled", winner: "over", workoutId: extra.id });
    expect(result.entries).toMatchObject([{ reason: "payout", amount: Math.round(100 * line.odds.over) }]);
    ledger = applyEntries(ledger, result.entries);
  }
  const awards = ringPayouts(context, ring, extra.createdAt);
  expect(awards).toMatchObject([{ workoutId: extra.id, templateId: bench.templateId, points: 10 }]);
  ledger = applyEntries(ledger, awards.flatMap(award => ringEntries(solo, award.templateId,
    weekBounds(award.startTime, timeZone).start, award.points, extra.createdAt, timeZone)));

  const weekInput = { line: week, calls: [weekCall], openCalls: [weekCall], ledger, pauses: [], now: week.expiresAt };
  const capped = settleLine({ ...weekInput, workouts: history });
  expect(capped).toEqual(settleLine({ ...weekInput, workouts: atGoal }));
  expect(capped.line).toMatchObject({ status: "settled", winner: "over", resultValue: 2,
    evidence: [first, second].map(item => ({ workoutId: item.id, setIds: [] })) });
  expect(capped.entries.filter(entry => entry.reason === "payout")).toMatchObject([{ amount: 200 }]);
  ledger = applyEntries(ledger, capped.entries);
  expect(balance(ledger, solo)).toBe(1220 + Math.round(100 * stepUp.odds.over));
  expect(balance(ledger, friend)).toBe(1010);
  expect(ledger.filter(entry => entry.reason === "goal_bonus")).toHaveLength(2);
});
