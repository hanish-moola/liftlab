import { expect, test } from "vitest";
import { announceRound, announceScorecard } from "./announcer";
import { roundLines, scorecardLines } from "./lines";

const groups: (readonly string[])[] = Object.values(scorecardLines);
for (const side of Object.values(roundLines)) {
  for (const outcome of Object.values(side)) {
    groups.push(outcome.close, outcome.blowout);
  }
}

test("every category has at least three lines and the script has 40+ distinct lines", () => {
  for (const group of groups) expect(group.length).toBeGreaterThanOrEqual(3);
  const lines = groups.flat().map(line => line.trim().toLowerCase());
  expect(lines).not.toContain("");
  expect(new Set(lines).size).toBe(lines.length);
  expect(lines.length).toBeGreaterThanOrEqual(40);
});

test("the entire script excludes gambling, health claims and insults", () => {
  const banned = /\b(?:bet|wager|over|under|crew|lines?|odds\s+are|safe|ready|recovered|weak|fat|skinny)\b/i;
  for (const line of groups.flat()) expect(line.replaceAll("{line}", "8.5")).not.toMatch(banned);
});

test.each([
  ["over", "over", 9, roundLines.over.right.close],
  ["over", "over", 14, roundLines.over.right.blowout],
  ["over", "under", 8, roundLines.over.wrong.close],
  ["over", "under", 3, roundLines.over.wrong.blowout],
  ["under", "under", 8, roundLines.under.right.close],
  ["under", "under", 3, roundLines.under.right.blowout],
  ["under", "over", 9, roundLines.under.wrong.close],
  ["under", "over", 14, roundLines.under.wrong.blowout],
] as const)("calling %s with %s winning at %i cycles through the matching copy", (side, winner, result, lines) => {
  const input = { market: "lift", side, winner, line: 8.5, result } as const;
  const seen = new Set<string>();
  for (let index = 0; index < lines.length; index++) {
    const text = announceRound({ ...input, index });
    expect(text).toBe(lines[index]!.replaceAll("{line}", "8.5").replaceAll("{result}", String(result)));
    expect(text).not.toMatch(/[{}]/);
    expect(announceRound({ ...input, index })).toBe(text);
    expect(announceRound({ ...input, index: index + lines.length })).toBe(text);
    seen.add(text);
  }
  expect(seen.size).toBe(lines.length);
});

test("ten rounds stay distinct even across a wrap and with changing results", () => {
  const lines = Array.from({ length: 10 }, (_, i) =>
    announceRound({ market: "lift", side: "over", winner: "over", line: 8.5, result: 12 + i, index: 37 + i }));
  expect(new Set(lines).size).toBe(10);
});

test.each([
  ["lift", 15.5, 15, "close"],
  ["lift", 15.5, 16, "close"],
  ["lift", 15.5, 14, "blowout"],
  ["lift", 15.5, 17, "blowout"],
  ["session", 14_500.5, 14_356, "close"],
  ["session", 14_500.5, 14_645, "close"],
  ["session", 14_500.5, 14_355, "blowout"],
  ["session", 14_500.5, 14_646, "blowout"],
  ["session", 14_500.5, 13_100, "blowout"],
] as const)("%s line %f with result %f uses %s copy", (market, line, result, margin) => {
  const winner = result > line ? "over" : "under";
  expect(announceRound({ market, side: winner, winner, line, result, index: 3 }))
    .toBe(roundLines[winner].right[margin][3]);
});

test("session numbers use thousands separators and at most one decimal", () => {
  const input = { market: "session", side: "over", winner: "over", line: 14_500.5, index: 1 } as const;
  expect(announceRound({ ...input, result: 14_550.678 })).toBe("14,550.7 clears 14,500.5. Mind the paint.");
  expect(announceRound({ ...input, result: 14_550 })).toBe("14,550 clears 14,500.5. Mind the paint.");
});

test.each([
  ["won", 6, 10, scorecardLines.won],
  ["draw", 6, 10, scorecardLines.draw],
  ["lost", 6, 10, scorecardLines.lost],
  ["won", 10, 10, scorecardLines.perfect],
  ["draw", 10, 10, scorecardLines.perfect],
  ["lost", 0, 10, scorecardLines.zero],
  ["draw", 0, 10, scorecardLines.zero],
  ["lost", 0, 4, scorecardLines.lost],
  ["draw", 0, 4, scorecardLines.draw],
  ["won", 4, 4, scorecardLines.won],
] as const)("%s with %i of %i correct uses the matching scorecard", (verdict, correct, total, lines) => {
  for (const [index, text] of lines.entries()) {
    expect(text).not.toMatch(/[{}]/);
    expect(announceScorecard({ verdict, correct, total, index })).toBe(text);
    expect(announceScorecard({ verdict, correct, total, index: index + lines.length })).toBe(text);
  }
});

test.each([-1, 0.5, NaN])("rejects invalid index %s instead of returning missing copy", index => {
  expect(() => announceScorecard({ verdict: "draw", correct: 5, total: 10, index })).toThrow(RangeError);
});
