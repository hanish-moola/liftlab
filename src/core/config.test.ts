import { expect, expectTypeOf, test } from "vitest";
import {
  CALLS, DAY_MS, DAYS_PER_WEEK, FAIRNESS, GUARDRAILS, HALF_LINE, LIFT, ODDS, POINTS,
  RECENT_SESSIONS, RULE_VERSION, RUST, SESSION, STEP_UP, WEEK,
} from "./config";
import type { Call, Line, Outcome, VoidReason } from "./types";

test("the versioned thresholds agree across line and guardrail rules", () => {
  expect(RULE_VERSION).toBeTruthy();
  expect(LIFT.minLine % 1).toBe(HALF_LINE);
  expect(HALF_LINE + HALF_LINE).toBe(1);
  expect(LIFT.minWeightRatio).toBeLessThan(LIFT.maxWeightRatio);
  expect(LIFT.maxWeightRatio).toBe(1);
  expect(LIFT.biasMinimum).toBeLessThanOrEqual(LIFT.biasWindow);
  expect(SESSION.historyWorkouts).toBeGreaterThan(0);
  expect(STEP_UP.requiredSessions).toBeLessThanOrEqual(RECENT_SESSIONS);
  expect(STEP_UP.winReps).toBeLessThan(STEP_UP.qualifyingReps);
  expect(GUARDRAILS.absenceDays).toBeLessThan(GUARDRAILS.restartThroughDays);
  expect(GUARDRAILS.longRestartRatio).toBeLessThan(GUARDRAILS.restartRatio);
  expect(WEEK.minGoal).toBeLessThan(WEEK.maxGoal);
  expect(WEEK.goalCapOffset).toBe(HALF_LINE);
  expect(POINTS.topUpDay).toBe(WEEK.openingDay);
  expect(CALLS.noShowMs).toBe(DAYS_PER_WEEK * DAY_MS);
  expect(CALLS.editWindowMs).toBe(DAY_MS);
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
