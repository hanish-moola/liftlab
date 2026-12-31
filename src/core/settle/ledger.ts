import { ODDS, POINTS, WEEK } from "../config";
import { weekBounds } from "../time";
import type { Call, Instant, LedgerEntry, LedgerReason, Line } from "../types";

export type BalanceAccount = Pick<LedgerEntry, "userId" | "crewId">;

function callAccount(call: Call): BalanceAccount {
  return { userId: call.callerId, crewId: call.crewId };
}

function sameAccount(a: BalanceAccount, b: BalanceAccount): boolean {
  return a.userId === b.userId && a.crewId === b.crewId;
}

function entryKey(account: BalanceAccount, event: string, ...identity: string[]): string {
  // Structured keys keep arbitrary IDs (including separators) unambiguous.
  return JSON.stringify([account.userId, account.crewId, event, ...identity]);
}

function wholePoints(amount: number): number {
  if (!Number.isSafeInteger(amount)) throw new RangeError("Expected whole points");
  return amount;
}

function entry(
  account: BalanceAccount, idempotencyKey: string, reason: LedgerReason,
  amount: number, createdAt: Instant, callId: string | null = null,
): LedgerEntry {
  return {
    userId: account.userId, crewId: account.crewId, idempotencyKey,
    amount: wholePoints(amount), reason, createdAt, callId,
  };
}

/** Model an append with a unique idempotency key. The first recorded entry wins. */
export function applyEntries(
  history: readonly LedgerEntry[], additions: readonly LedgerEntry[],
): LedgerEntry[] {
  const byKey = new Map<string, LedgerEntry>();
  for (const item of [...history, ...additions]) {
    if (byKey.has(item.idempotencyKey)) continue;
    wholePoints(item.amount);
    byKey.set(item.idempotencyKey, item);
  }
  return [...byKey.values()];
}

/** Available points are the sum of the account's unique ledger entries. */
export function balance(history: readonly LedgerEntry[], account: BalanceAccount): number {
  const total = applyEntries([], history)
    .filter(item => sameAccount(item, account))
    .reduce((sum, item) => sum + item.amount, 0);
  return wholePoints(total);
}

export function openingEntries(account: BalanceAccount, now: Instant): LedgerEntry[] {
  return [entry(account, entryKey(account, "opening_balance"), "opening_balance", POINTS.start, now)];
}

function validateStake(stake: number): void {
  if (!POINTS.stakes.some(allowed => allowed === stake)) {
    throw new RangeError("Invalid stake");
  }
}

function belongsToEarlierSeason(
  history: readonly LedgerEntry[], account: BalanceAccount, placedAt: Instant,
): boolean {
  return account.crewId !== null && history.some(item =>
    item.reason === "season_reset" && sameAccount(item, account) && item.createdAt > placedAt,
  );
}

/** The call amount is reserved by debiting it immediately from spendable points. */
export function stakeEntries(history: readonly LedgerEntry[], call: Call): LedgerEntry[] {
  validateStake(call.stake);
  const account = callAccount(call);
  const key = entryKey(account, "stake", call.id);
  if (history.some(item => item.idempotencyKey === key)) return [];
  if (call.stake > balance(history, account)) throw new RangeError("Insufficient balance");
  return [entry(account, key, "stake", -call.stake, call.placedAt, call.id)];
}

/**
 * Credit a caller according to an already-decided outcome. Each settlement
 * revision has one credit at most. An edit reverses the old credit before
 * supplying a new, stable revision identifier.
 * Supply the account history after the current season and top-up checks.
 * Calls placed before a crew season reset no longer affect its balance.
 */
export function settlementEntries(
  history: readonly LedgerEntry[], call: Call, line: Line,
  result: "win" | "loss" | "void", now: Instant,
  revision = "initial",
): LedgerEntry[] {
  validateStake(call.stake);
  if (call.lineId !== line.id) throw new Error("Call belongs to a different line");
  if (result === "loss") return [];

  const account = callAccount(call);
  if (belongsToEarlierSeason(history, account, call.placedAt)) return [];
  const key = entryKey(account, "settlement", call.id, revision);
  if (result === "void") return [entry(account, key, "refund", call.stake, now, call.id)];

  const multiplier = line.p === null ? ODDS.even : line.odds[call.side];
  if (!Number.isFinite(multiplier) || multiplier <= 0) throw new RangeError("Invalid payout multiplier");
  // Configured stake sizes and odds increments produce whole points.
  // Round away representation error from decimal multiplication.
  const amount = Math.round(call.stake * multiplier);
  return [entry(account, key, "payout", amount, now, call.id)];
}

/** Reverse a prior entry exactly once, subject to the crew season boundary. */
export function reversalEntries(
  history: readonly LedgerEntry[], original: LedgerEntry, now: Instant,
): LedgerEntry[] {
  if (original.callId !== null) {
    const stake = history.find(item =>
      item.reason === "stake" && item.callId === original.callId && sameAccount(item, original),
    );
    if (belongsToEarlierSeason(history, original, stake?.createdAt ?? original.createdAt)) return [];
  }
  const key = entryKey(original, "reversal", original.idempotencyKey);
  return [entry(original, key, "reversal", -original.amount, now, original.callId)];
}

