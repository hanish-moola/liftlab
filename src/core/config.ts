/** Bump when the rules for a newly opened line change. */
export const RULE_VERSION = "v5";
// Exercise volume first opens under v6. Existing markets retain their v5 terms.
export const EXERCISE_VOLUME_RULE_VERSION = "v6";

export const KG_PER_LB = 0.45359237;
export const WEIGHT_TOLERANCE_KG = 0.1;
export const DAY_MS = 24 * 60 * 60 * 1000;
export const DAYS_PER_WEEK = 7;

// Lift, Step-up and the restart baseline use the same recent sessions.
export const RECENT_SESSIONS = 3;
export const HALF_LINE = 0.5;

export const LIFT = {
  minWeightRatio: 0.95,
  maxWeightRatio: 1,
  epleyDivisor: 30,
  minImpliedReps: 1,
  maxImpliedReps: 20,
  impliedShare: 0.5,
  biasMinimum: 10,
  biasWindow: 40,
  minLine: 1.5,
} as const;

export const SESSION = { historyWorkouts: 8 } as const;

export const REPLAY = {
  roundCount: 10,
  maxPerExercise: 4,
  maxPerMarket: 6,
  recentForm: RECENT_SESSIONS,
} as const;

export const WEEK = {
  historyWeeks: 6,
  goalCapOffset: HALF_LINE,
  minGoal: 2,
  maxGoal: 5,
  goalBonus: 10,
  goalBonusesPerWeek: 1,
  // ISO weekday. Open at the start of this day and lock by its end.
  openingDay: 1,
} as const;

export const STEP_UP = {
  requiredSessions: 2,
  qualifyingReps: 8,
  winReps: 5,
  maxJumpMultiplier: 1.1,
  minJumpAllowance: { lb: 5, kg: 2.5 },
} as const;

export const ODDS = {
  priorTries: 10,
  stepUpPriorHits: 2.5,
  weekPriorHits: 5,
  even: 2,
  increment: 0.1,
  min: 1.2,
  weekMax: 6,
  stepUpMax: 3,
} as const;

export const FAIRNESS = { liftMinOverRate: 0.35, minOverRate: 0.45, maxOverRate: 0.55 } as const;

// Backtests accept modern, whole Unix millisecond timestamps.
export const BACKTEST = {
  earliestTimestamp: Date.UTC(2000, 0, 1),
  timestampLimit: Date.UTC(2100, 0, 1),
} as const;

export const GUARDRAILS = {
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
} as const;

export const RUST = {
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
} as const;

export const CALLS = {
  openLinesPerMarketOrLift: 1,
  perPersonPerLine: 1,
  noShowMs: 7 * DAY_MS,
  editWindowMs: DAY_MS,
} as const;

export const POINTS = {
  start: 1_000,
  stakes: [10, 50, 100],
  topUpTo: 100,
  topUpDay: 1, // ISO Monday
  crewSeasonMonths: 1,
} as const;

export const HEVY_MIN_AGE = 16;
