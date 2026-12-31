import type { Win } from "../../components/Beaten";
import { formatNumber as number } from "../../components/replay/format";
import { DAY_MS, LIFT, RECENT_SESSIONS, SESSION, STEP_UP } from "../../core/config";
import { before, sessionsByTemplate, topSet, weightedSets } from "../../core/history";
import type { Line, Market, Unit, Workout } from "../../core/types";
import { fromKg } from "../../core/units";
import type { Snapshot } from "../../server/live/service";

export const markets = {
  lift: "Lift", exercise_volume: "Volume", session: "Session", week: "Week", step_up: "Step-up",
};
export const marketKeys = Object.keys(markets) as Market[];

export function replayHint(workouts: readonly Workout[], now: number) {
  const counts = new Map<string, number>();
  let sessions = 0;
  for (const { sets } of before(workouts, now)) {
    const ids = new Set(weightedSets(sets).map(set => set.exercise.templateId));
    if (ids.size) sessions++;
    for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const lift = RECENT_SESSIONS + 1 - Math.max(0, ...counts.values());
  const volume = SESSION.historyWorkouts + 1 - sessions;
  const missing = Math.min(lift, volume);
  return missing > 0
    ? `At least ${missing} more ${missing === 1 ? "session" : "sessions"} ${lift <= volume ? "with the same weighted lift" : "with weighted sets"} for Replay.`
    : "No eligible results yet. A Lift replay needs a session that reached the previous top weight.";
}

export function liftRange(data: Snapshot, id: string) {
  const tops = sessionsByTemplate(before(data.workouts, data.now), id)
    .filter(s => s.sets.some(set => (set.reps ?? 0) > 0)).slice(0, RECENT_SESSIONS)
    .flatMap(s => topSet(s.sets)?.weightKg ?? []);
  const missing = RECENT_SESSIONS - tops.length;
  if (missing) return `Needs ${missing} more ${missing === 1 ? "session" : "sessions"} with this lift.`;
  const low = fromKg(Math.min(...tops) * LIFT.minWeightRatio, data.unit);
  const high = fromKg(Math.max(...tops) * LIFT.maxWeightRatio, data.unit);
  return `Range · ${number(low)}–${number(high)} ${data.unit}`;
}

export function weight(kg: number, unit: Unit) {
  return `${number(fromKg(kg, unit))} ${unit}`;
}

export function terms(line: Line, data: Snapshot) {
  const { unit, market } = line;
  const title = market === "week" ? "Week · Workouts" : market === "session" ? "Session · Total volume"
    : `${markets[market]} · ${data.exercises.find(e => e.templateId === line.templateId)?.title ?? "Exercise"}` +
      (market === "lift" ? ` at ${weight(line.calledKg, unit)}` : "");
  if (line.market === "step_up") {
    const value = weight(line.recentBestKg, unit);
    return { title, value, metric: unit,
      win: `${STEP_UP.winReps}+ reps above ${value} wins. Any jump past ${weight(line.maxAllowedKg, unit)} voids the mark.` };
  }
  const metric = market === "week" ? "workouts" : market === "lift" ? "reps" : unit;
  return { title, value: `${number(line.line)} ${metric}`, metric,
    win: `${number(line.winningNumber)} ${metric} wins. More pays the same.` };
}

// An opened or shared mark is not a call. Exclude pending and refunded calls,
// even when the mark itself has a result.
export function calledMarks(data: Snapshot) {
  const called = new Map(data.calls.filter(c => c.callerId === data.lifterId && !c.voidReason &&
    (c.result === "win" || c.result === "loss")).map(c => [c.lineId, c]));
  return data.lines.flatMap(line => {
    const call = called.get(line.id);
    return line.lifterId === data.lifterId && line.status === "settled" && call ? [{ line, call }] : [];
  });
}

// Calls from a previous Circle season settle without a credit to the new balance.
export function winningReturn(call: Snapshot["calls"][number], line: Extract<Line, { status: "settled" }>, timeZone: string) {
  if (call.crewId) {
    const month = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "numeric" });
    if (month.format(call.placedAt) !== month.format(line.settledAt)) return;
  }
  return Math.round(call.stake * line.odds[call.side]);
}

// Claim every win, including old ones, but never walk back through history
// when the newest one has already been shown. Break simultaneous ties by ID.
export function claimRecentWin(data: Snapshot, claim: (id: string) => boolean): Win | undefined {
  const marks = calledMarks(data);
  let newest: (typeof marks)[number] | undefined;
  let fresh = false;
  for (const mark of marks) {
    const { line, call } = mark;
    if (line.winner !== "over" || call.result !== "win" || call.side !== "over") continue;
    const unseen = claim(line.id);
    const age = data.now - line.settledAt;
    if (!Number.isFinite(age) || age < 0 || age >= DAY_MS) continue;
    if (!newest || line.settledAt > newest.line.settledAt ||
        (line.settledAt === newest.line.settledAt && line.id < newest.line.id)) {
      newest = mark;
      fresh = unseen;
    }
  }
  if (!newest || !fresh) return;
  const { line, call } = newest;
  const { title, value, metric } = terms(line, data);
  const returned = winningReturn(call, line, data.timeZone);
  return {
    id: line.id, title, result: line.resultValue, unit: metric, mark: value, circle: !!call.crewId,
    points: returned === undefined ? undefined : returned - call.stake,
  };
}
