import { expect, test } from "vitest";
import { generateHistory } from "../../sample/generate";
import { DAY_MS, DAYS_PER_WEEK, HALF_LINE, RECENT_SESSIONS, REPLAY, SESSION } from "../config";
import type { BacktestHistory } from "../lines/backtest";
import type { Workout, WorkoutSet } from "../types";
import { toKg } from "../units";
import { buildReplayPool, scoreReplay, selectReplay, type ReplayRound } from "./replay";

const start = Date.UTC(2026, 0, 5);
const unit = "lb";
const timeZone = "America/New_York";

function set(templateId: string, weight: number, reps: number, type: WorkoutSet["type"] = "normal"): WorkoutSet {
  return {
    id: templateId, type, weightKg: toKg(weight, unit), reps,
    exercise: { templateId, title: templateId, type: "weight_reps", primaryMuscle: null },
  };
}

function workout(week: number, ...sets: WorkoutSet[]): Workout {
  const startTime = start + week * DAYS_PER_WEEK * DAY_MS;
  return {
    id: String(week), lifterId: "sample", startTime, createdAt: startTime, updatedAt: startTime,
    sets: sets.map((item, index) => ({ ...item, id: String(index) })),
  };
}

function history(workouts: readonly Workout[]): BacktestHistory {
  return { lifterId: "sample", workouts, unit, timeZone, weeklyGoal: null,
    asOf: Math.max(start, ...workouts.map(w => w.startTime)) };
}

const prior = Array.from({ length: RECENT_SESSIONS }, (_, i) =>
  workout(i, set("Press", 100, 7 + i), set("Press", 80, 15), set("Press", 150, 1, "warmup")));
const target = workout(prior.length, set("Press", 100, 9), set("Press", 110, 6),
  set("Press", 90, 15), set("Press", 120, 16, "warmup"), set("Row", 100, 12));

test("Lift shows previous top sets and reveals only sets that reached the historical call", () => {
  const voidLift = workout(prior.length + 1, set("Press", 90, 12));
  const pool = buildReplayPool(history([...prior, target, voidLift]));
  const batch = selectReplay(pool, 42);
  expect(batch.count).toBe(1);
  const round = batch.rounds[0]!;
  expect(round.id).toBe(target.id);
  expect(round.card).toEqual({
    market: "lift", startTime: target.startTime, timeZone, unit, templateId: "Press", exerciseTitle: "Press",
    calledWeight: 100, line: 8 + HALF_LINE, winningNumber: 9,
    recentForm: prior.map(({ startTime }, i) => ({ startTime, weight: 100, reps: 7 + i })).reverse(),
  });
  expect(round.reveal).toEqual({
    winner: "over", resultValue: 9, sets: [
      { exerciseTitle: "Press", weight: 100, reps: 9 },
      { exerciseTitle: "Press", weight: 110, reps: 6 },
    ],
  });
});

const volumes = Array.from({ length: SESSION.historyWorkouts }, (_, i) =>
  workout(i, set("Lift " + i, 100, 5 + i)));
const warmup = workout(volumes.length, set("Skip", 200, 12, "warmup"));
const session = workout(volumes.length + 1, set("Press", 100, 5), set("Row", 50, 6, "dropset"),
  set("Row", 75, 8, "warmup"));

test("Session skips empty workouts and traces volume in the opening unit", () => {
  const { rounds } = selectReplay(buildReplayPool(history([...volumes, warmup, session])), 42);
  expect(rounds).toHaveLength(1);
  expect(rounds[0]!.card).toEqual({
    market: "session", unit, timeZone, startTime: session.startTime, line: 850 + HALF_LINE, winningNumber: 851,
    recentForm: volumes.map(({ startTime }, i) => ({ startTime, volume: (5 + i) * 100 }))
      .reverse().slice(0, REPLAY.recentForm),
  });
  expect(rounds[0]!.reveal).toEqual({
    winner: "under", resultValue: 800, sets: [
      { exerciseTitle: "Press", weight: 100, reps: 5 },
      { exerciseTitle: "Row", weight: 50, reps: 6 },
    ],
  });
});

