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
  expect(html).toContain("chest · Weighted sets");
  expect(html).not.toMatch(/weight[ _]reps/i);
  expect(html).toContain("125×");
  expect(html).toMatch(/Estimated max in lb by session, Nov 27, 2026 .*Dec 21, 2026/);
  expect(html.match(/<circle /g)).toHaveLength(7);
  expect(html.match(/<tr>/g)).toHaveLength(21);
  expect(html).not.toMatch(/NaN|Infinity/);
});

test("sample marks come from explicit calls on resolved session and lift lines", () => {
  expect(sample.calls).toHaveLength(4);
  for (const call of sample.calls) {
    const line = sample.lines.find(l => l.id === call.lineId);
    expect(line).toMatchObject({ status: "settled", lifterId: call.callerId });
    if (line?.status !== "settled") throw new Error("Missing sample settlement");
    expect(call.result).toBe(line.winner === "over" ? "win" : "loss");
  }
  const page = (lift: string | null) =>
    renderToStaticMarkup(<JournalScreen source={sample} tab={null} lift={lift} />);
  for (const [market, html] of [["session", page(null)], ["lift", page("sample-bench")]] as const) {
    const lines = sample.lines.filter(line => line.market === market);
    expect(lines).toHaveLength(2);
    for (const [winner, label] of [["over", "Met"], ["under", "Missed"]] as const) {
      const text = market === "lift" ? label : "Mark " + label.toLowerCase();
      expect(html.split(">" + text + "<").length - 1)
        .toBe(lines.filter(line => line.status === "settled" && line.winner === winner).length);
    }
  }
});

test("only called marks appear in the record and log, with an edit notice beside each affected mark", () => {
  const line = {
    id: "session", lifterId: sample.lifterId, workoutId: latest.id, status: "settled",
    settledAt: latest.updatedAt - 1, market: "session", winner: "over",
  } as const;
  const lines = [line, { ...line, id: "bench", market: "lift", templateId: "sample-bench", winner: "under" }] as const;
  const calls = lines.map(l => ({
    callerId: sample.lifterId, lineId: l.id, result: l.winner === "over" ? "win" as const : "loss" as const, voidReason: null,
  }));
  const page = (lift: string | null, called: boolean) => renderToStaticMarkup(
    <JournalScreen source={{ ...sample, lines, calls: called ? [...calls, ...calls] : [] }} tab={null} lift={lift} />);
  expect(page(null, true)).toContain("<dd>1–0</dd>");
  expect(page(null, true)).toContain("Mark met</span><small>Edited since settlement</small>");
  expect(page("sample-bench", true)).toContain("Missed</span><small>Edited since settlement</small>");
  expect(page(null, false)).not.toMatch(/>Marks<|Mark met|Edited since settlement/);
  expect(page("sample-bench", false)).not.toMatch(/>Missed<|Edited since settlement/);
});

test("flat series stay finite, with a clear empty state for one estimate or no history", () => {
  const page = (workouts: typeof sample.workouts, id = "sample-bench") =>
    renderToStaticMarkup(<JournalScreen source={{ ...sample, workouts, lifts: [] }} tab={null} lift={id} />);
  const flat = page([latest, { ...latest, id: "earlier", startTime: latest.startTime - DAY_MS }]);
  expect(flat).toContain("0 lb since");
  expect(flat).not.toMatch(/NaN|Infinity/);
  expect(page([latest])).toContain("A trend needs two sessions");
  expect(page([])).toContain("No sessions yet for this lift");
  expect(page([], "unknown")).toContain("Lift unavailable");
  expect(renderToStaticMarkup(<JournalScreen source={{ ...sample, workouts: [] }} tab={null} lift={null} />))
    .toContain("No sessions yet");
});

test("a single rep keeps the logged load's precision in the headline and trend", () => {
  const workouts = sample.workouts.slice(-2).map(workout => ({
    ...workout, sets: [{ ...latest.sets[0]!, weightKg: 81.25, reps: 1, type: "normal" as const }],
  }));
  const html = renderToStaticMarkup(<JournalScreen source={{ ...sample, workouts, unit: "kg", lifts: [] }}
    tab={null} lift="sample-bench" />);
  expect(html).toContain("81.25×1");
  expect(html).toMatch(/81.25<\/span><span>kg estimated max/);
  expect(html).toMatch(/Estimated max in kg by session, [^"]*81\.25/);
});

test("an assisted lift tracks reps, labels assistance and never presents it as lifted weight", () => {
  const html = renderToStaticMarkup(<JournalScreen source={sample} tab={null} lift="sample-assisted-pull-up" />);
  expect(html).toContain("Top set in reps by session");
  expect(html).toMatch(/Last top set<\/dt><dd>\d+ reps · 40 lb assistance<\/dd>/);
  expect(html).not.toContain("Est. max");
  const set = latest.sets[0]!;
  expect(setText({ ...set, weightKg: null, reps: 1 }, "lb")).toBe("1 rep");
  expect(setText({ ...set, weightKg: null, reps: null }, "lb")).toBe("No weight or reps");
});

test("the last bodyweight top set includes any added load", () => {
  const exercise = { ...latest.sets[0]!.exercise, type: "bodyweight_reps" as const };
  const workouts = [{ ...latest, sets: [{ ...latest.sets[0]!, exercise, weightKg: 12, reps: 6, type: "normal" as const }] }];
  const html = renderToStaticMarkup(<JournalScreen source={{ ...sample, unit: "kg", workouts, lifts: [] }}
    tab={null} lift={exercise.templateId} />);
  expect(html).toContain("Last top set</dt><dd>6 reps · 12 kg added</dd>");
  expect(html).not.toContain("Est. max");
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

test.each([
  ["bodyweight_reps", 10, 15, "15 kg added"],
  ["bodyweight_assisted_reps", 15, 10, "10 kg assistance"],
] as const)("equal reps prefer the harder working set for %s on every screen", (type, first, second, expected) => {
  const exercise = { ...latest.sets[0]!.exercise, type };
  const set = (weightKg: number, reps: number, type: "warmup" | "normal" = "normal") =>
    ({ exercise, weightKg, reps, type, id: String(weightKg) });
  const sets = [set(first, 8), set(second, 8), set(5, 10, "warmup"), set(20, 7)];
  const source = { ...sample, unit: "kg" as const, workouts: [{ ...latest, sets }], lifts: [] };
  for (const [tab, lift] of [[null, null], ["lifts", null], [null, exercise.templateId]] as const) {
    const html = renderToStaticMarkup(<JournalScreen source={source} tab={tab} lift={lift} />);
    expect(html).toContain("8 reps · " + expected);
  }
});
