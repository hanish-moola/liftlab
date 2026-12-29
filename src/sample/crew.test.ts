import { expect, test } from "vitest";
import { HALF_LINE, ODDS, POINTS, RUST, STEP_UP } from "../core/config";
import { reactions } from "../components/crew/reactions";
import { sampleCrew, sharingOptions } from "./crew";

test("an open line carries no picks until a call is locked for that line", () => {
  const before = sampleCrew(null);
  expect(before.line.kind).toBe("new");
  expect(before.line).not.toHaveProperty("others");
  expect(before.line).not.toHaveProperty("own");
  expect(before.line).not.toHaveProperty("replies");
  expect(before.line.value % 1).toBe(HALF_LINE);
  const netWin = POINTS.stakes[1] * (ODDS.even - 1);
  expect(before.balance).toBe(POINTS.start + netWin - POINTS.stakes[0]);
  expect(before.standings.filter(row => row.points > POINTS.start).map(row => row.name))
    .toEqual(before.settled.winners);

  for (const stake of POINTS.stakes) {
    const after = sampleCrew({ side: "under", stake });
    expect(after.line).toMatchObject({ kind: "called", own: "under", id: before.line.id });
    if (after.line.kind !== "called") throw new Error("Expected calls");
    expect(after.line.others.map(call => call.side)).toEqual(["over", "under"]);
    expect(after.balance).toBe(before.balance - stake);
    expect(after.standings.find(row => row.name === "You")?.points).toBe(after.balance);
    expect(after.standings.map(row => row.points)).toEqual(
      after.standings.map(row => row.points).sort((a, b) => b - a),
    );
    expect(after.called).toEqual(before.called);
  }
});

test("the crew gets only public summaries and no pause or void explanation", () => {
  const crew = sampleCrew(null);
  expect(crew.paused).toEqual([{ name: "Gym Moth" }]);
  expect(crew.voided).toEqual([{ name: "Rack Cat" }]);
  expect(crew.settled.value % 1).toBe(HALF_LINE);
  expect(crew.settled.winner).toBe(crew.settled.result > crew.settled.value ? "over" : "under");
  expect(crew.settled.winners.length).toBeGreaterThan(0);
  expect(JSON.stringify([crew, sharingOptions])).not.toMatch(
    /"evidence"|"sets"|"workouts"\s*:|history|notes|daysAway|voidReason|absence|workoutId|startTime/i,
  );
});

test("each market and the ring has its own preview with configured thresholds", () => {
  expect(sharingOptions.map(option => option.key).sort()).toEqual(
    ["exercise_volume", "lift", "ring", "session", "step_up", "week"],
  );
  const preview = (key: string) => sharingOptions.find(option => option.key === key)?.detail;
  expect(preview("step_up")).toContain(`${STEP_UP.winReps}+ reps`);
  expect(preview("ring")).toContain(`${RUST.fresh}`);
});

test("reactions are a fixed vocabulary with distinct short labels", () => {
  const labels = Object.values(reactions);
  expect(labels).toHaveLength(20);
  expect(new Set(labels).size).toBe(labels.length);
  for (const label of labels) {
    expect(label).not.toMatch(/body|weight|strong|weak|muscle|\b(bet|wager|cash|stake|odds|prize)s?\b/i);
  }
});
