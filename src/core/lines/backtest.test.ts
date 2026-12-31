import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { DAY_MS } from "../config";
import { before } from "../history";
import { calculateOdds } from "../odds";
import type { Exercise, Workout, WorkoutSet } from "../types";
import { backtest, fairnessResult, type BacktestHistory } from "./backtest";
import { historicalCalledKg, openLiftLine } from "./lift";
import { openSessionLine } from "./session";
import { openStepUpLine } from "./step-up";
import { openExerciseVolumeLine } from "./volume";
import { openWeekLine } from "./week";

const monday = Date.parse("2026-03-02T00:00Z");
const squat: Exercise = {
  templateId: "private-template", title: "Private exercise", type: "weight_reps", primaryMuscle: "legs",
};
const account = {
  lifterId: "private-account", unit: "kg", timeZone: "UTC", weeklyGoal: 2,
} as const;

function set(weightKg = 100, reps = 8, overrides: Partial<WorkoutSet> = {}): WorkoutSet {
  return { id: "set", exercise: squat, type: "normal", weightKg, reps, ...overrides };
}

function workout(day: number, ...sets: WorkoutSet[]): Workout {
  const startTime = monday + day * DAY_MS;
  return {
    id: `private-workout-${day}`, lifterId: account.lifterId, startTime,
    createdAt: startTime, updatedAt: startTime,
    sets: sets.map((item, index) => ({ ...item, id: `${item.id}-${index}` })),
  };
}

function history(workouts: readonly Workout[], endDay: number): BacktestHistory {
  return { ...account, workouts, asOf: monday + endDay * DAY_MS };
}

function baseline(weeks = 4) {
  return Array.from({ length: weeks }, (_, i) => workout(i * 7, set()));
}

test.each([
  ["lift", 0.35, 0.349],
  ["session", 0.45, 0.449],
  ["exercise_volume", 0.45, 0.449],
] as const)("%s fairness includes both boundaries and has no verdict without settled lines", (market, minimum, below) => {
  expect(fairnessResult(market, minimum)).toBe("pass");
  expect(fairnessResult(market, 0.55)).toBe("pass");
  expect(fairnessResult(market, below)).toBe("miss");
  expect(fairnessResult(market, 0.551)).toBe("miss");
  expect(fairnessResult(market, null)).toBeNull();
});

test("Lift totals pass with two overs in five settled lines", () => {
  const workouts = [...baseline(3), ...[8, 9, 8, 9, 8].map((reps, index) =>
    workout((index + 3) * 7, set(100, reps)))];
  expect(backtest(history(workouts, 56)).markets.lift).toMatchObject({
    count: 5, overs: 2, overRate: 0.4, fairness: "pass",
  });
});

test.each(["session", "exercise_volume"] as const)("%s totals miss with two overs in five settled lines", market => {
  const workouts = [...baseline(8), ...[8, 9, 8, 9, 8].map((reps, index) =>
    workout((index + 8) * 7, set(100, reps)))];
  expect(backtest(history(workouts, 91)).markets[market]).toMatchObject({
    count: 5, overs: 2, overRate: 0.4, fairness: "miss",
  });
});

test("exercise volume scores each eligible template once per workout and skips zero volume", () => {
  const press = { ...squat, templateId: "press" };
  const workouts = [
    ...baseline(8).map(w => ({ ...w, sets: [...w.sets, set(50, 10, { exercise: press, id: "press" })] })),
    workout(56, set(100, 5), set(75, 5), set(50, 9, { exercise: press })),
    workout(63, set(0, 10), set(50, 12, { exercise: press, type: "warmup" })),
  ];
  const { rounds, markets } = backtest(history(workouts, 64));
  const volumes = rounds.filter(({ line }) => line.market === "exercise_volume");
  expect(volumes).toMatchObject([
    { line: { templateId: squat.templateId, line: 800.5 }, outcome: { resultValue: 875, winner: "over" } },
    { line: { templateId: press.templateId, line: 500.5 }, outcome: { resultValue: 450, winner: "under" } },
  ]);
  expect(new Set(volumes.map(({ line }) => line.id)).size).toBe(2);
  expect(markets.exercise_volume).toEqual({
    offered: 2, voids: 0, count: 2, overs: 1, overRate: 0.5, predictedRate: null, fairness: "pass",
  });
});

