import { expect, expectTypeOf, test } from "vitest";
import {
  CALLS, DAY_MS, DAYS_PER_WEEK, FAIRNESS, GUARDRAILS, HALF_LINE, HEVY_MIN_AGE, KG_PER_LB,
  LIFT, ODDS, POINTS, RECENT_SESSIONS, RULE_VERSION, RUST, SESSION, STEP_UP, WEEK,
  WEIGHT_TOLERANCE_KG,
} from "./config";
import type { Call, CallVoidReason, Line, NoLineReason, Outcome, VoidReason } from "./types";

test("v5 uses the agreed weight and time units", () => {
  expect(RULE_VERSION).toBe("v5");
  expect(KG_PER_LB).toBe(0.45359237);
  expect(WEIGHT_TOLERANCE_KG).toBe(0.1);
  expect(DAY_MS).toBe(86_400_000);
  expect(DAYS_PER_WEEK).toBe(7);
});

test("market thresholds and goal limits match PRD sections 2 and 3", () => {
  expect(RECENT_SESSIONS).toBe(3);
  expect(HALF_LINE).toBe(0.5);
  expect(LIFT).toEqual({
    minWeightRatio: 0.95,
    maxWeightRatio: 1,
    epleyDivisor: 30,
    minImpliedReps: 1,
    maxImpliedReps: 20,
    impliedShare: 0.5,
    biasMinimum: 10,
    biasWindow: 40,
    minLine: 1.5,
  });
  expect(SESSION).toEqual({ historyWorkouts: 8 });
  expect(WEEK).toEqual({
    historyWeeks: 6,
    goalCapOffset: 0.5,
    minGoal: 2,
    maxGoal: 5,
    goalBonus: 10,
    goalBonusesPerWeek: 1,
    openingDay: 1,
  });
  expect(STEP_UP).toEqual({
    requiredSessions: 2,
    qualifyingReps: 8,
    winReps: 5,
    maxJumpMultiplier: 1.1,
    minJumpAllowance: { lb: 5, kg: 2.5 },
  });
});

test("odds and fairness targets match PRD section 2", () => {
  expect(ODDS).toEqual({
    priorTries: 10,
    stepUpPriorHits: 2.5,
    weekPriorHits: 5,
    even: 2,
    increment: 0.1,
    min: 1.2,
    weekMax: 6,
    stepUpMax: 3,
  });
  expect(FAIRNESS).toEqual({ liftMinOverRate: 0.35, minOverRate: 0.45, maxOverRate: 0.55 });
});

test("training guardrails and badges match PRD section 3", () => {
  expect(GUARDRAILS).toEqual({
    absenceDays: 28,
    restartThroughDays: 56,
    restartRatio: 0.9,
    longRestartRatio: 0.8,
    spikeDays: 7,
    spikeBaselineWeeks: 4,
    spikeMultiplier: 1.5,
    emptyWeekCount: 0,
    balancedWeekPerMuscle: 2,
    goalStreakWeeks: 4,
  });
});

test("ring value, bank and projection match PRD section 4", () => {
  expect(RUST).toEqual({
    maxLifts: 5,
    swapsPerWeek: 1,
    payoutsPerLiftPerWeek: 1,
    minSets: 2,
    minReps: 5,
    fresh: 10,
    floor: 5,
    graceDays: 14,
    daysPerPoint: 7,
    bankFirstShare: 0.5,
    bankExpiryDays: 14,
    projectionWeeks: 6,
    projectionPriorHits: 1,
    projectionDivisor: 8,
  });
});

test("calls and balances match PRD section 5 and decisions D6 and D8", () => {
  expect(CALLS).toEqual({
    openLinesPerMarketOrLift: 1,
    perPersonPerLine: 1,
    noShowMs: 604_800_000, // 7 days
    editWindowMs: 86_400_000, // 24 hours
  });
  expect(POINTS).toEqual({
    start: 1_000,
    stakes: [10, 50, 100],
    topUpTo: 100,
    topUpDay: 1,
    crewSeasonMonths: 1,
  });
  expect(HEVY_MIN_AGE).toBe(16);
});

test("late calls void individually and a missing goal can prevent a Week line", () => {
  expectTypeOf<CallVoidReason>().toEqualTypeOf<"late_call">();
  expectTypeOf<"late_call">().not.toMatchTypeOf<VoidReason>();
  expectTypeOf<"no_goal">().toMatchTypeOf<NoLineReason>();
});

test("calls and persisted lines retain the terms needed at settlement", () => {
  expectTypeOf<Call["stake"]>().toEqualTypeOf<(typeof POINTS.stakes)[number]>();
  expectTypeOf<Call["crewId"]>().toEqualTypeOf<string | null>();
  expectTypeOf<Extract<Line, { market: "lift" }>>().toMatchTypeOf<{
    calledKg: number; winningNumber: number; estimate: number;
  }>();
  expectTypeOf<Extract<Line, { market: "step_up" }>>().toMatchTypeOf<{
    recentBestKg: number; maxAllowedKg: number; p: number;
  }>();
  expectTypeOf<Extract<Line, { market: "week" }>>().toMatchTypeOf<{
    timeZone: string; goal: number; p: number;
  }>();
  expectTypeOf<Extract<Line, { market: "session" }>["unit"]>().toEqualTypeOf<"kg" | "lb">();
  expectTypeOf<Extract<Outcome, { status: "void" }>["voidReason"]>().toEqualTypeOf<VoidReason>();
});

test("Week has an even prior and Step-up has a lower prior and payout cap", () => {
  expect(ODDS.weekPriorHits / ODDS.priorTries).toBe(1 / ODDS.even);
  expect(ODDS.stepUpPriorHits).toBeLessThan(ODDS.weekPriorHits);
  expect(ODDS.min).toBeLessThan(ODDS.even);
  expect(ODDS.even).toBeLessThan(ODDS.stepUpMax);
  expect(ODDS.stepUpMax).toBeLessThan(ODDS.weekMax);
  expect(FAIRNESS.minOverRate + FAIRNESS.maxOverRate).toBeCloseTo(1);
});

test("stakes support whole point payouts and top-ups cover a maximum stake", () => {
  for (const stake of POINTS.stakes) {
    expect(Number.isInteger(stake * ODDS.increment)).toBe(true);
  }
  expect(POINTS.topUpTo).toBe(Math.max(...POINTS.stakes));
  expect(POINTS.start).toBeGreaterThan(POINTS.topUpTo);
  expect(CALLS.editWindowMs).toBeLessThan(CALLS.noShowMs);
  expect(RUST.floor).toBeLessThan(RUST.fresh);
  expect(RUST.projectionWeeks + RUST.projectionPriorHits).toBeLessThan(RUST.projectionDivisor);
});
