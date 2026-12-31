import { DAY_MS, GUARDRAILS, STEP_UP } from "../core/config";
import { isEligibleExercise } from "../core/history";
import { dayBounds, daysBetween } from "../core/time";
import type { Exercise, Instant, Unit, Workout, WorkoutSet } from "../core/types";
import { toKg } from "../core/units";
import { SAMPLE_PROFILES, type SampleProfileId } from "./profiles";

export interface SampleWorkout extends Workout {
  readonly isSample: true;
}

export interface SampleHistory {
  readonly isSample: true;
  readonly profileId: SampleProfileId;
  readonly lifterId: string;
  readonly displayName: string;
  readonly unit: Unit;
  readonly timeZone: string;
  readonly weeklyGoal: number;
  readonly seed: number;
  readonly asOf: Instant;
  /** Chronological order, oldest first. */
  readonly workouts: readonly SampleWorkout[];
}

export const DEFAULT_SAMPLE_DATE = Date.UTC(2026, 11, 22, 12);
const DEFAULT_SAMPLE_SEED = 42;

interface SampleLift {
  readonly exercise: Exercise;
  readonly baseWeight: Readonly<Record<Unit, number>> | null;
  readonly progressionSteps: number;
}

// All weights, exercise IDs and session patterns are invented fixture data.
const LIFTS: readonly SampleLift[] = [
  {
    exercise: { templateId: "sample-squat", title: "Squat", type: "weight_reps", primaryMuscle: "quadriceps" },
    baseWeight: { lb: 185, kg: 85 },
    progressionSteps: 6,
  },
  {
    exercise: { templateId: "sample-bench", title: "Bench press", type: "weight_reps", primaryMuscle: "chest" },
    baseWeight: { lb: 95, kg: 45 },
    progressionSteps: 6,
  },
  {
    exercise: { templateId: "sample-raise", title: "Lateral raise", type: "weight_reps", primaryMuscle: "shoulders" },
    baseWeight: { lb: 10, kg: 5 },
    progressionSteps: 1,
  },
  {
    exercise: { templateId: "sample-push-up", title: "Push-up", type: "bodyweight_reps", primaryMuscle: "chest" },
    baseWeight: null,
    progressionSteps: 0,
  },
  {
    exercise: {
      templateId: "sample-assisted-pull-up", title: "Assisted pull-up",
      type: "bodyweight_assisted_reps", primaryMuscle: "lats",
    },
    baseWeight: { lb: 40, kg: 20 },
    progressionSteps: 0,
  },
];

/** Local 32-bit linear congruential generator. No clock or global randomness. */
function seededRandom(seed: number, profileId: SampleProfileId): () => number {
  if (!Number.isSafeInteger(seed)) throw new RangeError("Expected an integer sample seed");
  let state = seed >>> 0;
  // Mix in the profile ID so accounts do not all start with the same rep sequence.
  for (const character of profileId) {
    state = Math.imul(state ^ character.charCodeAt(0), 16777619) >>> 0;
  }
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function workoutSets(unit: Unit, index: number, loadRatio: number, random: () => number): WorkoutSet[] {
  const sets: WorkoutSet[] = [];
  const increment = STEP_UP.minJumpAllowance[unit];

  for (const { exercise, baseWeight, progressionSteps } of LIFTS) {
    const addSet = (type: WorkoutSet["type"], weight: number | null, reps: number) => {
      sets.push({
        id: `set-${sets.length + 1}`,
        exercise: { ...exercise },
        type,
        weightKg: weight === null ? null : toKg(weight, unit),
        reps,
      });
    };

    if (isEligibleExercise(exercise) && baseWeight !== null) {
      // Slowly change the invented loads so histories contain step-ups as well
      // as sessions at the same weight. Reps vary independently of the load.
      const steps = Math.min(Math.floor(index / 16), progressionSteps);
      const load = (baseWeight[unit] + steps * increment) * loadRatio;
      // Round down to an available weight after a break.
      const weight = Math.max(increment, Math.floor(load / increment) * increment);
      addSet("warmup", weight / 2, 10);
      for (let set = 0; set < 3; set++) {
        addSet("normal", weight, 5 + Math.floor(random() * 8));
      }
    } else {
      for (let set = 0; set < 2; set++) {
        addSet("normal", baseWeight?.[unit] ?? null, 6 + Math.floor(random() * 6));
      }
    }
  }
  return sets;
}

/**
 * Generate one fictional account. The seed varies the logged reps, and `now`
 * anchors the schedule in the profile's time zone. Defaults are reproducible.
 */
export function generateHistory(
  profileId: SampleProfileId,
  seed = DEFAULT_SAMPLE_SEED,
  now: Instant = DEFAULT_SAMPLE_DATE,
): SampleHistory {
  const { daysAgo, displayName, unit, timeZone, weeklyGoal } = SAMPLE_PROFILES[profileId];
  const lifterId = `sample-${profileId}-${seed}`;
  const random = seededRandom(seed, profileId);
  const workouts: SampleWorkout[] = [];
  let loadRatio = 1;

  for (const offset of [...daysAgo].sort((a, b) => b - a)) {
    const { start } = dayBounds(now, timeZone, -offset);
    const startTime = start + DAY_MS / 2;
    const previous = workouts.at(-1);
    if (previous) {
      const daysAway = daysBetween(previous.startTime, startTime, timeZone);
      if (daysAway >= GUARDRAILS.absenceDays) {
        loadRatio *= daysAway > GUARDRAILS.restartThroughDays
          ? GUARDRAILS.longRestartRatio
          : GUARDRAILS.restartRatio;
      }
    }
    workouts.push({
      id: `${lifterId}-${startTime}`,
      lifterId,
      isSample: true,
      startTime,
      createdAt: startTime,
      updatedAt: startTime,
      sets: workoutSets(unit, workouts.length, loadRatio, random),
    });
  }

  return { isSample: true, profileId, lifterId, displayName, unit, timeZone, weeklyGoal, seed, asOf: now, workouts };
}

/** Generate every fictional account for backtests or profile selection. */
export function generateSampleHistories(seed = DEFAULT_SAMPLE_SEED, now: Instant = DEFAULT_SAMPLE_DATE): SampleHistory[] {
  return (Object.keys(SAMPLE_PROFILES) as SampleProfileId[]).map(profileId => generateHistory(profileId, seed, now));
}