test("historical openings use the previous top weight, count failure and dropset sets, and separate voids", () => {
  const workouts = [
    ...baseline(),
    workout(28, set(100, 9, { type: "failure" }), set(100, 4, { type: "dropset" })),
    workout(35, set(95, 12, { type: "dropset" })),
    workout(42, set(120, 8), set(100, 14, { type: "failure" })),
  ];
  const { rounds, markets } = backtest(history(workouts, 43));
  const lifts = rounds.filter(round => round.line.market === "lift");
  expect(lifts.map(({ line, outcome }) => [line.market === "lift" && line.calledKg, outcome.status,
    outcome.status === "settled" ? outcome.winner : outcome.voidReason])).toEqual([
    [100, "settled", "under"], [100, "settled", "over"],
    [100, "void", "weight_not_reached"], [95, "settled", "over"],
  ]);
  expect(markets.lift).toMatchObject({ offered: 4, voids: 1, count: 3, overs: 2, overRate: 2 / 3, fairness: "miss" });
  expect(rounds.filter(({ line, outcome }) => line.market === "step_up" && outcome.status === "void")
    .map(({ outcome }) => outcome.voidReason)).toEqual(["excessive_jump"]);
});

test("Step-up historical odds agree with settlement for misses, exact-limit hits and excessive jumps", () => {
  const workouts = [
    ...baseline(),
    workout(28, set(110, 5, { type: "failure" })),
    workout(35, set(110, 8, { type: "dropset" })),
    workout(42, set(110, 8)),
    workout(49, set(125, 1), set(112, 5)),
    workout(56, set(125, 8)),
    workout(63, set(125, 8)),
    workout(70, set(125, 8)),
  ];
  const { rounds, markets } = backtest(history(workouts, 71));
  const steps = rounds.filter(({ line }) => line.market === "step_up");
  expect(steps.map(({ outcome }) => outcome.status === "settled" ? outcome.winner : outcome.voidReason))
    .toEqual(["under", "over", "excessive_jump", "under"]);
  let hits = 0;
  let tries = 0;
  let predicted = 0;
  for (const { line, outcome } of steps) {
    const { p } = calculateOdds(hits, tries, "step_up");
    expect(line.p).toBe(p);
    if (outcome.status === "settled") {
      predicted += p;
      tries++;
      if (outcome.winner === "over") hits++;
    }
  }
  expect(markets.step_up).toMatchObject({ offered: 4, voids: 1, count: 3, overs: 1,
    overRate: 1 / 3, predictedRate: predicted / 3 });
});

test("Week opens on Mondays, includes empty weeks, caps the goal and skips the incomplete final week", () => {
  const workouts = [...baseline(6), workout(49, set()), workout(50, set()), workout(51, set()), workout(56, set())];
  const { rounds, markets } = backtest(history(workouts, 57));
  const weeks = rounds.filter(({ line }) => line.market === "week");
  expect(weeks.map(({ line, outcome }) => [line.openedAt, line.p, outcome.resultValue])).toEqual([
    [monday + 42 * DAY_MS, 0.5, 0],
    [monday + 49 * DAY_MS, 5 / 11, 2],
  ]);
  expect(markets.week).toMatchObject({ offered: 2, voids: 0, count: 2, overs: 1,
    overRate: 0.5, predictedRate: (0.5 + 5 / 11) / 2 });
});