function calendarKey(now: Instant, timeZone: string, period: "day" | "month"): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone, year: "numeric", month: "numeric", day: period === "day" ? "numeric" : undefined,
  }).formatToParts(now);
  // Use calendar components so the same local week/month keeps its identity
  // if the account's time zone changes during that period.
  return parts.filter(part => part.type !== "literal").map(part => part.value).join("-");
}

/**
 * Apply once per local Monday-based week (including a deferred read).
 * Supply the calls still outstanding in the account when the check runs.
 * Run the season reset first, then the top-up check, before settling calls
 * or accepting new stakes. A late check must count the outstanding stakes
 * before their settlement releases them or records a loss.
 * Opening a balance counts as the check for its first week.
 * A zero entry records that the week's entitlement was already checked.
 */
export function mondayTopUpEntries(
  history: readonly LedgerEntry[], account: BalanceAccount, openCalls: readonly Call[],
  now: Instant, timeZone: string,
): LedgerEntry[] {
  const { start: monday, end } = weekBounds(now, timeZone);
  const key = entryKey(account, "top_up", calendarKey(monday, timeZone, "day"));
  if (history.some(item => item.idempotencyKey === key ||
    (item.reason === "opening_balance" && sameAccount(item, account) &&
      item.createdAt >= monday && item.createdAt < end))) return [];

  const reserved = new Map<string, number>();
  for (const call of openCalls) {
    if (sameAccount(account, callAccount(call)) &&
      !belongsToEarlierSeason(history, account, call.placedAt)) {
      validateStake(call.stake);
      reserved.set(call.id, call.stake);
    }
  }
  const openPoints = [...reserved.values()].reduce((sum, stake) => sum + stake, 0);
  const amount = Math.max(0, POINTS.topUpTo - balance(history, account) - openPoints);
  return [entry(account, key, "top_up", amount, now)];
}

/**
 * Check the crew's calendar month before all balance activity, including
 * settlement. Opening a balance counts as the check for its first month.
 * Outstanding calls from older seasons may still resolve, but their stakes,
 * refunds, payouts and reversals have no effect on the new balance.
 */
export function seasonResetEntries(
  history: readonly LedgerEntry[], account: BalanceAccount, now: Instant, timeZone: string,
): LedgerEntry[] {
  if (account.crewId === null) return [];
  const month = calendarKey(now, timeZone, "month");
  const key = entryKey(account, "season_reset", month);
  if (history.some(item => item.idempotencyKey === key ||
    (item.reason === "opening_balance" && sameAccount(item, account) &&
      calendarKey(item.createdAt, timeZone, "month") === month))) return [];
  return [entry(account, key, "season_reset", POINTS.start - balance(history, account), now)];
}

/**
 * The caller selects recipients. Each lifter's goal pays a recipient once
 * per local week. Supply the lifter's time zone used to compute weekStart.
 */
export function goalBonusEntries(
  account: BalanceAccount, lifterId: string, weekStart: Instant, now: Instant, timeZone: string,
): LedgerEntry[] {
  const key = entryKey(account, "goal_bonus", lifterId, calendarKey(weekStart, timeZone, "day"));
  return [entry(account, key, "goal_bonus", WEEK.goalBonus, now)];
}

/**
 * Use the award determined by the rust rules for this lift and week.
 * Supply the lifter's time zone used to compute weekStart.
 */
export function ringEntries(
  account: BalanceAccount, templateId: string, weekStart: Instant, amount: number, now: Instant,
  timeZone: string,
): LedgerEntry[] {
  if (amount < 0) throw new RangeError("Expected non-negative ring points");
  const key = entryKey(account, "ring", templateId, calendarKey(weekStart, timeZone, "day"));
  return [entry(account, key, "ring", amount, now)];
}

/**
 * Plan compaction of the selected account's call and ring rows in the
 * supplied history. On disconnect, also compact bonuses from that lifter.
 * Preserve all period markers and unrelated credits.
 * Persist the replacement atomically with removal of exactly removeKeys.
 * Use an opaque compaction ID that contains no workout or call identifiers.
 */
export function carryForwardEntry(
  history: readonly LedgerEntry[], account: BalanceAccount, compactionId: string, now: Instant,
  departingLifter?: string,
): { removeKeys: string[]; replacement: LedgerEntry } | null {
  const key = entryKey(account, "carried_forward", compactionId);
  if (history.some(item => item.idempotencyKey === key)) return null;
  const goalPrefix = departingLifter && entryKey(account, "goal_bonus", departingLifter).slice(0, -1) + ",";
  const selected = applyEntries([], history).filter(item =>
    sameAccount(item, account) && (item.callId !== null || item.reason === "ring" ||
      (item.reason === "goal_bonus" && goalPrefix && item.idempotencyKey.startsWith(goalPrefix))),
  );
  if (selected.length === 0) return null;
  return {
    removeKeys: selected.map(item => item.idempotencyKey),
    replacement: entry(account, key, "carried_forward", balance(selected, account), now),
  };
}
