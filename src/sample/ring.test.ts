import { expect, test } from "vitest";
import { GUARDRAILS, RUST } from "../core/config";
import { daysAway } from "../core/guardrails";
import { liftValue, ringSessions } from "../core/rust/value";
import { daysBetween } from "../core/time";
import { generateHistory } from "./generate";
import { sampleRing } from "./ring";

test("the sample ring only uses sets from the fictional steady history", () => {
  const { context, now, unit } = sampleRing();
  const sample = generateHistory("steady");
  expect(now).toBe(sample.asOf);
  expect(unit).toBe(sample.unit);
  expect(context.lifterId).toBe(sample.lifterId);
  const original = new Map(sample.workouts.map(workout => [workout.id, workout]));
  for (const workout of context.history) {
    expect(workout).toMatchObject({ isSample: true, lifterId: sample.lifterId });
    expect(workout.sets.length).toBeGreaterThan(0);
    expect(original.get(workout.id)?.sets).toEqual(expect.arrayContaining(workout.sets));
  }
});

test("every lift has a distinct absence, from fresh to a weighted restart", () => {
  const { context, lifts, now } = sampleRing();
  expect(lifts).toHaveLength(RUST.maxLifts);
  const days = lifts.map(({ templateId }) => {
    const last = ringSessions(context, templateId, now)[0]!;
    return daysBetween(last.startTime, now, context.timeZone);
  });
  expect(new Set(days).size).toBe(RUST.maxLifts);
  const values = lifts.map(({ templateId }) => liftValue(context, templateId, now));
  expect(values).toContain(RUST.fresh);
  expect(values.some(value => value > RUST.floor && value < RUST.fresh)).toBe(true);
  expect(lifts.some(({ templateId }) =>
    (daysAway(context.history, templateId, now, context.timeZone) ?? 0) >= GUARDRAILS.absenceDays
  )).toBe(true);
});
