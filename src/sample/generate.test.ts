import { describe, expect, test } from "vitest";
import {
  before, isAssisted, isBodyweight, isEligibleExercise, sessionsByTemplate,
  topSet, volume, weightedSets,
} from "../core/history";
import { daysBetween, weekBounds } from "../core/time";
import { fromKg, toKg } from "../core/units";
import { generateHistory, generateSampleHistories } from "./generate";

const now = Date.UTC(2026, 11, 22, 12);
const seed = 42;

describe("synthetic training histories", () => {
  test("a seed reproduces complete histories, including their timestamps and IDs", () => {
    expect(generateSampleHistories(seed)).toEqual(generateSampleHistories(seed));
    const first = generateHistory("steady", seed, now);
    const second = generateHistory("steady", seed + 1, now);
    expect(first.workouts.map(workout => workout.sets.map(set => set.reps)))
      .not.toEqual(second.workouts.map(workout => workout.sets.map(set => set.reps)));
    const irregular = generateHistory("irregular", seed, now);
    expect(first.workouts[0]!.sets.map(set => set.reps))
      .not.toEqual(irregular.workouts[0]!.sets.map(set => set.reps));
  });

  test("a caller can reanchor the same seeded training to a different date", () => {
    const original = generateHistory("new", seed, now);
    const shifted = generateHistory("new", seed, Date.UTC(2027, 2, 15, 12));
    expect(shifted.workouts.map(workout => workout.sets)).toEqual(original.workouts.map(workout => workout.sets));
    for (const history of [original, shifted]) {
      expect(history.workouts.map(workout => daysBetween(workout.startTime, history.asOf, history.timeZone)))
        .toEqual([4, 1]);
    }
  });

  test("distinct profiles contain only labeled sample records with valid core fields", () => {
    const histories = generateSampleHistories(seed, now);
    expect(histories.map(history => history.profileId)).toEqual(
      expect.arrayContaining(["steady", "irregular", "returning", "new"]),
    );
    expect(new Set(histories.map(history => history.lifterId)).size).toBe(histories.length);
    expect(new Set(histories.map(history => history.unit))).toEqual(new Set(["lb", "kg"]));

    const workoutIds = new Set<string>();
    for (const history of histories) {
      expect(history.isSample).toBe(true);
      expect(history.displayName).toMatch(/sample/i);
      expect(history.lifterId).toMatch(/^sample-/);
      expect(history.asOf).toBe(now);
      expect(history.weeklyGoal).toBeGreaterThanOrEqual(2);
      expect(history.weeklyGoal).toBeLessThanOrEqual(5);
      expect(history.workouts.length).toBeGreaterThan(0);
      let previous = -Infinity;
      for (const workout of history.workouts) {
        expect(workout.isSample).toBe(true);
        expect(workout.lifterId).toBe(history.lifterId);
        expect(workout.id).toMatch(/^sample-/);
        expect(workoutIds.has(workout.id)).toBe(false);
        workoutIds.add(workout.id);
        expect(workout.startTime).toBeGreaterThan(previous);
        expect(workout.startTime).toBeLessThan(now);
        expect(workout.createdAt).toBeGreaterThanOrEqual(workout.startTime);
        expect(workout.updatedAt).toBeGreaterThanOrEqual(workout.createdAt);
        expect(workout.updatedAt).toBeLessThan(now);
        previous = workout.startTime;
        expect(new Set(workout.sets.map(set => set.id)).size).toBe(workout.sets.length);
        for (const set of workout.sets) {
          expect(set.exercise.templateId).toMatch(/^sample-/);
          expect(set.reps).toBeGreaterThan(0);
          expect(Number.isInteger(set.reps)).toBe(true);
          if (set.weightKg !== null) {
            expect(Number.isFinite(set.weightKg)).toBe(true);
            expect(set.weightKg).toBeGreaterThan(0);
          }
        }
      }
    }
  });

  test.each(["steady", "irregular", "returning", "new"] as const)(
    "%s contains warm-ups, bodyweight, assisted, light and heavy work",
    (profileId) => {
      const history = generateHistory(profileId, seed, now);
      const sets = history.workouts.flatMap(workout => workout.sets);
      expect(sets.some(set => set.type === "warmup")).toBe(true);
      expect(sets.some(set => isBodyweight(set.exercise) && !isAssisted(set.exercise)
        && set.weightKg === null)).toBe(true);
      expect(sets.some(set => isAssisted(set.exercise) && set.weightKg !== null && set.weightKg > 0)).toBe(true);
      const eligible = weightedSets(sets);
      expect(eligible.some(set => set.weightKg <= 10)).toBe(true);
      expect(eligible.some(set => set.weightKg >= 70)).toBe(true);
      expect(eligible.every(set => isEligibleExercise(set.exercise) && set.type !== "warmup")).toBe(true);
      expect(volume(sets)).toBe(volume(eligible));
    },
  );

  test("weights are normalized from each lifter's own preferred unit", () => {
    const lb = generateHistory("steady", seed, now);
    const kg = generateHistory("irregular", seed, now);
    const firstSquat = (history: typeof lb) => topSet(history.workouts[0]!.sets.filter(
      set => set.exercise.templateId === "sample-squat",
    ))!;
    expect(lb.unit).toBe("lb");
    expect(kg.unit).toBe("kg");
    expect(firstSquat(lb).weightKg).toBeCloseTo(toKg(185, "lb"));
    expect(fromKg(firstSquat(kg).weightKg, "kg")).toBe(85);
  });

  test("steady spans at least twelve months and has at least ten Replay candidates", () => {
    const history = generateHistory("steady", seed, now);
    const workouts = history.workouts;
    const anniversary = new Date(workouts.at(-1)!.startTime);
    anniversary.setUTCFullYear(anniversary.getUTCFullYear() - 1);
    expect(workouts[0]!.startTime).toBeLessThanOrEqual(anniversary.getTime());

    let candidateWorkouts = 0;
    for (const workout of workouts) {
      const past = before(workouts, workout.startTime);
      const prior = sessionsByTemplate(past, "sample-squat").slice(0, 3);
      if (prior.length < 3) continue;
      const previous = topSet(prior[0]!.sets)!;
      const actual = topSet(workout.sets.filter(set => set.exercise.templateId === "sample-squat"))!;
      if (actual.weightKg >= previous.weightKg &&
          daysBetween(prior[0]!.startTime, workout.startTime, history.timeZone) < 28) {
        candidateWorkouts++;
      }
    }
    expect(candidateWorkouts).toBeGreaterThanOrEqual(10);
  });

  test("irregular training includes both empty weeks and busier weeks", () => {
    const history = generateHistory("irregular", seed, now);
    const counts = Array.from({ length: 12 }, (_, index) => {
      const { start, end } = weekBounds(now, history.timeZone, -index - 1);
      return history.workouts.filter(workout => workout.startTime >= start && workout.startTime < end).length;
    });
    expect(counts).toContain(0);
    expect(Math.max(...counts)).toBeGreaterThanOrEqual(3);
  });

  test("returning profile has a gap beyond 56 days followed by several recent workouts", () => {
    const history = generateHistory("returning", seed, now);
    const workouts = history.workouts;
    const returnIndex = workouts.findIndex((workout, index) => index > 0 &&
      daysBetween(workouts[index - 1]!.startTime, workout.startTime, history.timeZone) > 56);
    expect(returnIndex).toBeGreaterThanOrEqual(3);
    expect(workouts.length - returnIndex).toBeGreaterThanOrEqual(2);
    expect(daysBetween(workouts.at(-1)!.startTime, now, history.timeZone)).toBeLessThan(7);
    const squat = (index: number) => topSet(workouts[index]!.sets.filter(
      set => set.exercise.templateId === "sample-squat",
    ))!;
    expect(squat(returnIndex).weightKg).toBeLessThanOrEqual(squat(returnIndex - 1).weightKg * 0.8);
  });

  test("new profile has some training but less than three sessions per lift", () => {
    const history = generateHistory("new", seed, now);
    expect(history.workouts).toHaveLength(2);
    const past = before(history.workouts, now);
    const templates = new Set(history.workouts.flatMap(workout => workout.sets)
      .filter(set => isEligibleExercise(set.exercise)).map(set => set.exercise.templateId));
    expect(templates.size).toBeGreaterThan(0);
    for (const templateId of templates) {
      expect(sessionsByTemplate(past, templateId)).toHaveLength(2);
    }
  });
});
