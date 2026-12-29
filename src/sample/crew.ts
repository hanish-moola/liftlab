import { HALF_LINE, ODDS, POINTS, RUST, STEP_UP, WEEK } from "../core/config";
import type { Side, Stake } from "../core/types";
import type { CalledLine, NewLine, SettledLine, ShareOption } from "../components/crew/model";
import { announceRound } from "../components/announcer/announcer";

// A fictional snapshot. None of these lines or points come from the solo board.
const bench = {
  id: "bench", name: "Chalk Fox", title: "Bench press at 135 lb", value: 8 + HALF_LINE, unit: "reps",
};

const called: CalledLine = {
  kind: "called", id: "session", name: "Bench Owl", title: "Session volume",
  value: 12400 + HALF_LINE, unit: "lb", own: "over",
  others: [{ name: "Rep Bot", side: "under" }, { name: "Rack Cat", side: "over" }],
  replies: [{ name: "Rack Cat", reaction: "ink" }],
};

const value = 6 + HALF_LINE;
const result = Math.ceil(value);
const settled: SettledLine = {
  kind: "settled", id: "squat", name: "Rep Bot", title: "Squat at 155 lb", value, unit: "reps",
  result, winner: "over", winners: ["You", "Bench Owl"],
  replies: [{ name: "Chalk Fox", reaction: "ruler" }],
  announcement: announceRound({ market: "lift", side: "over", winner: "over", line: value, result, index: 0 }),
};

export function sampleCrew(pick: { side: Side; stake: Stake } | null) {
  const line: NewLine | CalledLine = pick ? {
    ...bench, kind: "called", own: pick.side,
    others: [{ name: "Bench Owl", side: "over" }, { name: "Rep Bot", side: "under" }],
    replies: [{ name: "Rep Bot", reaction: "math" }],
  } : {
    ...bench, kind: "new", timeLeft: "2h 15m left", odds: { over: ODDS.even, under: ODDS.even },
  };
  // Both winners backed the squat. Reserve each outstanding call once.
  const win = POINTS.stakes[1] * (ODDS.even - 1);
  const open = POINTS.stakes[0];
  const balance = POINTS.start + win - open - (pick?.stake ?? 0);
  const standings = [
    { name: "Chalk Fox", points: POINTS.start },
    { name: "Rep Bot", points: POINTS.start - open - open },
    { name: "You", points: balance, self: true },
    { name: "Bench Owl", points: POINTS.start + win - open },
    { name: "Rack Cat", points: POINTS.start - open },
    { name: "Gym Moth", points: POINTS.start },
  ].sort((a, b) => b.points - a.points);
  return {
    line, called, settled, balance, standings,
    paused: [{ name: "Gym Moth" }], voided: [{ name: "Rack Cat" }],
  };
}

export const sharingOptions: ShareOption[] = [
  { key: "lift", label: "Lift", detail: `Bench at 95 lb · ${7 + HALF_LINE} reps` },
  { key: "session", label: "Session", detail: `${9800 + HALF_LINE} lb` },
  { key: "exercise_volume", label: "Exercise volume", detail: `Squat · ${3450 + HALF_LINE} lb` },
  { key: "week", label: "Week", detail: `${WEEK.minGoal + HALF_LINE} workouts` },
  { key: "step_up", label: "Step-up", detail: `Row · ${STEP_UP.winReps}+ reps above 65 lb` },
  { key: "ring", label: "Rust Ring", detail: `Bench ${RUST.fresh} · Squat ${RUST.fresh - 1}` },
];