test("Session removes accumulated conversion noise from results and form but keeps fractional volume", () => {
  const sets = Array.from({ length: 64 }, () => set("Press", 100, 7));
  const workouts = Array.from({ length: SESSION.historyWorkouts + 1 }, (_, i) => workout(i, ...sets));
  const fractional = workout(workouts.length, set("Row", 100.25, 1));
  const pool = buildReplayPool(history([...workouts, fractional]));
  const round = pool.get(workouts.at(-1)!.id)!.find(r => r.card.market === "session")!;
  expect(round.reveal.resultValue).toBe(44_800);
  expect(round.card.recentForm[0]).toMatchObject({ volume: 44_800 });
  expect(pool.get(fractional.id)![0]!.reveal.resultValue).toBe(100.25);
});

test.each([
  { market: "lift", past: prior, current: target },
  { market: "session", past: [...volumes, warmup], current: session },
])("RT1: $market card ignores edits at and after opening, including exercise renames", ({ market, past, current }) => {
  const simultaneous = { ...current, id: "same-time" };
  const later = workout(past.length + 1, ...current.sets);
  const workouts = [...past, simultaneous, current, later];
  const edited = workouts.map(w => w.startTime < current.startTime ? w : {
    ...w, sets: w.sets.map(s => ({
      ...s, exercise: { ...s.exercise, title: "Future" }, weightKg: toKg(130, unit), reps: 2,
    })),
  });
  const original = buildReplayPool(history(workouts)).get(current.id)![0]!;
  const changed = buildReplayPool(history(edited.reverse())).get(current.id)![0]!;
  expect(original.card.market).toBe(market);
  expect(changed.card).toEqual(original.card);
  expect(changed.reveal).not.toEqual(original.reveal);
});

function checkMix(rounds: readonly ReplayRound[]) {
  const counts = new Map<string, number>();
  for (const { card } of rounds) {
    expect(["lift", "session"]).toContain(card.market);
    expect(card.recentForm).toHaveLength(REPLAY.recentForm);
    if (card.market === "lift") {
      const count = (counts.get(card.templateId) ?? 0) + 1;
      expect(count).toBeLessThanOrEqual(REPLAY.maxPerExercise);
      counts.set(card.templateId, count);
    }
  }
  for (const market of ["lift", "session"]) {
    expect(rounds.filter(round => round.card.market === market).length).toBeLessThanOrEqual(REPLAY.maxPerMarket);
  }
}

test("steady gives fresh, mixed batches until every eligible workout has appeared once", () => {
  const pool = buildReplayPool(generateHistory("steady"));
  expect(pool.size).toBeGreaterThanOrEqual(30);
  const seen = new Set<string>();
  const winners = new Set<string>();
  while (seen.size < pool.size) {
    const batch = selectReplay(pool, 123, seen);
    expect(batch.count).toBe(Math.min(REPLAY.roundCount, pool.size - seen.size));
    expect(batch.rounds).toHaveLength(batch.count);
    if (batch.count === REPLAY.roundCount) checkMix(batch.rounds);
    for (const round of batch.rounds) {
      expect(seen.has(round.id)).toBe(false);
      seen.add(round.id);
      winners.add(round.reveal.winner);
    }
  }
  expect(winners).toEqual(new Set(["over", "under"]));
  expect(selectReplay(pool, 123, seen)).toEqual({ count: 0, rounds: [] });
}, 60_000);

function mixedPool() {
  const workouts = Array.from({ length: SESSION.historyWorkouts + REPLAY.roundCount }, (_, i) =>
    workout(i, set("Press", 100, 7), set("Row", 50, 7)));
  return buildReplayPool(history(workouts));
}

test("oldest-first cards never show the answer to a later round in the batch", () => {
  const pool = mixedPool();
  for (let seed = 0; seed < 100; seed++) {
    const { rounds } = selectReplay(pool, seed);
    const starts = rounds.map(r => r.card.startTime);
    expect(starts).toEqual([...starts].sort((a, b) => a - b));
    rounds.forEach(({ card }, i) => {
      const later = starts.slice(i + 1);
      expect(card.recentForm.some(entry => later.includes(entry.startTime))).toBe(false);
    });
  }
});

