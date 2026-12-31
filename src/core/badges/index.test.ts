import { expect, test } from "vitest";
import { DAY_MS } from "../config";
import { openStepUpLine } from "../lines/step-up";
import { resolveLine } from "../settle/resolve";
import type { Workout } from "../types";
import { habitBadges } from ".";

const lifterId = "lifter";
const monday = Date.parse("2026-01-05T00:00:00Z");
const muscleGroups = ["quadriceps", "glutes", "biceps", "upper_back", "abdominals", "chest", "shoulders"];

function workout(day: number, weightKg = 50, groups = muscleGroups): Workout {
  const startTime = monday + day * DAY_MS;
  return { id: String(day), lifterId, startTime, updatedAt: startTime, createdAt: startTime,
    sets: groups.map(primaryMuscle => ({
      id: primaryMuscle, type: "normal", weightKg, reps: 8, exercise: {
        templateId: primaryMuscle, primaryMuscle, title: "Exercise", type: "weight_reps",
      },
    })) };
}

const history = [0, 1, 7, 8, 14, 15, 21, 22].map(day => workout(day));
const context = { lifterId, timeZone: "UTC", now: monday + 60 * DAY_MS, history,
  goals: [{ lifterId, weekStart: monday, targetWorkouts: 2 }], lines: [], pauses: [] };

test("weekly habits use active local days and consecutive weeks with applicable goals", () => {
  expect(habitBadges(context)).toEqual({ streak: true, balanced: true, comeback: false, step: false });
  expect(habitBadges({ ...context, history: [...history.slice(2), workout(37), workout(38)] }).streak).toBe(false);
  expect(habitBadges({ ...context, goals: [] }).streak).toBe(false);
  expect(habitBadges({ ...context, pauses: [{ lifterId, start: monday, end: null }] }).balanced).toBe(false);
  expect(habitBadges({ ...context, history: [workout(0), workout(0.5)] }).balanced).toBe(false);
  expect(habitBadges({ ...context, history: [workout(0), workout(1, 50, muscleGroups.slice(1))] }).balanced).toBe(false);
  expect(habitBadges({ ...context, history: [workout(0), { ...workout(1), lifterId: "other" }] }).balanced).toBe(false);
});

test("a week below goal breaks a streak even when no weeks are missing", () => {
  const days = [0, 1, 7, 8, 14, 21, 22, 28, 29];
  expect(habitBadges({ ...context, history: days.map(day => workout(day)) }).streak).toBe(false);
});

test("timed core work counts toward Balanced Week, warm-ups do not", () => {
  const planks = (type: "warmup" | "normal") => history.slice(0, 2).map(w => ({
    ...w, sets: w.sets.map(s => s.id === "abdominals" ? {
      ...s, type, reps: null, weightKg: null, exercise: { ...s.exercise, type: "duration" as const },
    } : s),
  }));
  expect(habitBadges({ ...context, history: planks("normal") }).balanced).toBe(true);
  expect(habitBadges({ ...context, history: planks("warmup") }).balanced).toBe(false);
});

test("a comeback needs a gap and a measured return within the restart weight", () => {
  const returned = (day: number, kg: number) => habitBadges({ ...context,
    history: [workout(0), workout(1), workout(2), workout(day, kg)] }).comeback;
  expect(returned(29, 45)).toBe(false);
  expect(returned(30, 45)).toBe(true);
  expect(returned(30, 46)).toBe(false);
  expect(returned(60, 41)).toBe(false);
});

test("the Step-up badge follows the settled result, excluding excessive jumps", () => {
  const now = monday + DAY_MS * 23;
  const line = openStepUpLine({ ...context, id: "step", unit: "kg", now, exercise: history[0]!.sets[0]!.exercise });
  if (line.kind !== "line") throw new Error("Expected earned line");
  const step = (kg: number) => habitBadges({ ...context,
    lines: [resolveLine(line, [...history, workout(24, kg)], [], context.now)] }).step;
  expect(step(52)).toBe(true);
  expect(step(60)).toBe(false);
  expect(step(50)).toBe(false);
});
