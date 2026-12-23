import type { POINTS } from "./config";

/** Absolute instants are Unix milliseconds throughout core. */
export type Instant = number;
export type Unit = "kg" | "lb";
export type ExerciseType =
  | "weight_reps"
  | "reps_only"
  | "bodyweight_reps"
  | "bodyweight_assisted_reps"
  | "duration"
  | "weight_duration"
  | "distance_duration"
  | "short_distance_weight";

export interface Exercise {
  readonly templateId: string;
  readonly title: string;
  readonly type: ExerciseType;
  readonly primaryMuscle: string | null;
}

export type SetType = "normal" | "warmup" | "dropset" | "failure";

export interface WorkoutSet {
  /** Stable within the workout, for tracing a result back to its sets. */
  readonly id: string;
  readonly exercise: Exercise;
  readonly type: SetType;
  readonly weightKg: number | null;
  readonly reps: number | null;
}

export interface Workout {
  readonly id: string;
  readonly lifterId: string;
  readonly startTime: Instant;
  readonly createdAt: Instant;
  readonly updatedAt: Instant;
  readonly sets: readonly WorkoutSet[];
}

export type Side = "over" | "under";
export type Odds = Readonly<Record<Side, number>>;

interface NumberLine {
  /** Reps, volume in the opening unit, or workouts. */
  line: number;
  winningNumber: number;
}

type MarketTerms =
  | (NumberLine & {
      market: "lift";
      templateId: string;
      calledKg: number;
      /** Reps before bias correction, used for historical actual − estimate residuals. */
      estimate: number;
      p: null;
    })
  | (NumberLine & { market: "session"; p: null })
  | (NumberLine & { market: "exercise_volume"; templateId: string; p: null })
  | (NumberLine & { market: "week"; goal: number; p: number })
  | {
      market: "step_up";
      templateId: string;
      recentBestKg: number;
      maxAllowedKg: number;
      p: number;
    };

export type Market = MarketTerms["market"];
export type VoidReason =
  | "no_show"
  | "paused"
  | "workout_deleted"
  | "absence"
  | "weight_not_reached"
  | "excessive_jump";

/** Week can depend on multiple workouts. Set IDs are scoped to their workout. */
export interface Evidence {
  readonly workoutId: string;
  readonly setIds: readonly string[];
}

export type Outcome = {
  settledAt: Instant;
  workoutId: string | null;
  evidence: readonly Evidence[];
} & (
  | { status: "settled"; winner: Side; resultValue: number; voidReason: null }
  | { status: "void"; winner: null; resultValue: number | null; voidReason: VoidReason }
);

type Open = {
  status: "open";
  settledAt: null;
  workoutId: null;
  resultValue: null;
  voidReason: null;
};

/** Keep opening terms fixed even when the lifter changes preferences. */
export type Line = Readonly<{
  kind: "line";
  id: string;
  lifterId: string;
  unit: Unit;
  timeZone: string;
  ruleVersion: string;
  openedAt: Instant;
  /** Workout start may be unknown until sync. */
  locksAt: Instant | null;
  expiresAt: Instant;
  odds: Odds;
} & MarketTerms & (Open | Outcome)>;

export type NoLineReason =
  | "insufficient_history"
  | "no_goal"
  | "ineligible_exercise"
  | "weight_out_of_range"
  | "implied_reps_out_of_range"
  | "absence"
  | "spike"
  | "step_up_not_earned"
  | "paused"
  | "already_open";

export interface NoLine {
  kind: "no_line";
  market: Market;
  reason: NoLineReason;
  /** How many more sessions, workouts or full weeks the market needs. */
  missing?: number;
}

export type Stake = (typeof POINTS.stakes)[number];

/** Voids only the affected call, leaving the line open to settlement. */
export type CallVoidReason = "late_call";

export interface Call {
  id: string;
  lineId: string;
  callerId: string;
  crewId: string | null;
  side: Side;
  stake: Stake;
  placedAt: Instant;
}

export type LedgerReason =
  | "opening_balance"
  | "stake"
  | "payout"
  | "refund"
  | "reversal"
  | "top_up"
  | "season_reset"
  | "goal_bonus"
  | "ring"
  | "carried_forward";

export interface LedgerEntry {
  readonly idempotencyKey: string;
  readonly userId: string;
  /** Null selects the solo balance. */
  readonly crewId: string | null;
  readonly amount: number;
  readonly reason: LedgerReason;
  readonly callId: string | null;
  readonly createdAt: Instant;
}

export interface Pause {
  lifterId: string;
  start: Instant;
  end: Instant | null;
}

export interface Goal {
  lifterId: string;
  weekStart: Instant;
  targetWorkouts: number;
}

export interface RingLift {
  lifterId: string;
  templateId: string;
  addedAt: Instant;
  removedAt: Instant | null;
}
