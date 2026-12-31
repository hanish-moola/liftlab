import type { Win } from "../Beaten";
import type { crewView } from "../../server/crew/view";
import { sides } from "../copy";
import { STEP_UP } from "../../core/config";
import { fromKg } from "../../core/units";
import { announceRound } from "../announcer/announcer";
import { formatNumber as number } from "../replay/format";
import type { CalledLine, ClosedLine, NewLine, SettledLine, ShareKey } from "./model";

export type CrewView = NonNullable<Awaited<ReturnType<typeof crewView>>>;
export type Member = CrewView["members"][number];
type Line = NonNullable<Member["lines"]>[number];

const labels = {
  lift: "Lift", session: "Session", exercise_volume: "Exercise volume",
  week: "Week", step_up: "Step-up", ring: "Rotation",
};
export const options = (Object.keys(labels) as ShareKey[]).map(key => ({ key, label: labels[key] }));

export function countdown(expiry: number | null, now: number) {
  if (expiry === null) return;
  const minutes = Math.ceil((expiry - now) / 60_000);
  if (minutes <= 0) return "Time up";
  const hours = Math.floor(minutes / 60);
  return (hours ? hours + "h " : "") + minutes % 60 + "m left";
}

// Week calls lock on Monday, days before the line expires. The exact lock
// stays private, as a first workout can bring it forward.
function timeLeft({ market, status, scheduledExpiryMs }: Line, now: number) {
  const left = countdown(scheduledExpiryMs, now);
  if (market !== "week" || !left || left === "Time up") return left;
  return (status === "open" ? "Calls lock by end of Monday · " : "") + "Week has " + left;
}

function terms(line: Line) {
  const { market, exercise, calledKg, unit } = line;
  const stepUp = market === "step_up";
  const weight = calledKg === null ? "" : ` at ${number(fromKg(calledKg, unit))} ${unit}`;
  return {
    id: line.id, stepUp,
    title: labels[market] + (exercise ? " · " + exercise : "") + weight,
    value: stepUp ? STEP_UP.winReps : line.line!,
    unit: stepUp ? "reps above recent best" : market === "lift" ? "reps" : market === "week" ? "workouts" : unit,
  };
}

export function preview(line: Line, now: number) {
  const { title, value, unit } = terms(line);
  if (line.status === "void") return title + " · Void · Points refunded";
  const details = title + " · " + number(value) + " " + unit;
  if (line.status === "settled" && line.resultValue !== null) {
    return details + " · " + number(line.resultValue) + " " + (line.market === "step_up" ? line.unit : unit)
      + " · " + (line.winner ? sides[line.winner] : "");
  }
  const left = timeLeft(line, now);
  const status = line.status === "closed" || left === "Time up" ? "Calls closed"
    : `More ${line.odds.over}× · Fewer ${line.odds.under}×`;
  return [details, status, left].filter(Boolean).join(" · ");
}

export function card(line: Line, name: string, self: boolean, now: number):
  NewLine | CalledLine | ClosedLine | SettledLine {
  const summary = { ...terms(line), name, timeLeft: timeLeft(line, now) };
  const mine = line.calls.find(c => c.self);
  const replies = line.replies.filter(r => !r.self);
  const picked = { ...summary, replies, selfCall: mine?.side, callVoid: mine?.result === "void" };
  if (line.status === "settled" && line.winner && line.resultValue !== null) {
    const { winner, resultValue: result, market } = line;
    const announcement = mine && mine.result !== "void" && (market === "lift" || market === "session")
      ? announceRound({ market, side: mine.side, winner, result, line: summary.value, index: Math.floor(summary.value) })
      : winner === "over" ? "More. The mark would like a taller chair." : "Fewer. The chalk survives another round.";
    return {
      ...picked, kind: "settled", result, winner, announcement, resultUnit: market === "step_up" ? line.unit : summary.unit,
      winners: mine ? line.calls.filter(c => c.result === "win").map(c => c.self ? "You" : c.name) : [],
    };
  }
  if (line.status !== "open" || (line.scheduledExpiryMs !== null && now >= line.scheduledExpiryMs)) {
    return { ...picked, kind: "closed" };
  }
  if (mine) return {
    ...summary, kind: "called", own: mine.side, replies, others: line.calls.filter(c => !c.self),
  };
  return { ...summary, self, kind: "new", odds: line.odds };
}

export function feed(view: CrewView, now: number) {
  const paused = [];
  const voided = [];
  const rings = [];
  const cards = [];
  for (const [index, member] of view.members.entries()) {
    const self = index === view.selfIndex;
    const name = member.displayName + (self ? " (You)" : "");
    if (member.status === "paused") {
      paused.push({ name });
      continue;
    }
    if (member.ring.length) rings.push({ name, ring: member.ring });
    for (const line of member.lines) {
      if (line.status === "void") voided.push({ name: name + " · " + terms(line).title });
      else cards.push({ line: card(line, name, self, now), reaction: line.replies.find(r => r.self)?.reaction });
    }
  }
  const order = { new: 0, called: 1, closed: 2, settled: 3 };
  cards.sort((a, b) => order[a.line.kind] - order[b.line.kind]);
  return { paused, voided, rings, cards };
}

export function circleWins(viewer: Member): Win[] {
  if (viewer.status === "paused") return [];
  return viewer.lines.flatMap(line => {
    if (line.status !== "settled" || line.winner !== "over" || line.resultValue === null ||
        !line.calls.some(c => c.self && c.result === "win" && c.side === "over")) return [];
    const { title, value, unit, stepUp } = terms(line);
    return [{ id: line.id, title, result: line.resultValue, unit: stepUp ? line.unit : unit,
      mark: number(value) + " " + unit }];
  });
}