test("another batch defers starts shown in previous form until fresh choices run out", () => {
  const pool = mixedPool();
  const [lastId, options] = [...pool].at(-1)!;
  const exposed = new Set(options.flatMap(r => r.card.recentForm.map(entry => entry.startTime)));
  for (let seed = 0; seed < 32; seed++) {
    const { rounds } = selectReplay(pool, seed, [lastId]);
    expect(rounds).toHaveLength(REPLAY.roundCount);
    checkMix(rounds);
    expect(rounds.some(r => exposed.has(r.card.startTime))).toBe(false);
    const rest = selectReplay(pool, seed, [lastId, ...rounds.map(r => r.id)]);
    expect(rest.count).toBe(pool.size - rounds.length - 1);
    expect(rest.rounds.some(r => exposed.has(r.card.startTime))).toBe(true);
  }
});

test("selection depends on seed and available lines, never winners or result values", () => {
  const pool = mixedPool();
  const changed = new Map([...pool].map(([id, options]) => [id, options.map(r => ({
    ...r, reveal: { winner: "over" as const, resultValue: 99, sets: [] },
  }))]));
  const first = selectReplay(pool, 7);
  expect(selectReplay(pool, 7)).toEqual(first);
  expect(selectReplay(pool, 8)).not.toEqual(first);
  expect(selectReplay(changed, 7).rounds.map(r => r.card)).toEqual(first.rounds.map(r => r.card));
  expect(() => selectReplay(pool, NaN)).toThrow(RangeError);
});

test("scarce alternatives stay available even when a flexible workout is picked first", () => {
  const entries = [...mixedPool()].slice(-REPLAY.roundCount);
  // Only the first Lift workouts can supply Row. The last workouts must supply Session.
  const scarce = new Map(entries.map(([id, options], i) => [id, options.filter(({ card }) =>
    i >= REPLAY.maxPerMarket ? card.market === "session" :
      card.market === "lift" && (card.templateId === "Press" || i < REPLAY.maxPerMarket - REPLAY.maxPerExercise),
  )]));
  for (let seed = 0; seed < 32; seed++) {
    const { rounds } = selectReplay(scarce, seed);
    expect(rounds).toHaveLength(REPLAY.roundCount);
    checkMix(rounds);
  }
});

test("one available exercise still fills a short batch, without counting stale duplicates", () => {
  const workouts = Array.from({ length: SESSION.historyWorkouts }, (_, i) => workout(i, set("Press", 100, 7)));
  const stale = { ...workouts.at(-1)!, updatedAt: start, sets: [set("Press", 50, 1)] };
  const pool = buildReplayPool({ ...history([...workouts, stale]), unit: "kg" });
  const { rounds, count } = selectReplay(pool, 0);
  expect(count).toBe(workouts.length - RECENT_SESSIONS);
  expect(rounds).toHaveLength(count);
  expect(rounds.every(r => r.card.market === "lift" && r.card.calledWeight === toKg(100, unit))).toBe(true);
  expect(selectReplay(buildReplayPool(history(prior)), 0)).toEqual({ count: 0, rounds: [] });
});

test("each call scores once against the line-maker, including under calls", () => {
  const rounds = [buildReplayPool(history([...prior, target])).get(target.id)![0]!,
    buildReplayPool(history([...volumes, warmup, session])).get(session.id)![0]!];
  expect(scoreReplay(rounds, ["over", "under"])).toEqual({ player: 2, lineMaker: 0, verdict: "won" });
  expect(scoreReplay(rounds, ["under", "over"])).toEqual({ player: 0, lineMaker: 2, verdict: "lost" });
  expect(scoreReplay(rounds, ["under", "under"])).toEqual({ player: 1, lineMaker: 1, verdict: "draw" });
  expect(scoreReplay(rounds, ["over"])).toEqual({ player: 1, lineMaker: 0, verdict: "won" });
  expect(() => scoreReplay(rounds, ["over", "under", "over"])).toThrow(RangeError);
});
