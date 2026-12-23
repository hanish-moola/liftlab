import { CALLS } from "../config";
import { weekBounds } from "../time";
import type { Call, CallVoidReason, Goal, Instant, LedgerEntry, Line, Pause, Workout } from "../types";
import { callVoidReason } from "./calls";
import { applyEntries, goalBonusEntries, mondayTopUpEntries, reversalEntries, seasonResetEntries,
  settlementEntries, type BalanceAccount } from "./ledger";
import { lineCutoff, orderedWorkouts, resolveLine, resolveWorkout, voidOutcome } from "./resolve";

interface BalanceContext {
  ledger: readonly LedgerEntry[];
  /** All outstanding calls in the affected balances, including other lines. */
  openCalls: readonly Call[];
  now: Instant;
  /** Account-local time zones for season and top-up checks, when different from the line's. */
  accountTimeZones?: Readonly<Record<string, string>>;
}

export interface WorkoutEvent {
  kind: "edit" | "delete" | "sync";
  /** Stable event identity for ledger revisions. */
  id: string;
  workoutId: string;
  occurredAt: Instant;
}

export interface SettlementInput extends BalanceContext {
  line: Line;
  calls: readonly Call[];
  workouts: readonly Workout[];
  pauses: readonly Pause[];
  event?: WorkoutEvent;
}

export interface CallResult {
  callId: string;
  result: "win" | "loss" | "void";
  voidReason: CallVoidReason | null;
}

export interface Settlement {
  line: Line;
  calls: readonly CallResult[];
  /** Append these entries atomically with the returned line and call results. */
  entries: readonly LedgerEntry[];
}

function accountFor(call: Call): BalanceAccount {
  return { userId: call.callerId, crewId: call.crewId };
}

function sameAccount(a: BalanceAccount, b: BalanceAccount): boolean {
  return a.userId === b.userId && a.crewId === b.crewId;
}

function newEntries(history: readonly LedgerEntry[], additions: readonly LedgerEntry[]): LedgerEntry[] {
  const existing = new Set(history.map(entry => entry.idempotencyKey));
  return applyEntries([], additions).filter(entry => !existing.has(entry.idempotencyKey));
}

export function balanceChecks(
  context: BalanceContext, accounts: readonly BalanceAccount[], fallbackZone: string,
): LedgerEntry[] {
  let history = [...context.ledger];
  for (const account of accounts) {
    const zone = context.accountTimeZones?.[account.userId] ?? fallbackZone;
    history = applyEntries(history, seasonResetEntries(history, account, context.now, zone));
    history = applyEntries(history, mondayTopUpEntries(history, account, context.openCalls, context.now, zone));
  }
  return newEntries(context.ledger, history);
}

function callResult(call: Call, line: Line): CallResult {
  const voidReason = callVoidReason(call, line.locksAt);
  const result = voidReason || line.status === "void" ? "void" :
    line.status === "settled" && call.side === line.winner ? "win" : "loss";
  return { callId: call.id, result, voidReason };
}

function revisedLine(input: SettlementInput): Line {
  const { line, pauses, event, now } = input;
  const workouts = event?.kind === "delete"
    ? input.workouts.filter(workout => workout.id !== event.workoutId) : input.workouts;
  if (event?.kind === "sync" && line.market === "week") {
    const workout = orderedWorkouts(workouts, line.lifterId).find(item => item.id === event.workoutId);
    const week = weekBounds(line.openedAt, line.timeZone);
    if (!workout || workout.startTime < week.start || workout.startTime >= week.end) return line;
  }
  if (line.status === "open") return resolveLine(line, workouts, pauses, now);

  if (event && event.occurredAt > now) return line;
  const unresolvedVoid = (line.voidReason === "paused" || line.voidReason === "no_show") &&
    (line.workoutId === null || line.market === "week");
  if (!event || event.kind === "sync" || (event.kind === "edit" && unresolvedVoid)) {
    if (!unresolvedVoid && !(event?.kind === "sync" && line.market === "week")) return line;
    // RT11 allows recovery from a pause whenever a pre-pause workout arrives.
    const lateSync = line.voidReason === "paused" && event?.kind !== "edit";
    if (!lateSync && (event?.occurredAt ?? now) > line.settledAt + CALLS.editWindowMs) return line;
    // An unrelated sync must not revive an edit rejected after the deadline.
    const candidates = lateSync && event && now > line.settledAt + CALLS.editWindowMs
      ? workouts.filter(w => w.startTime < line.openedAt || w.id === event.workoutId ||
        line.evidence.some(item => item.workoutId === w.id))
      : workouts;
    const resolved = resolveLine(line, candidates, pauses, now);
    if (resolved.workoutId === null) return line;
    const firstSync = unresolvedVoid && event?.kind !== "edit" && resolved.status === "settled";
    return { ...resolved, settledAt: firstSync ? now : line.settledAt };
  }
  if (event.occurredAt > line.settledAt + CALLS.editWindowMs) return line;
  if (line.market !== "week" && !line.evidence.some(item => item.workoutId === event.workoutId)) return line;

  const corrected = orderedWorkouts(workouts, line.lifterId);
  if (line.market === "week") return resolveLine(line, corrected, pauses, line.settledAt);
  if (event.kind === "delete") return { ...line, ...voidOutcome("workout_deleted", line.settledAt, line.evidence) };
  const workout = corrected.find(item => item.id === event.workoutId);
  if (!workout) return line;
  const cutoff = lineCutoff(line, pauses, now);
  if (workout.startTime < line.openedAt || workout.startTime >= cutoff.end || workout.startTime > now) {
    return { ...line, ...voidOutcome(workout.startTime >= cutoff.end ? cutoff.reason : "no_show",
      line.settledAt, [{ workoutId: workout.id, setIds: [] }]) };
  }
  const outcome = resolveWorkout(line, workout, corrected, line.settledAt) ??
    voidOutcome(line.market === "lift" ? "weight_not_reached" : "no_show", line.settledAt,
      [{ workoutId: workout.id, setIds: [] }]);
  return { ...line, locksAt: workout.startTime, ...outcome };
}

