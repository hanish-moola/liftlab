import { expect, test } from "vitest";
import { calculateOdds } from "./odds";

test("market priors give Week an even start and Step-up a capped start", () => {
  expect(calculateOdds(0, 0, "week")).toEqual({ p: 0.5, odds: { over: 2, under: 2 } });
  expect(calculateOdds(0, 0, "step_up")).toEqual({ p: 0.25, odds: { over: 3, under: 1.3 } });
});

test("the market prior and actual hit history determine probability and rounded odds", () => {
  expect(calculateOdds(2, 10, "week")).toEqual({ p: 0.35, odds: { over: 2.9, under: 1.5 } });
  expect(calculateOdds(5, 10, "step_up")).toEqual({ p: 0.375, odds: { over: 2.7, under: 1.6 } });
});

test("both sides have the market cap and common minimum", () => {
  expect(calculateOdds(0, 200, "week").odds).toEqual({ over: 6, under: 1.2 });
  expect(calculateOdds(200, 200, "week").odds).toEqual({ over: 1.2, under: 6 });
  expect(calculateOdds(0, 200, "step_up").odds).toEqual({ over: 3, under: 1.2 });
  expect(calculateOdds(200, 200, "step_up").odds).toEqual({ over: 1.2, under: 3 });
});

test("exact half-tenth multipliers round up on either side", () => {
  expect(calculateOdds(15, 19, "week").odds.over).toBe(1.5); // 29 / 20 = 1.45
  expect(calculateOdds(4, 19, "week").odds.under).toBe(1.5);
  expect(calculateOdds(17, 20, "week").odds.under).toBe(3.8); // 30 / 8 = 3.75
});

test.each([["week", 5, 6], ["step_up", 2.5, 3]] as const)(
  "RT26: %s odds follow the formula for every valid hits/tries pair through 200",
  (market, priorHits, maximum) => {
    for (let tries = 0; tries <= 200; tries++) {
      for (let hits = 0; hits <= tries; hits++) {
        const { p, odds } = calculateOdds(hits, tries, market);
        const expectedP = (hits + priorHits) / (tries + 10);
        const expectedOdds = (outcomeHits: number) => Math.min(maximum, Math.max(1.2, Math.round(10 * (tries + 10) / outcomeHits) / 10));
        expect(p).toBe(expectedP);
        expect(odds.over).toBe(expectedOdds(hits + priorHits));
        expect(odds.under).toBe(expectedOdds(tries - hits + 10 - priorHits));
        expect(odds.over).toBeGreaterThanOrEqual(1.2);
        expect(odds.under).toBeGreaterThanOrEqual(1.2);
        expect(odds.over).toBeLessThanOrEqual(maximum);
        expect(odds.under).toBeLessThanOrEqual(maximum);
      }
    }
  },
);

test.each([[-1, 2], [1, 0], [1, -1], [0.5, 1], [1, 1.5], [NaN, 1], [0, Infinity]])(
  "invalid hits %s and tries %s are rejected",
  (hits, tries) => {
    expect(() => calculateOdds(hits, tries, "week")).toThrow(RangeError);
  },
);
