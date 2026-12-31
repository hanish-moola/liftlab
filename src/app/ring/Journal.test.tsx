import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import { DAY_MS } from "../../core/config";
import { useLive } from "../board/useLive";
import { Journal, JournalScreen } from "./Journal";
import { sampleJournal } from "./sample";
import { setText } from "./shared";

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("../board/useLive", () => ({ useLive: vi.fn() }));

const sample = sampleJournal();
const latest = sample.workouts.at(-1)!;

test("the default view shows weekly session groups with a bounded page and no hidden set lists", () => {
  const workouts = Array.from({ length: 2000 }, (_, i) => ({
    ...latest, id: String(i), startTime: latest.startTime - i * DAY_MS,
  }));
  const html = renderToStaticMarkup(<JournalScreen source={{ ...sample, workouts }} tab={null} lift={null} />);
  expect(html).toContain("Sample data");
  expect(html).toContain("Week of Dec 21, 2026");
  expect(html).toContain("2,000");
  expect(html.match(/aria-expanded="false"/g)).toHaveLength(20);
  expect(html).toContain("5 sets");
  expect(html).not.toContain("Warm-up");
  expect(html).toContain("Next</button>");
});

test("lift pages show eight chronological estimates with units, actual range and a paged log", () => {
  const html = renderToStaticMarkup(<JournalScreen source={sample} tab={null} lift="sample-bench" />);
  expect(html).toContain("Sample data");
  expect(html).toContain("In your rotation");
  expect(html).toContain("Last top · lb");
  expect(html).toContain("125×");
  expect(html).toMatch(/Estimated max in lb by session, Nov 27, 2026 .*Dec 21, 2026/);
  expect(html.match(/<circle /g)).toHaveLength(8);
  expect(html.match(/<tr>/g)).toHaveLength(21);
  expect(html).toContain("Met");
  expect(html).toContain("Missed");
  expect(html).not.toMatch(/NaN|Infinity/);
});

test("flat series stay finite, with a clear empty state for one estimate or no history", () => {
  const page = (workouts: typeof sample.workouts, id = "sample-bench") =>
    renderToStaticMarkup(<JournalScreen source={{ ...sample, workouts, lifts: [] }} tab={null} lift={id} />);
  const flat = page([latest, { ...latest, id: "earlier", startTime: latest.startTime - DAY_MS }]);
  expect(flat).toContain("0 lb</span>");
  expect(flat).not.toMatch(/NaN|Infinity/);
  expect(page([latest])).toContain("A trend needs two sessions");
  expect(page([])).toContain("No sessions yet for this lift");
  expect(page([], "unknown")).toContain("Lift unavailable");
  expect(renderToStaticMarkup(<JournalScreen source={{ ...sample, workouts: [] }} tab={null} lift={null} />))
    .toContain("No sessions yet");
});

test("an assisted lift tracks reps, labels assistance and never presents it as lifted weight", () => {
  const html = renderToStaticMarkup(<JournalScreen source={sample} tab={null} lift="sample-assisted-pull-up" />);
  expect(html).toContain("Top set in reps by session");
  expect(html).toContain("40 lb assistance");
  expect(html).not.toContain("Est. max");
  const set = latest.sets[0]!;
  expect(setText({ ...set, weightKg: null, reps: 1 }, "lb")).toBe("1 rep");
  expect(setText({ ...set, weightKg: null, reps: null }, "lb")).toBe("No weight or reps");
});

test("live loading and errors never show the sample or stale workouts", () => {
  for (const error of ["", "Couldn’t load your workouts."]) {
    vi.mocked(useLive).mockReturnValueOnce({ live: null, loading: true, error, clearError: vi.fn() });
    const html = renderToStaticMarkup(<Journal mode="session" />);
    expect(html).toContain(error || "Loading your workouts");
    if (error) expect(html).toContain("Retry");
    expect(html).not.toMatch(/Sample data|Bench press/);
  }
});
