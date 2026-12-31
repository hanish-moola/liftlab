import { REPLAY } from "../config";
import { before, sessionsByTemplate, topSet, volume, weightedSets, type PastHistory } from "../history";
import { backtest, type BacktestHistory } from "../lines/backtest";
import { orderedWorkouts } from "../settle/resolve";
import type { Instant, Line, Side, Unit } from "../types";
import { fromKg } from "../units";

/** All weights and volumes use the opening unit. Recent form is newest first. */
export type ReplayCard = Readonly<{
  startTime: Instant;
  timeZone: string;
  unit: Unit;
  line: number;
  winningNumber: number;
} & (
  | {
      market: "lift";
      templateId: string;
      exerciseTitle: string;
      calledWeight: number;
      recentForm: readonly { startTime: Instant; weight: number; reps: number }[];
    }
  | {
      market: "session";
      recentForm: readonly { startTime: Instant; volume: number }[];
    }
)>;

export interface ReplayReveal {
  readonly winner: Side;
  readonly resultValue: number;
  readonly sets: readonly { exerciseTitle: string; weight: number; reps: number }[];
}

export interface ReplayRound {
  /** All alternatives for the same workout share this ID. */
  readonly id: string;
  readonly card: ReplayCard;
  readonly reveal: ReplayReveal;
}

export type ReplayPool = ReadonlyMap<string, readonly ReplayRound[]>;

export interface ReplayBatch {
  readonly rounds: readonly ReplayRound[];
  readonly count: number;
}

export interface ReplayScore {
  readonly player: number;
  readonly lineMaker: number;
  readonly verdict: "won" | "lost" | "draw";
}

type ReplayLine = Extract<Line, { status: "open"; market: "lift" | "session" }>;

// Allow for accumulated error when summing sets, preserving fractional loads.
function displayValue(value: number, terms = 1): number {
  const whole = Math.round(value);
  return Math.abs(value - whole) <= Number.EPSILON * value * terms ? whole : value;
}

function makeCard(line: ReplayLine, past: PastHistory): ReplayCard {
  const { openedAt: startTime, timeZone, unit, winningNumber } = line;
  const common = { startTime, timeZone, unit, line: line.line, winningNumber };
  if (line.market === "session") {
    const recentForm = [];
    for (const workout of past) {
      const value = displayValue(volume(workout.sets, unit), workout.sets.length);
      if (value > 0) recentForm.push({ startTime: workout.startTime, volume: value });
      if (recentForm.length === REPLAY.recentForm) break;
    }
    return { ...common, market: "session", recentForm };
  }

  // An open Lift guarantees recent top sets. Even the title must predate opening.
  const tops = [];
  for (const session of sessionsByTemplate(past, line.templateId)) {
    const top = topSet(session.sets);
    if (top) tops.push({ startTime: session.startTime, top });
    if (tops.length === REPLAY.recentForm) break;
  }
  return {
    ...common, market: "lift", templateId: line.templateId, exerciseTitle: tops[0]!.top.exercise.title,
    calledWeight: displayValue(fromKg(line.calledKg, unit)),
    recentForm: tops.map(({ startTime, top }) => ({
      startTime, weight: displayValue(fromKg(top.weightKg, unit)), reps: top.reps,
    })),
  };
}

/** Backtest once per history. Pool size counts playable workouts, including each only once. */
export function buildReplayPool(history: BacktestHistory): ReplayPool {
  const { rounds } = backtest({ ...history, weeklyGoal: null });
  const workouts = orderedWorkouts(history.workouts, history.lifterId);
  const byId = new Map(workouts.map(workout => [workout.id, workout]));
  const pool = new Map<string, ReplayRound[]>();
  for (const { line, outcome } of rounds) {
    if (line.market !== "lift" && line.market !== "session") continue;
    if (outcome.status !== "settled" || outcome.workoutId === null) continue;

    const id = outcome.workoutId;
    const card = makeCard(line, before(workouts, line.openedAt));
    // Lift and Session each settle on one workout. Only show the resolver's evidence.
    const evidence = new Set(outcome.evidence[0]!.setIds);
    const sets = weightedSets(byId.get(id)!.sets).filter(set => evidence.has(set.id)).map(set => ({
      exerciseTitle: set.exercise.title, weight: displayValue(fromKg(set.weightKg, line.unit)), reps: set.reps,
    }));
    const reveal = { winner: outcome.winner, resultValue: displayValue(outcome.resultValue, sets.length), sets };
    const options = pool.get(id) ?? [];
    options.push({ id, card, reveal });
    pool.set(id, options);
  }
  return pool;
}