/** Compare the outcome and its trace without allowing a repeat to move the edit deadline. */
function sameOutcome(a: Line, b: Line): boolean {
  if (a.status === "open" || b.status === "open") return false;
  return a.status === b.status && a.winner === b.winner && a.resultValue === b.resultValue &&
    a.voidReason === b.voidReason && a.workoutId === b.workoutId && a.locksAt === b.locksAt &&
    a.evidence.length === b.evidence.length && a.evidence.every((item, i) => {
      const other = b.evidence[i]!;
      return item.workoutId === other.workoutId && item.setIds.length === other.setIds.length &&
        item.setIds.every((id, j) => id === other.setIds[j]);
    });
}

function reconcileCall(
  history: readonly LedgerEntry[], call: Call, line: Line, result: CallResult, now: Instant, revision: string,
): LedgerEntry[] {
  const desired = settlementEntries(history, call, line, result.result, now, revision);
  const credits = history.filter(entry => entry.callId === call.id && sameAccount(entry, accountFor(call)) &&
    (entry.reason === "payout" || entry.reason === "refund"));
  const active = credits.flatMap(credit => {
    const reversal = reversalEntries(history, credit, now);
    return newEntries(history, reversal).length ? [{ credit, reversal }] : [];
  });
  if (active.length === desired.length && active.every(({ credit }, index) =>
    credit.reason === desired[index]?.reason && credit.amount === desired[index]?.amount)) return [];
  return newEntries(history, [...active.flatMap(({ reversal }) => reversal), ...desired]);
}

/** A pure settlement plan. Repeated processing with the persisted state produces no additional credits. */
export function settleLine(input: SettlementInput): Settlement {
  const { line, now, ledger } = input;
  const calls = [...new Map(input.calls.filter(call => call.lineId === line.id).map(call => [call.id, call])).values()];
  const resolved = revisedLine(input);
  if (resolved.status === "open") return { line: resolved, calls: [], entries: [] };
  const unchanged = sameOutcome(line, resolved);
  if (unchanged) return { line, calls: calls.map(call => callResult(call, line)), entries: [] };
  const results = calls.map(call => callResult(call, resolved));
  const entries = balanceChecks({ ...input, openCalls: line.status === "open"
    ? [...input.openCalls, ...calls] : input.openCalls }, calls.map(accountFor), line.timeZone);
  let history = applyEntries(ledger, entries);
  const revision = line.status === "open" ? "initial" : JSON.stringify([
    input.event?.kind ?? "sync", input.event?.id ?? resolved.workoutId,
  ]);
  for (const [index, call] of calls.entries()) {
    history = applyEntries(history, reconcileCall(history, call, resolved, results[index]!, now, revision));
  }
  return { line: resolved, calls: results, entries: newEntries(ledger, history) };
}

export interface GoalBonusInput extends BalanceContext {
  goal: Goal;
  timeZone: string;
  workouts: readonly Workout[];
  pauses: readonly Pause[];
  /** Crew member balances eligible when the goal was reached; the lifter's solo balance is automatic. */
  recipients: readonly BalanceAccount[];
}

/** Award once per lifter, recipient balance and local goal week, independent of Week lines. */
export function settleGoalBonus(input: GoalBonusInput): LedgerEntry[] {
  const { goal, timeZone, workouts, pauses, recipients, now, ledger } = input;
  const week = weekBounds(goal.weekStart, timeZone);
  const counted = orderedWorkouts(workouts, goal.lifterId).filter(workout =>
    workout.startTime >= week.start && workout.startTime < week.end && workout.startTime <= now &&
    !pauses.some(pause => pause.lifterId === goal.lifterId && pause.start <= workout.startTime &&
      (pause.end === null || workout.startTime < pause.end)),
  );
  if (counted.length < goal.targetWorkouts) return [];
  const accounts = [{ userId: goal.lifterId, crewId: null }, ...recipients];
  const bonus = newEntries(ledger, accounts.flatMap(account => goalBonusEntries(account, goal.lifterId, week.start, now, timeZone)));
  if (!bonus.length) return [];
  const checks = balanceChecks(input, bonus, timeZone);
  return [...checks, ...bonus];
}
