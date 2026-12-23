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
 */
export function settlementEntries(
  call: Call, line: Line, result: "win" | "loss" | "void", now: Instant,
  revision = "initial",
): LedgerEntry[] {
  validateStake(call.stake);
  if (call.lineId !== line.id) throw new Error("Call belongs to a different line");
  if (result === "loss") return [];

  const account = callAccount(call);
  const key = entryKey(account, "settlement", call.id, revision);
  if (result === "void") return [entry(account, key, "refund", call.stake, now, call.id)];

  const multiplier = line.market === "lift" || line.market === "session"
    ? ODDS.even
    : line.odds[call.side];
  if (!Number.isFinite(multiplier) || multiplier <= 0) throw new RangeError("Invalid payout multiplier");
  // Configured stake sizes and odds increments produce whole points.
  // Round away representation error from decimal multiplication.
  const amount = Math.round(call.stake * multiplier);
  return [entry(account, key, "payout", amount, now, call.id)];
}

/** Reverse a prior entry exactly once while retaining the original audit trail. */
export function reversalEntries(original: LedgerEntry, now: Instant): LedgerEntry[] {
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
 * A zero entry records that the week's entitlement was already checked.
 */
export function mondayTopUpEntries(
  history: readonly LedgerEntry[], account: BalanceAccount, openCalls: readonly Call[],
  now: Instant, timeZone: string,
): LedgerEntry[] {
  const monday = weekBounds(now, timeZone).start;
  const key = entryKey(account, "top_up", calendarKey(monday, timeZone, "day"));
  if (history.some(item => item.idempotencyKey === key)) return [];

  const reserved = new Map<string, number>();
  for (const call of openCalls) {
    if (sameAccount(account, callAccount(call))) {
      validateStake(call.stake);
      reserved.set(call.id, call.stake);
    }
  }
  const openPoints = [...reserved.values()].reduce((sum, stake) => sum + stake, 0);
  const amount = Math.max(0, POINTS.topUpTo - balance(history, account) - openPoints);
  return [entry(account, key, "top_up", amount, now)];
}

/**
 * Check the crew's calendar month at joining and before subsequent balance
 * activity. Outstanding calls remain outstanding; the available balance
 * starts the new season at the configured initial points.
 */
export function seasonResetEntries(
  history: readonly LedgerEntry[], account: BalanceAccount, now: Instant, timeZone: string,
): LedgerEntry[] {
  if (account.crewId === null) return [];
  const key = entryKey(account, "season_reset", calendarKey(now, timeZone, "month"));
  if (history.some(item => item.idempotencyKey === key)) return [];
  return [entry(account, key, "season_reset", POINTS.start - balance(history, account), now)];
}

/** The caller selects recipients. Each lifter's goal pays a recipient once per week. */
export function goalBonusEntries(
  account: BalanceAccount, lifterId: string, weekStart: Instant, now: Instant,
): LedgerEntry[] {
  const key = entryKey(account, "goal_bonus", lifterId, String(weekStart));
  return [entry(account, key, "goal_bonus", WEEK.goalBonus, now)];
}

/** Use the award determined by the rust rules for this lift and week. */
export function ringEntries(
  account: BalanceAccount, templateId: string, weekStart: Instant, amount: number, now: Instant,
): LedgerEntry[] {
  if (amount < 0) throw new RangeError("Expected non-negative ring points");
  const key = entryKey(account, "ring", templateId, String(weekStart));
  return [entry(account, key, "ring", amount, now)];
}

/**
 * Return a replacement for the selected account's rows in the supplied
 * history. Persist it atomically with removal of those rows when compacting.
 * Use an opaque compaction ID that contains no workout or call identifiers.
 */
export function carryForwardEntry(
  history: readonly LedgerEntry[], account: BalanceAccount, compactionId: string, now: Instant,
): LedgerEntry {
  const key = entryKey(account, "carried_forward", compactionId);
  return entry(account, key, "carried_forward", balance(history, account), now);
}
