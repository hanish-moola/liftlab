import { expect, test } from "vitest";
import type { Call, LedgerEntry, Line, Stake } from "../types";
import {
  applyEntries, balance, carryForwardEntry, goalBonusEntries, mondayTopUpEntries,
  openingEntries, reversalEntries, ringEntries, seasonResetEntries, settlementEntries,
  stakeEntries, type BalanceAccount,
} from "./ledger";

const monday = Date.parse("2026-12-21T05:00:00Z");
const day = 86_400_000;
const zone = "America/New_York";
const solo = { userId: "player", crewId: null };
const crew = { userId: "player", crewId: "crew" };
const otherCrew = { userId: "player", crewId: "other" };
const otherUser = { userId: "friend", crewId: "crew" };

function call(id: string, stake: Stake = 100, account: BalanceAccount = solo): Call {
  return {
    id, stake, callerId: account.userId, crewId: account.crewId,
    lineId: "line", side: "over", placedAt: monday,
  };
}

const common = {
  kind: "line", id: "line", lifterId: "player", unit: "lb", timeZone: zone,
  ruleVersion: "v5", openedAt: monday, status: "open", locksAt: null,
  expiresAt: monday + 7 * day, settledAt: null, workoutId: null,
  resultValue: null, voidReason: null,
} as const;
const evenLine: Line = {
  ...common, market: "session", line: 100.5, winningNumber: 101, p: null,
  odds: { over: 2, under: 2 },
};
const weekLine: Line = {
  ...common, market: "week", line: 2.5, winningNumber: 3, goal: 3, p: 0.43,
  odds: { over: 2.3, under: 1.8 },
};
const stepLine: Line = {
  ...common, market: "step_up", templateId: "press", recentBestKg: 40,
  maxAllowedKg: 44, p: 0.1, odds: { over: 3, under: 1.2 },
};

test("opening entries start each balance at 1,000 and leave the history untouched", () => {
  const empty = Object.freeze([] as LedgerEntry[]);
  const opening = openingEntries(solo, monday);
  const history = Object.freeze(applyEntries(empty, opening));
  const original = Object.freeze(history[0]!);
  const debit = stakeEntries(history, call("a", 100));
  const updated = applyEntries(history, debit);
  expect(opening).toEqual([{
    idempotencyKey: expect.any(String), ...solo, amount: 1000,
    createdAt: monday, callId: null, reason: "opening_balance",
  }]);
  expect(balance(empty, solo)).toBe(0);
  expect(balance(history, solo)).toBe(1000);
  expect(history).toEqual([original]);
  expect(updated).not.toBe(history);
  expect(balance(updated, solo)).toBe(900);
});

test.each([10, 50, 100] as const)("stake %i is debited once", (stake) => {
  const original = openingEntries(solo, monday);
  const placed = call("placed", stake);
  const debit = stakeEntries(original, placed);
  expect(debit).toEqual([{
    idempotencyKey: expect.any(String), ...solo, amount: -stake,
    reason: "stake", callId: placed.id, createdAt: placed.placedAt,
  }]);
  const updated = applyEntries(original, debit);
  expect(balance(updated, solo)).toBe(1000 - stake);
  expect(stakeEntries(updated, placed)).toEqual([]);
  expect(applyEntries(updated, debit)).toEqual(updated);
});

test.each([0, -10, 1, 9, 11, 20, 49, 51, 99, 101, 1000, 10.5, NaN, Infinity])(
  "refuses the unsupported stake %s", (amount) => {
    expect(() => stakeEntries(openingEntries(solo, monday), call("invalid", amount as Stake)))
      .toThrow(/stake/i);
  },
);

test("refuses a stake above available points even with open calls, but permits exact balance", () => {
  let history = openingEntries(solo, monday);
  for (let i = 0; i < 9; i++) history = applyEntries(history, stakeEntries(history, call("open-" + i)));
  history = applyEntries(history, stakeEntries(history, call("fifty", 50)));
  expect(balance(history, solo)).toBe(50);
  expect(() => stakeEntries(history, call("too-big"))).toThrow(/balance/i);
  const exact = call("exact", 50);
  history = applyEntries(history, stakeEntries(history, exact));
  expect(balance(history, solo)).toBe(0);
  expect(stakeEntries(history, exact)).toEqual([]);
  expect(() => stakeEntries(history, call("too-late", 10))).toThrow(/balance/i);
});

