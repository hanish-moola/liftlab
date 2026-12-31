import { readFileSync } from "node:fs";
import { FAIRNESS, WEEK } from "../src/core/config";
import { backtest, type BacktestHistory } from "../src/core/lines/backtest";
import type { Market } from "../src/core/types";
import { generateSampleHistories } from "../src/sample/generate";

const names: Record<Market, string> = {
  lift: "Lift", session: "Session", exercise_volume: "Exercise volume", week: "Week", step_up: "Step-up",
};

function percent(rate: number | null): string {
  return rate === null ? "n/a" : `${(rate * 100).toFixed(1)}%`;
}

function printTotals(history: BacktestHistory) {
  const { markets } = backtest(history);
  for (const market of Object.keys(names) as Market[]) {
    const { offered, voids, count, overRate, predictedRate, fairness } = markets[market];
    const summary = `${names[market]} | offered ${offered} | voids ${voids} | count ${count} | over rate ${percent(overRate)}`;
    const minimum = market === "lift" ? FAIRNESS.liftMinOverRate : FAIRNESS.minOverRate;
    const comparison = market !== "week" && market !== "step_up"
      ? `${fairness ?? "n/a"} (${percent(minimum)}–${percent(FAIRNESS.maxOverRate)})`
      : `predicted ${percent(predictedRate)} | actual ${percent(overRate)}`;
    console.log(`${summary} | ${comparison}`);
  }
}

/** Local normalized JSON uses the same account shape as the sample generator. */
function readHistory(path: string): BacktestHistory {
  const history = JSON.parse(readFileSync(path, "utf8")) as BacktestHistory;
  if (!history || typeof history.lifterId !== "string" ||
    (history.unit !== "kg" && history.unit !== "lb") || typeof history.timeZone !== "string" ||
    !Array.isArray(history.workouts) ||
    (history.weeklyGoal !== null && (!Number.isInteger(history.weeklyGoal) ||
      history.weeklyGoal < WEEK.minGoal || history.weeklyGoal > WEEK.maxGoal))) {
    throw new Error("Invalid history shape");
  }
  return history;
}

const [path, ...extra] = process.argv.slice(2);
try {
  if (extra.length) throw new Error("Expected at most one history file");
  if (path) {
    printTotals(readHistory(path));
  } else {
    for (const history of generateSampleHistories()) {
      console.log(`\n${history.displayName}`);
      printTotals(history);
    }
  }
} catch {
  // Input errors can contain workout data or account IDs. Keep the message generic.
  console.error("Backtest failed. Expected one JSON account with lifterId, unit, timeZone, weeklyGoal, asOf (Unix milliseconds), and normalized workouts.");
  process.exitCode = 1;
}
