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
const volumeLine: Line = { ...evenLine, market: "exercise_volume", templateId: "press", ruleVersion: "v6" };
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
  { line: volumeLine, stake: 100, side: "over", result: "win", amount: 200 },
  { line: volumeLine, stake: 50, side: "under", result: "win", amount: 100 },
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
  const entries = settlementEntries(history, placed, line, result, monday + day);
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
  const first = settlementEntries(opening, placed, weekLine, "win", monday + day);
  const history = applyEntries(opening, [...debit, ...first]);
  const retry = [
    ...openingEntries(solo, monday + day),
    ...debit,
    ...settlementEntries(history, placed, weekLine, "win", monday + 2 * day),
  ];
  expect(retry.map(entry => entry.idempotencyKey)).toEqual(history.map(entry => entry.idempotencyKey));
  expect(applyEntries(history, retry)).toEqual(history);
  expect(balance([...history, ...retry], solo)).toBe(1130);
});

test("a corrected result reverses the previous credit and can pay a new revision once", () => {
  const placed = call("corrected", 100);
  let history = openingEntries(solo, monday);
  history = applyEntries(history, stakeEntries(history, placed));
  const payout = settlementEntries(history, placed, weekLine, "win", monday + day);
  history = applyEntries(history, payout);
  const reversal = reversalEntries(history, payout[0]!, monday + day + 1000);
  const refund = settlementEntries(history, placed, weekLine, "void", monday + day + 1000, "edit-1");
  expect(reversal[0]).toMatchObject({ amount: -230, reason: "reversal", callId: placed.id });
  history = applyEntries(history, [...reversal, ...refund]);
  expect(applyEntries(history, [...reversalEntries(history, payout[0]!, monday + 2 * day), ...refund]))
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

test("a late top-up check counts reserved points before settling the outstanding call", () => {
  const sunday = monday - day;
  let history = openingEntries(solo, sunday);
  for (let i = 0; i < 9; i++) {
    const lost = { ...call("lost-" + i), placedAt: sunday };
    history = applyEntries(history, stakeEntries(history, lost));
  }
  const open = { ...call("all", 100), placedAt: sunday };
  history = applyEntries(history, stakeEntries(history, open));
  const marker = mondayTopUpEntries(history, solo, [open], monday + day, zone);
  expect(marker[0]?.amount).toBe(0);
  history = applyEntries(history, marker);
  // The deferred check runs before settling the open call as a loss.
  history = applyEntries(history, settlementEntries(history, open, evenLine, "loss", monday + day));
  expect(balance(history, solo)).toBe(0);
  expect(mondayTopUpEntries(history, solo, [], monday + 3 * day, zone)).toEqual([]);
  expect(mondayTopUpEntries(history, solo, [], monday + 7 * day, zone)[0]?.amount).toBe(100);
});

test("opening a balance midweek counts as that week's top-up check even after losses", () => {
  const wednesday = monday + 2 * day;
  let history = applyEntries(openingEntries(solo, wednesday), openingEntries(crew, monday - day));
  for (let i = 0; i < 10; i++) {
    const placed = { ...call("lost-" + i), placedAt: wednesday };
    history = applyEntries(history, stakeEntries(history, placed));
    history = applyEntries(history, settlementEntries(history, placed, evenLine, "loss", wednesday));
  }
  expect(balance(history, solo)).toBe(0);
  expect(mondayTopUpEntries(history, solo, [], wednesday, zone)).toEqual([]);
  expect(mondayTopUpEntries(history, solo, [], monday + 6 * day, zone)).toEqual([]);
  expect(mondayTopUpEntries(history, solo, [], monday + 7 * day, zone)[0]?.amount).toBe(100);
  expect(mondayTopUpEntries(history, crew, [], wednesday, zone)[0]?.amount).toBe(0);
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

test("opening midmonth skips the initial reset; a new crew calendar month resets once", () => {
  const newMonth = Date.parse("2027-01-01T05:00:00Z");
  const accounts = [solo, crew, otherCrew];
  let history = applyEntries([], accounts.flatMap(account => openingEntries(account, monday)));
  const placed = call("crew-win", 100, crew);
  history = applyEntries(history, stakeEntries(history, placed));
  history = applyEntries(history, settlementEntries(history, placed, weekLine, "win", monday + day));
  history = applyEntries(history, stakeEntries(history, call("crew-loss", 50, otherCrew)));
  expect(seasonResetEntries(history, crew, monday + day, zone)).toEqual([]);
  expect(seasonResetEntries(history, crew, newMonth - 1, zone)).toEqual([]);
  expect(seasonResetEntries(history, otherCrew, newMonth - 1, zone)).toEqual([]);
  expect(balance(history, crew)).toBe(1130);
  expect(balance(history, otherCrew)).toBe(950);
  const highReset = seasonResetEntries(history, crew, newMonth, zone);
  const lowReset = seasonResetEntries(history, otherCrew, newMonth, zone);
  expect(highReset[0]).toMatchObject({ amount: -130, reason: "season_reset" });
  expect(lowReset[0]).toMatchObject({ amount: 50, reason: "season_reset" });
  history = applyEntries(history, [...highReset, ...lowReset]);
  expect(accounts.map(account => balance(history, account))).toEqual([1000, 1000, 1000]);
  history = applyEntries(history, stakeEntries(history, { ...call("next", 100, crew), placedAt: newMonth }));
  expect(seasonResetEntries(history, crew, newMonth + day, zone)).toEqual([]);
  expect(seasonResetEntries(history, solo, newMonth, zone)).toEqual([]);
  expect(balance(history, crew)).toBe(900);
});

test("D17: old crew calls cannot pay, refund or reverse credits after a season reset", () => {
  const newMonth = Date.parse("2027-01-01T05:00:00Z");
  const oldOpen = call("old-open", 100, crew);
  const oldWin = call("old-win", 100, crew);
  const oldVoid = call("old-void", 50, crew);
  const soloCall = call("solo-open");
  const otherCall = call("other-open", 100, otherCrew);
  let history = [crew, solo, otherCrew].flatMap(account => openingEntries(account, monday));
  for (const placed of [oldOpen, oldWin, oldVoid, soloCall, otherCall]) {
    history = applyEntries(history, stakeEntries(history, placed));
  }
  const payout = settlementEntries(history, oldWin, evenLine, "win", newMonth - 1000);
  const refund = settlementEntries(history, oldVoid, evenLine, "void", newMonth - 1000);
  history = applyEntries(history, [...payout, ...refund]);
  // Simulate a reset that runs late, before the outstanding calls are processed.
  const resetAt = newMonth + day;
  history = applyEntries(history, seasonResetEntries(history, crew, resetAt, zone));
  expect(balance(history, crew)).toBe(1000);
  expect(settlementEntries(history, oldOpen, evenLine, "void", resetAt)).toEqual([]);
  expect(settlementEntries(history, oldOpen, evenLine, "win", resetAt)).toEqual([]);
  expect(reversalEntries(history, payout[0]!, resetAt)).toEqual([]);
  expect(reversalEntries(history, refund[0]!, resetAt)).toEqual([]);
  expect(settlementEntries(history, oldWin, evenLine, "void", resetAt, "edit-1")).toEqual([]);
  expect(settlementEntries(history, soloCall, evenLine, "void", resetAt)[0]?.amount).toBe(100);
  expect(settlementEntries(history, otherCall, evenLine, "void", resetAt)[0]?.amount).toBe(100);

  const current = { ...call("current", 100, crew), placedAt: resetAt };
  history = applyEntries(history, stakeEntries(history, current));
  const currentPayout = settlementEntries(history, current, evenLine, "win", resetAt + 1000);
  history = applyEntries(history, currentPayout);
  expect(balance(history, crew)).toBe(1100);
  history = applyEntries(history, reversalEntries(history, currentPayout[0]!, resetAt + 2000));
  history = applyEntries(history, settlementEntries(history, current, evenLine, "void", resetAt + 2000, "edit-1"));
  expect(balance(history, crew)).toBe(1000);
});

test("old crew stakes no longer count as reserved points for a new season's top-up", () => {
  const newMonth = Date.parse("2027-01-01T05:00:00Z");
  const oldOpen = call("old-open", 100, crew);
  let history = openingEntries(crew, monday);
  history = applyEntries(history, stakeEntries(history, oldOpen));
  history = applyEntries(history, seasonResetEntries(history, crew, newMonth, zone));
  for (let i = 0; i < 10; i++) {
    const placed = { ...call("new-" + i, 100, crew), placedAt: newMonth };
    history = applyEntries(history, stakeEntries(history, placed));
  }
  expect(balance(history, crew)).toBe(0);
  const nextMonday = newMonth + 3 * day;
  expect(mondayTopUpEntries(history, crew, [oldOpen], nextMonday, zone)[0]?.amount).toBe(100);
});

test("goal bonus is 10 in solo and each specified crew, once per lifter per week", () => {
  const bonus = goalBonusEntries(solo, solo.userId, monday, monday + day, zone);
  const crewBonus = goalBonusEntries(crew, solo.userId, monday, monday + day, zone);
  const friendBonus = goalBonusEntries(crew, "friend", monday, monday + day, zone);
  let history = applyEntries([], [...bonus, ...crewBonus, ...friendBonus]);
  history = applyEntries(history, goalBonusEntries(solo, solo.userId, monday, monday + 2 * day, zone));
  expect(balance(history, solo)).toBe(10);
  expect(balance(history, crew)).toBe(20);
  expect(history.every(entry => entry.reason === "goal_bonus")).toBe(true);
});

test("ring points credit the supplied balance once per lift per local week", () => {
  const award = ringEntries(solo, "press", monday, 8, monday + day, zone);
  const retry = ringEntries(solo, "press", monday, 8, monday + 2 * day, zone);
  const next = ringEntries(solo, "press", monday + 7 * day, 12, monday + 8 * day, zone);
  const shared = ringEntries(crew, "press", monday, 8, monday + day, zone);
  const history = applyEntries([], [...award, ...retry, ...next, ...shared]);
  expect(balance(history, solo)).toBe(20);
  expect(balance(history, crew)).toBe(8);
  expect(() => ringEntries(solo, "press", monday, 1.5, monday, zone)).toThrow(/points/i);
});

test("ring and goal bonuses are keyed by the local Monday date across time zone changes", () => {
  const westZone = "America/Los_Angeles";
  const westMonday = Date.parse("2026-12-21T08:00:00Z");
  const original = [
    ...goalBonusEntries(crew, solo.userId, monday, monday + day, zone),
    ...ringEntries(crew, "press", monday, 8, monday + day, zone),
  ];
  const retry = [
    ...goalBonusEntries(crew, solo.userId, westMonday, monday + 2 * day, westZone),
    ...ringEntries(crew, "press", westMonday, 8, monday + 2 * day, westZone),
  ];
  expect(retry.map(item => item.idempotencyKey)).toEqual(original.map(item => item.idempotencyKey));
  const history = applyEntries(original, retry);
  expect(balance(history, crew)).toBe(18);
  const next = [
    ...goalBonusEntries(crew, solo.userId, westMonday + 7 * day, monday + 8 * day, westZone),
    ...ringEntries(crew, "press", westMonday + 7 * day, 10, monday + 8 * day, westZone),
  ];
  expect(balance(applyEntries(history, next), crew)).toBe(38);
});

test("compaction replaces call and ring rows while retaining the period markers and other credits", () => {
  const newMonth = Date.parse("2027-01-01T05:00:00Z");
  const nextMonday = newMonth + 3 * day;
  const placed = call("private-call", 100, crew);
  let history = applyEntries([], [...openingEntries(solo, monday), ...openingEntries(crew, monday)]);
  history = applyEntries(history, stakeEntries(history, placed));
  history = applyEntries(history, settlementEntries(history, placed, evenLine, "win", monday + day));
  history = applyEntries(history, seasonResetEntries(history, crew, newMonth, zone));
  history = applyEntries(history, mondayTopUpEntries(history, crew, [], nextMonday, zone));
  history = applyEntries(history, [
    ...goalBonusEntries(crew, solo.userId, nextMonday, nextMonday + day, zone),
    ...ringEntries(crew, "press", nextMonday, 8, nextMonday + day, zone),
    ...ringEntries(solo, "press", nextMonday, 8, nextMonday + day, zone),
  ]);
  const now = nextMonday + 2 * day;
  const plan = carryForwardEntry(history, crew, "compaction", now)!;
  const { replacement, removeKeys } = plan;
  expect(replacement).toEqual({
    idempotencyKey: expect.any(String), ...crew, amount: 108, reason: "carried_forward",
    callId: null, createdAt: now,
  });
  expect(replacement.idempotencyKey).not.toContain(placed.id);
  expect(carryForwardEntry(history, crew, "compaction", now + day)?.replacement.idempotencyKey)
    .toBe(replacement.idempotencyKey);
  expect(removeKeys).toEqual(history.filter(item =>
    item.crewId === crew.crewId && (item.callId === placed.id || item.reason === "ring"),
  ).map(item => item.idempotencyKey));
  const retained = history.filter(item => !removeKeys.includes(item.idempotencyKey));
  const compacted = applyEntries(retained, [replacement]);
  expect(balance(compacted, solo)).toBe(balance(history, solo));
  expect(balance(compacted, crew)).toBe(balance(history, crew));
  expect(compacted).toEqual([...retained, replacement]);
  expect(retained.filter(item => item.crewId === crew.crewId).map(item => item.reason)).toEqual([
    "opening_balance", "season_reset", "top_up", "goal_bonus",
  ]);
  expect(applyEntries(compacted, openingEntries(crew, now))).toEqual(compacted);
  expect(mondayTopUpEntries(compacted, crew, [], now, zone)).toEqual([]);
  expect(seasonResetEntries(compacted, crew, now, zone)).toEqual([]);
  expect(settlementEntries(compacted, placed, evenLine, "void", now)).toEqual([]);
  expect(carryForwardEntry(compacted, crew, "compaction", now + day)).toBeNull();
  expect(carryForwardEntry(compacted, crew, "another", now + day)).toBeNull();

  const callEntries = history.filter(entry => entry.callId === placed.id);
  const partial = carryForwardEntry(callEntries, crew, "call-removal", now)!;
  expect(balance(applyEntries(
    history.filter(item => !partial.removeKeys.includes(item.idempotencyKey)), [partial.replacement],
  ), crew)).toBe(balance(history, crew));
});

test("disconnect compacts only the departing lifter's bonuses in the selected balance", () => {
  const departing = 'a,"b';
  const awards = goalBonusEntries(crew, departing, monday, monday, zone);
  const unrelated = [
    ...goalBonusEntries(crew, departing + "c", monday, monday, zone),
    ...goalBonusEntries(otherCrew, departing, monday, monday, zone),
  ];
  const plan = carryForwardEntry([...awards, ...unrelated], crew, "opaque", monday, departing)!;
  expect(plan.removeKeys).toEqual(awards.map(e => e.idempotencyKey));
  expect(plan.replacement).toMatchObject({ ...crew, reason: "carried_forward", amount: awards[0]!.amount });
  expect(plan.replacement.idempotencyKey).toBe(JSON.stringify([crew.userId, crew.crewId, "carried_forward", "opaque"]));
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
      const entries = settlementEntries(history, placed, weekLine, result, monday + i);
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
