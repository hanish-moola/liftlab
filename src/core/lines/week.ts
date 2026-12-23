import { HALF_LINE, RULE_VERSION, WEEK } from "../config";
import { before, median, type PastHistory } from "../history";
import { calculateOdds } from "../odds";
import { dayBounds, weekBounds } from "../time";
import type { Instant, Line, NoLine, Workout } from "../types";

type WeekOpening = Pick<Line, "id" | "lifterId" | "unit" | "timeZone" | "openedAt"> & {
  goal?: number | null;
};
type OpenWeekLine = Extract<Line, { market: "week"; status: "open" }>;

/**
 * The first observed workout's calendar week starts the known history.
 * Include every completed week since, even if no workouts were recorded.
 */
function fullWeekCounts(past: PastHistory, openedAt: Instant, timeZone: string, goal: number): number[] {
  const counts: number[] = [];
  let cursor = 0;
  while (cursor < past.length) {
    const { start } = weekBounds(openedAt, timeZone, -counts.length - 1);
    let count = 0;
    while (cursor < past.length && past[cursor]!.startTime >= start) {
      count++;
      cursor++;
    }
    // Workouts beyond today's goal cannot inflate the Week estimate.
    counts.push(Math.min(count, goal));
  }
  return counts.reverse();
}

function numberLine(counts: readonly number[], goal: number): number {
  return Math.min(Math.floor(median(counts)!) + HALF_LINE, goal - WEEK.goalCapOffset);
}

/**
 * Open at the start of the local calendar week, including on a deferred read.
 * The caller passes the goal that applied on that local Monday.
 */
export function openWeekLine(history: readonly Workout[], opening: WeekOpening): OpenWeekLine | NoLine {
  const { id, lifterId, unit, timeZone, goal } = opening;
  if (goal == null) return { kind: "no_line", market: "week", reason: "no_goal" };
  if (!Number.isInteger(goal) || goal < WEEK.minGoal || goal > WEEK.maxGoal) {
    throw new RangeError("Invalid weekly goal");
  }

  const { start: openedAt, end: expiresAt } = weekBounds(opening.openedAt, timeZone);
  const past = before(history, openedAt);
  if (past.length && past[0]!.lifterId !== lifterId) {
    throw new Error("History must belong to the line's lifter");
  }
  const counts = fullWeekCounts(past, openedAt, timeZone, goal);
  if (counts.length < WEEK.historyWeeks) {
    return {
      kind: "no_line", market: "week", reason: "insufficient_history",
      missing: WEEK.historyWeeks - counts.length,
    };
  }

  // Walk completed weeks in order. Each historical opening uses only the
  // preceding history, with the current goal substituted for unknown old goals.
  let hits = 0;
  for (let i = WEEK.historyWeeks; i < counts.length; i++) {
    const historicalLine = numberLine(counts.slice(i - WEEK.historyWeeks, i), goal);
    if (counts[i]! > historicalLine) hits++;
  }
  const { p, odds } = calculateOdds(hits, counts.length - WEEK.historyWeeks, "week");
  const line = numberLine(counts.slice(-WEEK.historyWeeks), goal);
  return {
    kind: "line", market: "week", status: "open",
    id, lifterId, unit, timeZone, openedAt, ruleVersion: RULE_VERSION,
    line, winningNumber: Math.ceil(line), goal, p, odds,
    locksAt: dayBounds(openedAt, timeZone).end, expiresAt,
    settledAt: null, workoutId: null, resultValue: null, voidReason: null,
  };
}