test.each([
  { line: evenLine, stake: 100, side: "over", result: "win", amount: 200 },
  { line: evenLine, stake: 50, side: "under", result: "win", amount: 100 },
  { line: weekLine, stake: 100, side: "over", result: "win", amount: 230 },
  { line: weekLine, stake: 10, side: "under", result: "win", amount: 18 },
  { line: stepLine, stake: 50, side: "over", result: "win", amount: 150 },
  { line: stepLine, stake: 10, side: "under", result: "win", amount: 12 },
  { line: weekLine, stake: 50, side: "over", result: "void", amount: 50 },
  { line: weekLine, stake: 100, side: "over", result: "loss", amount: 0 },
] as const)("settles $line.market $result at $amount points", ({ line, stake, side, result, amount }) => {
  const placed = { ...call("payout", stake), side };
  const opening = openingEntries(solo, monday);
  const history = applyEntries(opening, stakeEntries(opening, placed));
  const entries = settlementEntries(placed, line, result, monday + day);
  if (result === "loss") {
    expect(entries).toEqual([]);
  } else {
    expect(entries).toEqual([{
      idempotencyKey: expect.any(String), ...solo, amount,
      reason: result === "void" ? "refund" : "payout", callId: placed.id,
      createdAt: monday + day,
    }]);
    expect(Number.isInteger(entries[0]!.amount)).toBe(true);
  }
  expect(balance(applyEntries(history, entries), solo)).toBe(1000 - stake + amount);
});

test("RT7: reprocessing the same events keeps original entries and pays once", () => {
  const placed = call("retry", 100);
  const opening = openingEntries(solo, monday);
  const debit = stakeEntries(opening, placed);
  const first = settlementEntries(placed, weekLine, "win", monday + day);
  const history = applyEntries(opening, [...debit, ...first]);
  const retry = [
    ...openingEntries(solo, monday + day),
    ...debit,
    ...settlementEntries(placed, weekLine, "win", monday + 2 * day),
  ];
  expect(retry.map(entry => entry.idempotencyKey)).toEqual(history.map(entry => entry.idempotencyKey));
  expect(applyEntries(history, retry)).toEqual(history);
  expect(balance([...history, ...retry], solo)).toBe(1130);
});

test("a corrected result reverses the previous credit and can pay a new revision once", () => {
  const placed = call("corrected", 100);
  let history = openingEntries(solo, monday);
  history = applyEntries(history, stakeEntries(history, placed));
  const payout = settlementEntries(placed, weekLine, "win", monday + day);
  history = applyEntries(history, payout);
  const reversal = reversalEntries(payout[0]!, monday + day + 1000);
  const refund = settlementEntries(placed, weekLine, "void", monday + day + 1000, "edit-1");
  expect(reversal[0]).toMatchObject({ amount: -230, reason: "reversal", callId: placed.id });
  history = applyEntries(history, [...reversal, ...refund]);
  expect(applyEntries(history, [...reversalEntries(payout[0]!, monday + 2 * day), ...refund]))
    .toEqual(history);
  expect(balance(history, solo)).toBe(1000);
  expect(history).toHaveLength(5);
});

test("Monday top-up counts open stakes, only in the relevant balance", () => {
  let history = openingEntries(solo, monday - day);
  const open = call("open", 50);
  for (let i = 0; i < 9; i++) history = applyEntries(history, stakeEntries(history, call("lost-" + i)));
  history = applyEntries(history, stakeEntries(history, call("lost-50", 50)));
  history = applyEntries(history, stakeEntries(history, open));
  expect(balance(history, solo)).toBe(0);
  const topUp = mondayTopUpEntries(history, solo, [open, open, call("other", 100, crew)], monday, zone);
  expect(topUp).toEqual([{
    idempotencyKey: expect.any(String), ...solo, reason: "top_up", callId: null,
    createdAt: monday, amount: 50,
  }]);
  history = applyEntries(history, topUp);
  expect(balance(history, solo)).toBe(50);
  expect(mondayTopUpEntries(history, solo, [], monday + day, zone)).toEqual([]);
  expect(applyEntries(history, topUp)).toEqual(history);
  const nextMonday = monday + 7 * day;
  expect(mondayTopUpEntries(history, solo, [], nextMonday, zone)[0]?.amount).toBe(50);
});