test("Session needs eight eligible workouts and counts the volume of failure and dropset sets", () => {
  const workouts = [...baseline(8),
    workout(56, set(100, 8, { type: "failure" }), set(50, 8, { type: "dropset" }), set(900, 10, { type: "warmup" })),
    workout(63, set(900, 10, { exercise: { ...squat, type: "bodyweight_reps" } })),
    workout(70, set(100, 7)),
  ];
  const { rounds, markets } = backtest(history(workouts, 71));
  const sessions = rounds.filter(({ line }) => line.market === "session");
  expect(sessions.map(({ line, outcome }) => [line.market === "session" && line.line, outcome.resultValue]))
    .toEqual([[800.5, 1200], [800.5, 700]]);
  expect(markets.session).toMatchObject({ offered: 2, voids: 0, count: 2, overs: 1, overRate: 0.5, fairness: "pass" });
});

test("the first session after 28 calendar days away opens neither Lift nor Step-up", () => {
  const workouts = [...baseline(), workout(49, set(80, 8))];
  const { rounds } = backtest(history(workouts, 50));
  expect(rounds.filter(({ line }) => line.openedAt === monday + 49 * DAY_MS &&
    (line.market === "lift" || line.market === "step_up"))).toEqual([]);
});

test("RT1: every backtest opening equals the real builder on history cut off at its opening", () => {
  const workouts = [...baseline(12), workout(83, set(900, 20)), workout(90, set(1000, 1))];
  const result = backtest(history([...workouts].reverse(), 85));
  expect(new Set(result.rounds.map(({ line }) => line.market)))
    .toEqual(new Set(["lift", "session", "exercise_volume", "week", "step_up"]));
  for (const { line } of result.rounds) {
    const past = before(workouts, line.openedAt);
    const { id, lifterId, unit, timeZone, openedAt } = line;
    const opening = { id, lifterId, unit, timeZone, openedAt };
    switch (line.market) {
      case "lift": {
        const calledKg = historicalCalledKg(past, squat, openedAt);
        expect(line.calledKg).toBe(calledKg);
        expect(line).toEqual(openLiftLine({ ...opening, exercise: squat, calledKg: calledKg!, history: past }));
        break;
      }
      case "session":
        expect(line).toEqual(openSessionLine(past, opening));
        break;
      case "exercise_volume":
        expect(line).toEqual(openExerciseVolumeLine(past, { ...opening, exercise: squat }));
        break;
      case "week":
        expect(line).toEqual(openWeekLine(past, { ...opening, goal: account.weeklyGoal }));
        break;
      case "step_up":
        expect(line).toEqual(openStepUpLine({ ...opening, now: openedAt, exercise: squat, history: past }));
        break;
    }
  }
  expect(result).toEqual(backtest(history(workouts.filter(w => w.startTime <= monday + 85 * DAY_MS), 85)));
});

test("ineligible exercises and warmups do not open lift, step-up or either volume market", () => {
  const workouts = Array.from({ length: 10 }, (_, i) => workout(i * 7,
    set(100, 12, { type: "warmup" }),
    set(100, 12, { exercise: { ...squat, type: "bodyweight_assisted_reps" } }),
    set(100, 12, { exercise: { ...squat, type: "weight_duration" } }),
  ));
  const { markets } = backtest(history(workouts, 70));
  for (const market of ["lift", "session", "exercise_volume", "step_up"] as const) {
    expect(markets[market]).toMatchObject({ offered: 0, voids: 0, count: 0, overRate: null });
  }
  expect(markets.week.count).toBe(4);
});

test("does not pool accounts or double count duplicate workout deliveries", () => {
  const workouts = baseline(9);
  expect(backtest(history([...workouts, workouts[0]!], 63))).toEqual(backtest(history(workouts, 63)));
  expect(() => backtest(history([...workouts, { ...workout(62, set()), lifterId: "other" }], 63))).toThrow();
});

test.each(["startTime", "createdAt", "updatedAt"] as const)("rejects invalid workout %s before filtering the history", field => {
  for (const value of [undefined, null, "2026-03-02", "1772409600000", NaN, Infinity, -Infinity,
    0, -monday, monday / 1000, monday * 1000, monday + 0.5,
    Date.UTC(2000, 0, 1) - 1, Date.UTC(2100, 0, 1)]) {
    const invalid = { ...workout(70, set()), [field]: value } as Workout;
    expect(() => backtest({ ...history([...baseline(), invalid], 63), weeklyGoal: null })).toThrow("Invalid backtest timestamps");
  }
});

