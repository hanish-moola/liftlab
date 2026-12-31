import { expect, test } from "vitest";
import { STEP_UP, WEIGHT_TOLERANCE_KG } from "./config";
import { compareKg, fromKg, toKg } from "./units";

test("conversions preserve kg and round-trip fractional pounds without rounding", () => {
  const pounds = 137.25;
  const kg = toKg(pounds, "lb");
  expect(kg).toBeCloseTo(62.2555527825, 9);
  expect(fromKg(kg, "lb")).toBeCloseTo(pounds, 12);
  expect(toKg(kg, "kg")).toBe(kg);
  expect(fromKg(kg, "kg")).toBe(kg);
});

test("D10: equality includes the tolerance boundary in either direction", () => {
  const weight = 32;
  const edge = weight + WEIGHT_TOLERANCE_KG;
  expect(compareKg(edge, weight)).toBe(0);
  expect(compareKg(weight, edge)).toBe(0);
  expect(compareKg(edge + 0.001, weight)).toBe(1);
  expect(compareKg(weight, edge + 0.001)).toBe(-1);
});

test("the percentage limit from 200 lb compares equal to 220 lb after conversion", () => {
  const limit = toKg(200, "lb") * STEP_UP.maxJumpMultiplier;
  expect(compareKg(limit, toKg(220, "lb"))).toBe(0);
  expect(compareKg(limit, toKg(225, "lb"))).toBe(-1);
});

test("invalid weights cannot compare equal", () => {
  expect(() => compareKg(NaN, 0)).toThrow(RangeError);
  expect(() => compareKg(0, Infinity)).toThrow(RangeError);
});