/** Local 32-bit generator and Fisher-Yates shuffle. Never reorder the caller's pool. */
function seededShuffle(seed: number) {
  if (!Number.isSafeInteger(seed)) throw new RangeError("Expected an integer Replay seed");
  let state = seed >>> 0;
  return function shuffle<T>(items: Iterable<T>): T[] {
    const result = Array.from(items);
    for (let i = result.length - 1; i > 0; i--) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      const j = Math.floor((state / 0x100000000) * (i + 1));
      [result[i], result[j]] = [result[j]!, result[i]!];
    }
    return result;
  };
}

// Each Lift template has its own limit. Session has a single shared limit.
function group({ card }: ReplayRound): string | null {
  return card.market === "session" ? null : card.templateId;
}

/** Pass the accumulated round IDs from earlier batches to exclude all their alternatives. */
export function selectReplay(pool: ReplayPool, seed: number, seenIds: Iterable<string> = []): ReplayBatch {
  const shuffle = seededShuffle(seed);
  const seen = new Set(seenIds);
  // IDs identify workouts, so conservatively include form from every possible card.
  const exposed = new Set<Instant>();
  for (const id of seen) {
    for (const { card } of pool.get(id) ?? []) {
      for (const entry of card.recentForm) exposed.add(entry.startTime);
    }
  }

  // Keep seeded order within each group. Exposed starts can still fill gaps in the mix.
  const choices = new Map<string, ReplayRound[]>();
  const deferred = new Map<string, ReplayRound[]>();
  for (const [id, options] of shuffle(pool)) {
    if (seen.has(id) || !options.length) continue;
    const group = exposed.has(options[0]!.card.startTime) ? deferred : choices;
    group.set(id, shuffle(options));
  }
  for (const [id, options] of deferred) choices.set(id, options);
  const count = Math.min(REPLAY.roundCount, choices.size);
  const chosen = new Map<string, ReplayRound>();

  // Reserve enough Session slots to cap Lift. Reassignments below can move
  // a Session to another workout, but never reduce the number reserved.
  for (const [id, options] of choices) {
    if (chosen.size >= count - REPLAY.maxPerMarket) break;
    const session = options.find(round => round.card.market === "session");
    if (session) chosen.set(id, session);
  }

  // If a group is full, try moving one occupant to another group. This finds
  // a valid mix even when the only flexible workouts were picked first.
  function place(id: string, visited: Set<string | null>): boolean {
    for (const option of choices.get(id)!) {
      const key = group(option);
      if (visited.has(key)) continue;
      visited.add(key);
      const limit = key === null ? REPLAY.maxPerMarket : REPLAY.maxPerExercise;
      const occupants = [...chosen.values()].filter(round => group(round) === key);
      if (occupants.length < limit || occupants.some(round => place(round.id, visited))) {
        chosen.set(id, option);
        return true;
      }
    }
    return false;
  }

  for (const id of choices.keys()) {
    if (chosen.size === count) break;
    if (!chosen.has(id)) place(id, new Set());
  }
  // Exhausted the capped mix. A sparse history still gets all available rounds.
  for (const [id, options] of choices) {
    if (chosen.size === count) break;
    if (!chosen.has(id)) chosen.set(id, options[0]!);
  }
  // Recent form may refer to another selected workout. Play that workout first.
  const rounds = [...chosen.values()].sort((a, b) => a.card.startTime - b.card.startTime);
  return { rounds, count };
}

/** Calls follow card order. A prefix gives the running score. */
export function scoreReplay(rounds: readonly ReplayRound[], calls: readonly Side[]): ReplayScore {
  if (calls.length > rounds.length) throw new RangeError("More calls than Replay rounds");
  const player = calls.filter((call, i) => call === rounds[i]!.reveal.winner).length;
  const lineMaker = calls.length - player;
  return { player, lineMaker, verdict: player > lineMaker ? "won" : player < lineMaker ? "lost" : "draw" };
}
