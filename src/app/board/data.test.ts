import { expect, test } from "vitest";
import { replayHint } from "./liveLines";
import { fromKg } from "../../core/units";
import { boardHistory, boardLine, makeFriends, replayLines } from "./data";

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
    if (market[0] === "Squat") {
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

test("exercise volume requires eight prior sessions and respects a spike, but not an absence", () => {
  const history = boardHistory(11);
  const workout = history.at(-1)!;
  const market = ["Squat", "volume"] as const;
  const eight = history.slice(-9, -1);
  expect(boardLine(eight.slice(1), workout, market)).toBeNull();
  expect(boardLine(eight, workout, market)?.sets.every(set => set.exercise.templateId === "sample-squat")).toBe(true);
  const spike = eight.map(w => ({ ...w, startTime: workout.startTime - 1 }));
  expect(boardLine(spike, workout, market)).toBeNull();
  expect(boardLine(history.slice(0, 8), workout, market)).not.toBeNull();
  const missing = { ...workout, sets: workout.sets.filter(set => set.exercise.templateId !== "sample-squat") };
  expect(boardLine(history, missing, market)).toBeNull();
});

test("You can play a full scorecard and no workout supplies two reveals", () => {
  const [self, ...friends] = makeFriends();
  expect(self).toMatchObject({ name: "You", self: true });
  expect(self!.lines).toHaveLength(10);
  // The practice walkthrough exercises both a beaten and a missed mark.
  expect(new Set(self!.lines.map(line => line.winner))).toEqual(new Set(["over", "under"]));
  const lines = [self!, ...friends].flatMap(friend => friend.lines);
  expect(new Set(lines.map(line => line.id)).size).toBe(lines.length);
  for (const line of lines) {
    expect(line.winner).toBe(line.actual > line.line ? "over" : "under");
  }
});

test("connected Replay uses template IDs, local dates, eligible evidence and one card per workout", () => {
  const history = boardHistory(42).map(w => ({ ...w, sets: w.sets.map(s => ({
    ...s, exercise: { ...s.exercise, templateId: "custom-" + s.exercise.templateId, title: "Moon press" },
  })) }));
  const now = history.at(-1)!.startTime;
  const cards = replayLines(history, "kg", "UTC", now);
  const pounds = replayLines(history, "lb", "UTC", now);
  expect(pounds.map(c => c.id)).toEqual(cards.map(c => c.id));
  const shifted = replayLines(history, "kg", "UTC", now + 1);
  expect(shifted[1]!.title).not.toBe(cards[0]!.title);
  expect(shifted[1]!.id).not.toBe(cards[0]!.id);
  expect(cards).toHaveLength(10);
  expect(new Set(cards.map(c => c.id)).size).toBe(10);
  expect(cards.some(c => c.title.includes("Moon press"))).toBe(true);
  expect(cards.every(c => c.weightUnit === "kg" && c.sets.every(set => set.type !== "warmup"))).toBe(true);
  expect(replayHint(history.slice(0, 2), now)).toContain("2 more sessions");
  expect(replayLines(history.slice(0, 2), "kg", "UTC", now)).toEqual([]);
});
