import { expect, test } from "vitest";
import { DAY_MS, HALF_LINE, ODDS, POINTS, RUST, STEP_UP } from "../../core/config";
import { toKg } from "../../core/units";
import { card, circleWins, feed, preview, type CrewView, type Member } from "./live";

const lift: NonNullable<Member["lines"]>[number] = {
  id: "press", market: "lift", exercise: "Moon press", unit: "lb", calledKg: toKg(95, "lb"),
  line: 7 + HALF_LINE, odds: { over: ODDS.even, under: ODDS.even }, status: "open",
  scheduledExpiryMs: DAY_MS, winner: null, resultValue: null, calls: [], replies: [],
};

test("scheduled expiry drives the countdown even if calls close early", () => {
  const now = DAY_MS - 90_000;
  expect(card(lift, "Pluto Puff", true, now)).toMatchObject({
    kind: "new", timeLeft: "2m left", self: true, title: "Lift · Moon press at 95 lb",
  });
  expect(card({ ...lift, status: "closed" }, "Pluto Puff", false, now))
    .toMatchObject({ kind: "closed", timeLeft: "2m left" });
  expect(card(lift, "Pluto Puff", false, DAY_MS)).toMatchObject({ kind: "closed", timeLeft: "Time up" });
});

test("a Week line keeps the week's time left apart from when calls lock", () => {
  const week = { ...lift, market: "week" as const, exercise: null, calledKg: null, scheduledExpiryMs: 7 * DAY_MS };
  const open = "Calls lock by end of Monday · Week has 144h 0m left";
  expect(card(week, "Pluto Puff", false, DAY_MS)).toMatchObject({ kind: "new", timeLeft: open });
  expect(preview(week, DAY_MS)).toContain(open);
  const closed = { ...week, status: "closed" as const };
  expect(card(closed, "Pluto Puff", false, DAY_MS)).toMatchObject({ kind: "closed", timeLeft: "Week has 144h 0m left" });
  expect(preview(closed, DAY_MS)).toMatch(/Calls closed · Week has 144h 0m left$/);
  expect(card(week, "Pluto Puff", false, 7 * DAY_MS)).toMatchObject({ kind: "closed", timeLeft: "Time up" });
});

test("only a participating viewer sees winners, and a void call never wins", () => {
  const settled = {
    ...lift, status: "settled", winner: "over", resultValue: 8, scheduledExpiryMs: null,
    calls: [{ name: "Mica Kite", side: "over", result: "win", self: false }],
  } as const;
  const line = { ...settled, calls: [...settled.calls] };
  expect(card(line, "Comet Cub", true, DAY_MS)).toMatchObject({ kind: "settled", winners: [] });
  const calls = [...line.calls, { name: "Mica Kite", side: "over", self: true, result: "void" } as const];
  expect(card({ ...line, calls }, "Comet Cub", true, DAY_MS))
    .toMatchObject({ winners: ["Mica Kite"], callVoid: true });
  expect(preview(line, 0)).toContain("8 reps · More");
});

test("Step-up uses the configured rep target and result weight, without inventing a baseline", () => {
  const line = { ...lift, market: "step_up" as const, line: null, calledKg: null };
  expect(preview(line, 0)).toContain(`${STEP_UP.winReps} reps above recent best`);
  expect(card({ ...line, status: "settled", winner: "under", resultValue: 80 }, "Orbit Hare", false, DAY_MS))
    .toMatchObject({ kind: "settled", resultUnit: "lb", result: 80 });
});

test("render every pause and void, including matching display names, with no reason or hidden result", () => {
  const paused = { status: "paused", displayName: "Pluto Puff" } as const;
  const voided = { ...lift, status: "void", resultValue: null, scheduledExpiryMs: null } as const;
  const view: CrewView = {
    crewId: "sky", selfIndex: 2, sharing: ["ring", "lift"],
    standings: [0, 1, 2].map(index => ({ index, points: POINTS.start, name: paused.displayName })),
    members: [paused, paused, {
      displayName: paused.displayName, ring: [{ exercise: "Moon press", value: RUST.fresh }],
      lines: [voided, { ...voided, id: "row", exercise: "Moon row" }, lift],
    }],
  };
  const items = feed(view, 0);
  expect(items.paused).toEqual([{ name: paused.displayName }, { name: paused.displayName }]);
  expect(items.voided).toHaveLength(2);
  expect(items.cards).toHaveLength(1);
  expect(items.cards[0]?.line).toMatchObject({ self: true });
  expect(items.rings).toEqual([{ name: "Pluto Puff (You)", ring: view.members[2]!.ring }]);
});

test("Circle only celebrates a winning call on the viewer’s own mark and omits unavailable points", () => {
  const settled = { ...lift, status: "settled", resultValue: 8, winner: "over" } as const;
  const call = { name: "Twin", self: true, side: "over", result: "win" } as const;
  const viewer: Member = { displayName: "Twin", ring: [], lines: [
    { ...settled, calls: [call] },
    { ...settled, id: "friend", calls: [{ ...call, self: false }] },
    { ...settled, id: "late", calls: [{ ...call, result: "void" }] },
    { ...settled, id: "uncalled" },
  ] };
  expect(circleWins(viewer)).toEqual([{
    id: "press", title: "Lift · Moon press at 95 lb", result: 8, unit: "reps", mark: "7.5 reps",
  }]);
});
