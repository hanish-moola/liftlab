import { REPLAY } from "../../core/config";
import { before, sessionsByTemplate, weightedSets } from "../../core/history";
import { historicalCalledKg, openLiftLine } from "../../core/lines/lift";
import { openSessionLine } from "../../core/lines/session";
import { openExerciseVolumeLine } from "../../core/lines/volume";
import { resolveWorkout } from "../../core/settle/resolve";
import type { Workout } from "../../core/types";
import { fromKg, toKg } from "../../core/units";
import { generateHistory } from "../../sample/generate";

export const categories = ["All", "Squat", "Bench", "Deadlift", "Session"] as const;
type Category = Exclude<typeof categories[number], "All">;
type Market = readonly [Category, "volume"] | readonly [Exclude<Category, "Session">, "reps"];

const schedule: Market[] = [
  ["Squat", "volume"], ["Bench", "reps"], ["Session", "volume"],
  ["Deadlift", "volume"], ["Squat", "reps"], ["Bench", "volume"], ["Deadlift", "reps"],
];

const roster = [
  { name: "You", wins: 0, losses: 0, count: REPLAY.roundCount, seed: 42, offset: 0, color: "#c3ff52" },
  { name: "Maya Chen", wins: 7, losses: 4, count: 7, seed: 11, offset: 0, color: "#b29aff" },
  { name: "Jordan Ellis", wins: 3, losses: 6, count: 5, seed: 34, offset: 16, color: "#ff9d73" },
  { name: "Nico Reyes", wins: 5, losses: 5, count: 6, seed: 23, offset: 32, color: "#6ce3d3" },
  { name: "Zoe Brooks", wins: 8, losses: 3, count: 4, seed: 26, offset: 48, color: "#ff95c6" },
  { name: "Kai Patel", wins: 4, losses: 7, count: 7, seed: 52, offset: 64, color: "#84bcff" },
  { name: "Sam Taylor", wins: 6, losses: 2, count: 5, seed: 73, offset: 80, color: "#ffcf70" },
];

// The generator has no deadlift. Give its third weighted lift a fictional
// deadlift load throughout history, retaining the seeded reps and progression.
export function boardHistory(seed: number): Workout[] {
  return generateHistory("steady", seed).workouts.map(workout => ({
    ...workout,
    sets: workout.sets.map(set => set.exercise.templateId !== "sample-raise" ? set : {
      ...set,
      exercise: { ...set.exercise, templateId: "sample-deadlift", title: "Deadlift", primaryMuscle: "glutes" },
      weightKg: set.weightKg! + toKg(set.type === "warmup" ? 125 : 250, "lb"),
    }),
  }));
}

const timeZone = "America/New_York";
const date = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone });

export function boardLine(history: readonly Workout[], workout: Workout, [category, metric]: Market) {
  const { id, lifterId, startTime: openedAt } = workout;
  const past = before(history, openedAt);
  const opening = { id, lifterId, openedAt, timeZone, unit: "lb" as const };
  const common = { id, category, date: date.format(openedAt), unit: metric === "reps" ? "reps" : "lb" };
  const templateId = `sample-${category.toLowerCase()}`;

  function open() {
    if (category === "Session") return openSessionLine(past, opening);
    const exercise = sessionsByTemplate(past, templateId)[0]?.sets[0]?.exercise;
    if (!exercise) return null;
    if (metric === "volume") return openExerciseVolumeLine(past, { ...opening, exercise });
    const calledKg = historicalCalledKg(past, exercise, openedAt);
    if (calledKg === null) return null;
    return openLiftLine({ ...opening, history: past, exercise, calledKg });
  }

  const line = open();
  if (line?.kind !== "line") return null;
  const outcome = resolveWorkout(line, workout, past, openedAt);
  if (outcome?.status !== "settled") return null;
  const ids = outcome.evidence[0]!.setIds;
  return {
    ...common, line: line.line, winner: outcome.winner, actual: Math.round(outcome.resultValue),
    title: line.market === "session" ? "Session total volume" :
      line.market === "exercise_volume" ? `${category} volume` :
      `${category} at ${Math.round(fromKg(line.calledKg, "lb"))} lb: reps`,
    sets: weightedSets(workout.sets).filter(set => ids.includes(set.id)),
  };
}

export function makeFriends() {
  return roster.map(({ count, seed, offset, ...friend }) => {
    const history = boardHistory(seed);
    // Each reveal gets its own workout so it can't expose another card's sets.
    const lines = Array.from({ length: count }, (_, index) =>
      boardLine(history, history.at(-1 - offset - index)!, schedule[index % schedule.length]!),
    ).filter(line => line !== null);
    return { ...friend, self: friend.name === "You", id: `friend-${seed}`, lines };
  });
}

export type Friend = ReturnType<typeof makeFriends>[number];
export type BoardLine = Friend["lines"][number];
