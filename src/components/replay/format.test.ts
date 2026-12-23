import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { formatNumber, sampleLabel, scoreCalls, type ScoredCall } from "./format";
import { Scorecard } from "./Scorecard";

const right: ScoredCall = {
  name: "You", side: "over",
  line: { title: "Squat volume", date: "Dec 1", line: 5697.5, actual: 5800, unit: "lb", winner: "over" },
};
const wrong: ScoredCall = { ...right, side: "under" };

test("score the calls in order against the line-maker", () => {
  expect(scoreCalls([right, wrong])).toEqual({
    results: [true, false], score: { player: 1, lineMaker: 1, verdict: "draw" },
  });
  expect(scoreCalls([right, wrong, right]).score.verdict).toBe("won");
  expect(scoreCalls([wrong, wrong, right]).score.verdict).toBe("lost");
});

test("scorecard identifies the sample, call, line and actual before preview", () => {
  expect(formatNumber(5697.5)).toBe("5,697.5");
  const html = renderToStaticMarkup(createElement(Scorecard, { calls: [wrong], index: 0, dismiss() {} }));
  expect(html).toContain(sampleLabel);
  expect(html).toContain("You lost");
  expect(html).toContain("Squat volume · You called under");
  expect(html).toContain("Line 5,697.5 lb · over at 5,800 lb");
  expect(html).toContain("Preview scorecard image");
  expect(html).not.toContain("Save image");
});