test("asOf must be a plausible whole Unix millisecond timestamp, even with an empty history", () => {
  for (const asOf of [undefined, null, String(monday), NaN, Infinity, -Infinity, 0, -monday,
    monday / 1000, monday * 1000, monday + 0.5, Date.UTC(2000, 0, 1) - 1, Date.UTC(2100, 0, 1)]) {
    expect(() => backtest({ ...history([], 63), asOf } as BacktestHistory)).toThrow("Invalid backtest timestamps");
  }
  expect(backtest({ ...history([], 63), asOf: Date.UTC(2000, 0, 1) }).rounds).toEqual([]);
  expect(backtest({ ...history([], 63), asOf: Date.UTC(2100, 0, 1) - 1 }).rounds).toEqual([]);
});

test("workouts accept the same timestamp boundaries as asOf", () => {
  for (const timestamp of [Date.UTC(2000, 0, 1), Date.UTC(2100, 0, 1) - 1]) {
    const valid = { ...workout(0, set()), startTime: timestamp, createdAt: timestamp, updatedAt: timestamp };
    expect(backtest({ ...history([valid], 63), asOf: timestamp, weeklyGoal: null }).rounds).toEqual([]);
  }
});

test.each([
  ["missing startTime", { ...history([], 63), workouts: [{ ...workout(0, set()), startTime: undefined }] }],
  ["string createdAt", { ...history([], 63), workouts: [{ ...workout(0, set()), createdAt: String(monday) }] }],
  ["null updatedAt", { ...history([], 63), workouts: [{ ...workout(0, set()), updatedAt: null }] }],
  ["asOf in seconds", { ...history(baseline(), 63), asOf: monday / 1000 }],
  ["asOf in microseconds", { ...history(baseline(), 63), asOf: monday * 1000 }],
  ["workout startTime in seconds", { ...history([], 63), weeklyGoal: null, workouts: [{ ...workout(0, set()), startTime: monday / 1000 }] }],
] as const)("local JSON CLI rejects %s with a generic error and no report", (_, invalidHistory) => {
  const directory = mkdtempSync(join(tmpdir(), "liftlab-backtest-"));
  try {
    const path = join(directory, "history.json");
    writeFileSync(path, JSON.stringify(invalidHistory));
    const result = spawnSync("node", ["--import", "tsx", "scripts/backtest.ts", path], { encoding: "utf8" });
    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr.trim()).toBe("Backtest failed. Expected one JSON account with lifterId, unit, timeZone, weeklyGoal, asOf (Unix milliseconds), and normalized workouts.");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("local JSON CLI outputs aggregate counts and rates without account or workout contents", () => {
  const directory = mkdtempSync(join(tmpdir(), "liftlab-backtest-"));
  try {
    const path = join(directory, "history.json");
    writeFileSync(path, JSON.stringify(history(baseline(9), 63)));
    const output = execFileSync("node", ["--import", "tsx", "scripts/backtest.ts", path], { encoding: "utf8" });
    expect(output).toContain("Lift");
    expect(output).toContain("Session");
    expect(output).toContain("Week");
    expect(output).toContain("Step-up");
    expect(output).toContain("offered");
    expect(output).toContain("voids");
    expect(output).toContain("count");
    expect(output).toContain("predicted");
    expect(output).toMatch(/^Lift \|.*\(35\.0%–55\.0%\)$/m);
    expect(output).toMatch(/^Session \|.*\(45\.0%–55\.0%\)$/m);
    expect(output).toContain("Exercise volume | offered 1 | voids 0 | count 1 | over rate 0.0% | miss (45.0%–55.0%)");
    expect(output).not.toMatch(/private-|Private exercise/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
