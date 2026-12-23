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
  const banned = /\b(?:bet|wager|odds\s+are|safe|ready|recovered|weak|fat|skinny)\b/i;
  for (const line of groups.flat()) expect(line).not.toMatch(banned);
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
  const input = { side, winner, line: 8.5, result };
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
    announceRound({ side: "over", winner: "over", line: 8.5, result: 12 + i, index: 37 + i }));
  expect(new Set(lines).size).toBe(10);
});

test("the close margin scales with the line and includes its boundary", () => {
  const input = { side: "over", winner: "over", index: 0 } as const;
  expect(announceRound({ ...input, line: 1.5, result: 2 })).toBe(roundLines.over.right.close[0]);
  expect(announceRound({ ...input, line: 1000, result: 1100 })).toBe(roundLines.over.right.close[0]);
  expect(announceRound({ ...input, line: 1000, result: 1101 })).toBe("You said over. 1101 put it in all caps.");
});

test.each([
  ["win", 6, scorecardLines.win],
  ["tie", 6, scorecardLines.tie],
  ["loss", 6, scorecardLines.loss],
  ["win", 10, scorecardLines.perfect],
  ["tie", 10, scorecardLines.perfect],
  ["loss", 0, scorecardLines.zero],
  ["tie", 0, scorecardLines.zero],
] as const)("scorecard for a %s with %i correct uses the right verdict or special score", (verdict, correct, lines) => {
  for (const [index, text] of lines.entries()) {
    expect(text).not.toMatch(/[{}]/);
    expect(announceScorecard({ verdict, correct, index })).toBe(text);
    expect(announceScorecard({ verdict, correct, index: index + lines.length })).toBe(text);
  }
});

test.each([-1, 0.5, NaN])("rejects invalid index %s instead of returning missing copy", index => {
  expect(() => announceScorecard({ verdict: "tie", correct: 5, index })).toThrow(RangeError);
});
