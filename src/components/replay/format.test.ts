import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import type { ReplayCard } from "../../core/replay/replay";
import {
  flipFace, formatDate, formatNumber, formatResult, formatSet, formatValue, formatWeight, roundComment,
} from "./format";
import { Replay } from "./Replay";
import { RoundCard } from "./RoundCard";
import { Scorecard } from "./Scorecard";

const session: ReplayCard = {
  market: "session", unit: "lb", timeZone: "America/New_York",
  startTime: Date.UTC(2026, 0, 1, 2), line: 14_500.5, winningNumber: 14_501, recentForm: [],
};

test("round and recent form dates follow the opening time zone across midnight", () => {
  expect(formatDate(session.startTime, session.timeZone)).toBe("Dec 31, 2025");
  expect(formatDate(session.startTime, session.timeZone, true)).toBe("Dec 31");
  expect(formatDate(session.startTime, "Asia/Tokyo")).toBe("Jan 1, 2026");
});

test("display loads in the opening unit, keeping fractional plates and dropping conversion noise", () => {
  expect(formatWeight(185.00000000000003, "lb")).toBe("185 lb");
  expect(formatSet(82.25, 9, "kg")).toBe("82.25 kg × 9");
  expect(formatSet(95, 12, "lb")).toBe("95 lb × 12");
  expect(formatNumber(12_345.678)).toBe("12,345.68");
});

test("lift lines and winning numbers are reps even when the load is in pounds", () => {
  const lift: ReplayCard = {
    ...session, market: "lift", templateId: "press", exerciseTitle: "Press",
    calledWeight: 185, line: 8.5, winningNumber: 9, recentForm: [],
  };
  expect(formatValue(lift, lift.line)).toBe("8.5 reps");
  expect(formatValue(lift, lift.winningNumber)).toBe("9 reps");
  expect(formatValue(lift, 1)).toBe("1 rep");
});

test("session lines and results keep separators, half units and fractional volume", () => {
  expect(formatValue(session, session.line)).toBe("14,500.5 lb");
  expect(formatValue(session, session.winningNumber)).toBe("14,501 lb");
  expect(formatResult({ ...session, unit: "kg" }, 14_499.75)).toBe("14,499.75 kg");
});

test.each([
  [14_500.51, "14,500.51 lb", "over"],
  [14_500.49, "14,500.49 lb", "under"],
  [14_500.5001, ">14,500.5 lb", "over"],
  [14_500.4999, "<14,500.5 lb", "under"],
  [14_500.5, "14,500.5 lb", "under"],
] as const)("a close session at %s never reads as a false tie or an impossible call", (result, display, winner) => {
  expect(formatResult(session, result)).toBe(display);
  for (const side of ["over", "under"] as const) {
    const comment = roundComment({ market: "session", side, winner, line: session.line, result, index: 1 });
    expect(comment).not.toContain("14,500.5");
    expect(comment.length).toBeGreaterThan(0);
  }
});

test("ordinary announcer copy still uses the selected line and result", () => {
  expect(roundComment({
    market: "lift", side: "over", winner: "over", line: 8.5, result: 9, index: 1,
  })).toBe("9 clears 8.5. Mind the paint.");
});

test("an exact session match follows the resolver's Under without claiming a margin", () => {
  expect(roundComment({
    market: "session", side: "over", winner: "under", line: 14_500.5, result: 14_500.5, index: 1,
  })).toBe("The line holds. Your over has requested a recount.");
});

test("the old flaps stay in place when the new number has fewer digits", () => {
  expect(flipFace("10.5", "12")).toBe(" 12 ");
  expect(flipFace("7,642.5", "8,650")).toBe(" 8,650 ");
  expect(flipFace("9.5", "9")).toBe(" 9 ");
  expect(flipFace("9,999.5", "10,000.25")).toBe("10,000.25");
});

const round = {
  id: "sample", card: session,
  reveal: {
    winner: "over", resultValue: 14_500.51,
    sets: [
      { exerciseTitle: "Press", weight: 100, reps: 9 },
      { exerciseTitle: "Press", weight: 100, reps: 7 },
      { exerciseTitle: "Row", weight: 80, reps: 6 },
    ],
  },
} as const;

test("the first card explains the line before the board and labels eligible lift sets", () => {
  const card: ReplayCard = {
    ...session, market: "lift", templateId: "press", exerciseTitle: "Press",
    calledWeight: 100, line: 8.5, winningNumber: 9, recentForm: [],
  };
  const props = {
    round: { ...round, card, reveal: { ...round.reveal, resultValue: 9, sets: round.reveal.sets.slice(0, 2) } },
    first: true, index: 0,
  };
  const question = renderToStaticMarkup(createElement(RoundCard, { ...props, side: undefined }));
  expect(question).toMatch(/The line-maker set a line for each past workout.*<h1>Press at 100 lb/);
  expect(question).toContain("<strong>9 reps</strong> or more is Over");
  const result = renderToStaticMarkup(createElement(RoundCard, { ...props, side: "over" }));
  expect(result).toContain("Working sets at 100 lb or heavier");
});

test("a short batch renders only the question before a call, including the sample label", () => {
  const html = renderToStaticMarkup(createElement(Replay, { pool: new Map([[round.id, [round]]]) }));
  expect(html).toContain("Sample data");
  expect(html).toContain("Round 1 of 1");
  expect(html).toContain("Above 14,500.5 lb");
  expect(html).toContain("Up to 14,500.5 lb");
  expect(html).not.toContain("14,500.51");
  expect(html).not.toContain("Press");
  expect(renderToStaticMarkup(createElement(Replay, { pool: new Map() }))).toContain("No rounds available");
});

test("reveal keeps all evidence and the scorecard shows the same close result and call", () => {
  const reveal = renderToStaticMarkup(createElement(RoundCard, { round, side: "under", first: true, index: 0 }));
  expect(reveal).toContain("Wrong");
  expect(reveal).toContain("14,500.51 lb");
  expect(reveal).toContain("100 lb × 9, 7");
  expect(reveal).toContain("80 lb × 6");
  const summary = renderToStaticMarkup(createElement(Scorecard, {
    rounds: [round], calls: ["under"], score: { verdict: "lost", player: 0, lineMaker: 1 },
    index: 0, exhausted: true,
  }));
  expect(summary).toContain("You lost");
  expect(summary).toContain("You called under");
  expect(summary).toContain("Line 14,500.5 lb · over at 14,500.51 lb");
  expect(summary).toContain("every available sample workout");
});
