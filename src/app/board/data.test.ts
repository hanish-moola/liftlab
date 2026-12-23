import { expect, test } from "vitest";
import { fromKg } from "../../core/units";
import { boardHistory, boardLine } from "./data";

test("half lines ignore the revealed and later workouts and settle on working sets", () => {
  const history = boardHistory(11);
  const workout = history.at(-2)!;
  const changed = { ...workout, sets: workout.sets.map(set => ({ ...set, reps: 100 })) };
  for (const market of [["Squat", "volume"], ["Bench", "reps"], ["Session", "volume"]] as const) {
    const card = boardLine(history.slice(0, -2), workout, market)!;
    const revised = boardLine([...history.slice(0, -2), changed, history.at(-1)!], changed, market)!;
    expect(card.line % 1).toBe(0.5);
    expect(revised.line).toBe(card.line);
    expect(revised.actual).not.toBe(card.actual);
    expect(card.sets.every(set => set.type !== "warmup")).toBe(true);
    if (card.trial) {
      const volumes = history.slice(-10, -2).map(w => w.sets
        .filter(s => s.exercise.templateId === "sample-squat" && s.type !== "warmup")
        .reduce((total, s) => total + Math.round(fromKg(s.weightKg!, "lb")) * s.reps!, 0))
        .sort((a, b) => a - b);
      expect(card.line).toBe(Math.floor((volumes[3]! + volumes[4]!) / 2) + 0.5);
    }
    expect(card.actual).toBe(card.unit === "reps" ? Math.max(...card.sets.map(s => s.reps)) :
      card.sets.reduce((sum, s) => sum + Math.round(fromKg(s.weightKg, "lb")) * s.reps, 0));
  }
});
