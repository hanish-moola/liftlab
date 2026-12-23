import { CALLS, POINTS } from "../config";
import { dayBounds, weekBounds } from "../time";
import type { Call, CallVoidReason, Instant, Line } from "../types";

/** End of the local Monday, represented by its last millisecond. */
export function mondayLock(line: Line): Instant {
  return dayBounds(weekBounds(line.openedAt, line.timeZone).start, line.timeZone).end - 1;
}

/** A call at the exact workout start is valid; only subsequent calls are late. */
export function callVoidReason(call: Call, locksAt: Instant | null): CallVoidReason | null {
  return locksAt !== null && call.placedAt > locksAt ? "late_call" : null;
}

/** Validate a live call before reserving its stake. The server supplies its placement time. */
export function validateCall(line: Line, call: Call, existingCalls: readonly Call[]): void {
  if (call.lineId !== line.id) throw new Error("Call belongs to a different line");
  if (call.callerId === line.lifterId && call.side === "under") throw new Error("Cannot call under on your own line");
  if (!POINTS.stakes.some(stake => stake === call.stake)) throw new RangeError("Invalid stake");
  if (line.status !== "open" || call.placedAt < line.openedAt || call.placedAt >= line.expiresAt) {
    throw new Error("Line is not open for calls");
  }
  const locksAt = line.market === "week"
    ? Math.min(line.locksAt ?? Infinity, mondayLock(line)) : line.locksAt;
  if (callVoidReason(call, locksAt)) throw new Error("Calls are locked");
  const count = existingCalls.filter(existing => existing.lineId === line.id && existing.callerId === call.callerId).length;
  if (count >= CALLS.perPersonPerLine) throw new Error("Caller already has a call on this line");
}

/** Enforce the market's open-line limit, with a separate slot for each Lift template. */
export function canOpenLine(line: Line, existingLines: readonly Line[]): boolean {
  return existingLines.filter(existing => existing.status === "open" && existing.lifterId === line.lifterId &&
    existing.market === line.market && (line.market !== "lift" ||
      (existing.market === "lift" && existing.templateId === line.templateId))).length < CALLS.openLinesPerMarketOrLift;
}
