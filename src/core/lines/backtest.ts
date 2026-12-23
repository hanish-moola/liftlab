import { BACKTEST, FAIRNESS } from "../config";
import { before, isEligibleExercise, weightedSets, workingSets } from "../history";
import { orderedWorkouts, resolveLine, resolveWorkout } from "../settle/resolve";
import { weekBounds } from "../time";
import type { Instant, Line, Market, NoLine, Outcome, Unit, Workout } from "../types";
import { historicalCalledKg, openLiftLine } from "./lift";
import { openSessionLine } from "./session";
import { openStepUpLine } from "./step-up";
import { openExerciseVolumeLine } from "./volume";
import { openWeekLine } from "./week";

/** One account's normalized history and the end of its observation window. */
export interface BacktestHistory {
  readonly lifterId: string;
  readonly unit: Unit;
  readonly timeZone: string;
  readonly weeklyGoal: number | null;
  readonly asOf: Instant;
  readonly workouts: readonly Workout[];
}

type OpenLine = Extract<Line, { status: "open" }>;

export interface BacktestRound {
  readonly line: OpenLine;
  readonly outcome: Outcome;
}

export interface MarketTotals {
  readonly offered: number;
  readonly voids: number;
  /** Number of settled (non-void) lines. */
  readonly count: number;
  readonly overs: number;
  readonly overRate: number | null;
  /** Mean opening probability over the same settled lines as overRate. */
  readonly predictedRate: number | null;
  readonly fairness: "pass" | "miss" | null;
}

export interface BacktestResult {
  readonly markets: Readonly<Record<Market, MarketTotals>>;
  readonly rounds: readonly BacktestRound[];
}

export function fairnessResult(market: "lift" | "session" | "exercise_volume", overRate: number | null): MarketTotals["fairness"] {
  if (overRate === null) return null;
  const minimum = market === "lift" ? FAIRNESS.liftMinOverRate : FAIRNESS.minOverRate;
  return overRate >= minimum && overRate <= FAIRNESS.maxOverRate ? "pass" : "miss";
}

function totals(rounds: readonly BacktestRound[], market: Market): MarketTotals {
  const offered = rounds.filter(round => round.line.market === market);
  const settled = offered.filter(round => round.outcome.status === "settled");
  const overs = settled.filter(round => round.outcome.winner === "over").length;
  const count = settled.length;
  const overRate = count ? overs / count : null;
  const oddsMarket = market === "week" || market === "step_up";
  const predictedRate = oddsMarket && count
    ? settled.reduce((sum, round) => sum + round.line.p!, 0) / count
    : null;
  return { offered: offered.length, voids: offered.length - count, count, overs,
    overRate, predictedRate, fairness: oddsMarket ? null : fairnessResult(market, overRate) };
}

function isBacktestTimestamp(value: Instant): boolean {
  return Number.isInteger(value) && value >= BACKTEST.earliestTimestamp && value < BACKTEST.timestampLimit;
}

/** Replay independent historical openings at workout starts, and Week at local Mondays. */
export function backtest(input: BacktestHistory): BacktestResult {
  const { lifterId, unit, timeZone, weeklyGoal, asOf } = input;
  // Restrict observation windows to modern, whole Unix millisecond timestamps.
  if (!isBacktestTimestamp(asOf) ||
    input.workouts.some(workout => !workout || !isBacktestTimestamp(workout.startTime) ||
      !isBacktestTimestamp(workout.createdAt) || !isBacktestTimestamp(workout.updatedAt))) {
    throw new Error("Invalid backtest timestamps");
  }
  if (input.workouts.some(workout => workout.lifterId !== lifterId)) {
    throw new Error("Backtest history must belong to one lifter");
  }
  const workouts = orderedWorkouts(input.workouts, lifterId).filter(workout => workout.startTime <= asOf);
  const rounds: BacktestRound[] = [];

  for (const workout of workouts) {
    const openedAt = workout.startTime;
    const history = before(workouts, openedAt);
    const opening = { lifterId, unit, timeZone, openedAt };
    const record = (line: OpenLine | NoLine) => {
      if (line.kind === "no_line") return;
      const outcome = resolveWorkout(line, workout, history, openedAt);
      if (!outcome) throw new Error("Historical opening did not resolve on its workout");
      rounds.push({ line, outcome });
    };

    const volumeExercises = new Map(weightedSets(workout.sets).map(set => [set.exercise.templateId, set.exercise]));
    if (volumeExercises.size) {
      record(openSessionLine(history, { ...opening, id: `${workout.id}:session` }));
      for (const exercise of volumeExercises.values()) {
        record(openExerciseVolumeLine(history, { ...opening, exercise,
          id: `${workout.id}:exercise_volume:${exercise.templateId}` }));
      }
    }

    const exercises = new Map(workingSets(workout.sets)
      .filter(set => isEligibleExercise(set.exercise) && set.reps !== null && set.reps > 0)
      .map(set => [set.exercise.templateId, set.exercise]));
    for (const exercise of exercises.values()) {
      const calledKg = historicalCalledKg(history, exercise, openedAt);
      if (calledKg !== null) {
        record(openLiftLine({ ...opening, id: `${workout.id}:lift:${exercise.templateId}`, exercise, calledKg, history }));
      }
      record(openStepUpLine({ ...opening, id: `${workout.id}:step_up:${exercise.templateId}`, exercise,
        history, now: openedAt }));
    }
  }

  if (workouts.length && weeklyGoal !== null) {
    let week = weekBounds(workouts[0]!.startTime, timeZone);
    // Empty weeks matter, but the current partial week has no final result yet.
    while (week.end <= asOf) {
      const history = before(workouts, week.start);
      const line = openWeekLine(history, { id: `week:${week.start}`, lifterId, unit, timeZone,
        openedAt: week.start, goal: weeklyGoal });
      if (line.kind === "line") {
        const outcome = resolveLine(line, before(workouts, week.end), [], week.end);
        if (outcome.status === "open") throw new Error("Completed Week did not resolve");
        rounds.push({ line, outcome });
      }
      week = weekBounds(week.end, timeZone);
    }
  }

  rounds.sort((a, b) => a.line.openedAt - b.line.openedAt);
  return { rounds, markets: {
    lift: totals(rounds, "lift"), session: totals(rounds, "session"),
    exercise_volume: totals(rounds, "exercise_volume"),
    week: totals(rounds, "week"), step_up: totals(rounds, "step_up"),
  } };
}