test("a fully reserved 100 points needs no extra points; a late read checks the week once", () => {
  let history = openingEntries(solo, monday - day);
  for (let i = 0; i < 9; i++) history = applyEntries(history, stakeEntries(history, call("lost-" + i)));
  const open = call("all", 100);
  history = applyEntries(history, stakeEntries(history, open));
  const marker = mondayTopUpEntries(history, solo, [open], monday + day, zone);
  expect(marker[0]?.amount).toBe(0);
  history = applyEntries(history, marker);
  expect(mondayTopUpEntries(history, solo, [], monday + 3 * day, zone)).toEqual([]);
  expect(mondayTopUpEntries(history, solo, [], monday + 7 * day, zone)[0]?.amount).toBe(100);
});

test("a top-up check above 100 cannot be claimed later in the same local week", () => {
  const sunday = monday - 30 * 60 * 1000;
  let history = openingEntries(solo, sunday);
  history = applyEntries(history, mondayTopUpEntries(history, solo, [], monday, zone));
  for (let i = 0; i < 10; i++) history = applyEntries(history, stakeEntries(history, call("lost-" + i)));
  expect(mondayTopUpEntries(history, solo, [], monday + 6 * day, zone)).toEqual([]);
  expect(mondayTopUpEntries(history, solo, [], monday + 7 * day, zone)[0]?.amount).toBe(100);
});

test("solo, distinct crews and distinct users have separate balances and keys", () => {
  const accounts = [solo, crew, otherCrew, otherUser];
  let history = applyEntries([], accounts.flatMap(account => openingEntries(account, monday)));
  history = applyEntries(history, stakeEntries(history, call("crew-call", 100, crew)));
  expect(accounts.map(account => balance(history, account))).toEqual([1000, 900, 1000, 1000]);
  expect(new Set(history.map(entry => entry.idempotencyKey)).size).toBe(history.length);
});

test("a new crew calendar month sets the balance to 1,000 once, raising or lowering it", () => {
  const newMonth = Date.parse("2027-01-01T05:00:00Z");
  const accounts = [solo, crew, otherCrew];
  let history = applyEntries([], accounts.flatMap(account => openingEntries(account, monday)));
  const placed = call("crew-win", 100, crew);
  history = applyEntries(history, stakeEntries(history, placed));
  history = applyEntries(history, settlementEntries(placed, weekLine, "win", monday + day));
  history = applyEntries(history, stakeEntries(history, call("crew-loss", 50, otherCrew)));
  const december = seasonResetEntries(history, crew, newMonth - 1, zone);
  expect(december[0]?.amount).toBe(-130);
  // Record the December check at opening instead, then observe the change of month.
  const initialReset = seasonResetEntries(openingEntries(crew, monday), crew, monday, zone);
  history = applyEntries(history, initialReset);
  expect(seasonResetEntries(history, crew, newMonth - 1, zone)).toEqual([]);
  const highReset = seasonResetEntries(history, crew, newMonth, zone);
  const lowReset = seasonResetEntries(history, otherCrew, newMonth, zone);
  expect(highReset[0]).toMatchObject({ amount: -130, reason: "season_reset" });
  expect(lowReset[0]).toMatchObject({ amount: 50, reason: "season_reset" });
  history = applyEntries(history, [...highReset, ...lowReset]);
  expect(accounts.map(account => balance(history, account))).toEqual([1000, 1000, 1000]);
  history = applyEntries(history, stakeEntries(history, call("next", 100, crew)));
  expect(seasonResetEntries(history, crew, newMonth + day, zone)).toEqual([]);
  expect(seasonResetEntries(history, solo, newMonth, zone)).toEqual([]);
  expect(balance(history, crew)).toBe(900);
});

test("goal bonus is 10 in solo and each specified crew, once per lifter per week", () => {
  const bonus = goalBonusEntries(solo, solo.userId, monday, monday + day);
  const crewBonus = goalBonusEntries(crew, solo.userId, monday, monday + day);
  const friendBonus = goalBonusEntries(crew, "friend", monday, monday + day);
  let history = applyEntries([], [...bonus, ...crewBonus, ...friendBonus]);
  history = applyEntries(history, goalBonusEntries(solo, solo.userId, monday, monday + 2 * day));
  expect(balance(history, solo)).toBe(10);
  expect(balance(history, crew)).toBe(20);
  expect(history.every(entry => entry.reason === "goal_bonus")).toBe(true);
});

test("ring points credit the supplied balance once per lift per local week", () => {
  const award = ringEntries(solo, "press", monday, 8, monday + day);
  const retry = ringEntries(solo, "press", monday, 8, monday + 2 * day);
  const next = ringEntries(solo, "press", monday + 7 * day, 12, monday + 8 * day);
  const shared = ringEntries(crew, "press", monday, 8, monday + day);
  const history = applyEntries([], [...award, ...retry, ...next, ...shared]);
  expect(balance(history, solo)).toBe(20);
  expect(balance(history, crew)).toBe(8);
  expect(() => ringEntries(solo, "press", monday, 1.5, monday)).toThrow(/points/i);
});

test("compaction replaces selected history with one carried-forward entry of the same total", () => {
  const placed = call("private-call", 100);
  let history = applyEntries([], [...openingEntries(solo, monday), ...openingEntries(crew, monday)]);
  history = applyEntries(history, stakeEntries(history, placed));
  history = applyEntries(history, settlementEntries(placed, evenLine, "win", monday + day));
  const replacement = carryForwardEntry(history, solo, "compaction", monday + 2 * day);
  expect(replacement).toEqual({
    idempotencyKey: expect.any(String), ...solo, amount: 1100, reason: "carried_forward",
    callId: null, createdAt: monday + 2 * day,
  });
  expect(replacement.idempotencyKey).not.toContain(placed.id);
  expect(carryForwardEntry(history, solo, "compaction", monday + 3 * day).idempotencyKey)
    .toBe(replacement.idempotencyKey);
  const compacted = applyEntries(history.filter(entry => entry.crewId !== null), [replacement]);
  expect(balance(compacted, solo)).toBe(balance(history, solo));
  expect(balance(compacted, crew)).toBe(balance(history, crew));
  const callEntries = history.filter(entry => entry.callId === placed.id);
  const partial = carryForwardEntry(callEntries, solo, "call-removal", monday + 2 * day);
  expect(balance(applyEntries(history.filter(entry => entry.callId !== placed.id), [partial]), solo))
    .toBe(1100);
});

test("RT29: randomized calls, payouts, refunds and retries always reconcile the balance", () => {
  let seed = 20261222;
  function random(limit: number): number {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor(seed / 2 ** 32 * limit);
  }

  const accounts = [solo, crew, otherCrew, otherUser];
  const expected = accounts.map(() => 1000);
  let history = applyEntries([], accounts.flatMap(account => openingEntries(account, monday)));
  const stakes = [10, 50, 100] as const;
  const outcomes = ["win", "loss", "void"] as const;
  for (let i = 0; i < 500; i++) {
    const index = random(accounts.length);
    const account = accounts[index]!;
    const stake = stakes[random(stakes.length)]!;
    const placed = call("random-" + i, stake, account);
    if (stake > expected[index]!) {
      expect(() => stakeEntries(history, placed)).toThrow(/balance/i);
    } else {
      const debit = stakeEntries(history, placed);
      history = applyEntries(history, [...debit, ...debit]);
      expected[index] = expected[index]! - stake;
      expect(balance(history, account)).toBe(expected[index]);
      const result = outcomes[random(outcomes.length)]!;
      const entries = settlementEntries(placed, weekLine, result, monday + i);
      history = applyEntries(history, [...entries, ...entries]);
      expected[index] = expected[index]! + (result === "win" ? stake * 23 / 10 : result === "void" ? stake : 0);
    }
    for (const [j, scope] of accounts.entries()) {
      const actual = history.filter(entry => entry.userId === scope.userId && entry.crewId === scope.crewId)
        .reduce((total, entry) => total + entry.amount, 0);
      expect(balance(history, scope)).toBe(actual);
      expect(actual).toBe(expected[j]);
    }
    expect(new Set(history.map(entry => entry.idempotencyKey)).size).toBe(history.length);
    expect(history.every(entry => Number.isInteger(entry.amount))).toBe(true);
  }
});
