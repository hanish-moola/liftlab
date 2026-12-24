import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import RingPage from "../../app/ring/page";
import { DAY_MS, GUARDRAILS, RUST } from "../../core/config";
import { projectRing } from "../../core/rust/projection";
import { sampleRing } from "../../sample/ring";
import { SAFETY_NOTICE } from "../copy";
import { ringView, trainNext } from "./view";

vi.mock("next/headers", () => ({ cookies: async () => new Map() }));

const fresh = { value: RUST.fresh, daysAway: RUST.graceDays, paid: false };
const rusty = { value: RUST.floor, daysAway: GUARDRAILS.restartThroughDays, paid: false };

test("train next ranks by rust first, then days away, keeping ring order for equal ties", () => {
  const older = { ...rusty, daysAway: rusty.daysAway + 1 };
  expect(trainNext([{ ...fresh, daysAway: older.daysAway + 1 }, rusty])).toBe(rusty);
  expect(trainNext([rusty, older, { ...older }])).toBe(older);
});

test("train next skips paid lifts, even if all have paid", () => {
  const paid = { ...rusty, paid: true };
  expect(trainNext([paid, fresh])).toBe(fresh);
  expect(trainNext([paid])).toBeUndefined();
});

test("uses core's rounded projections, local week payouts and unweighted session dates", () => {
  const sample = sampleRing();
  const view = ringView(sample);
  const projection = projectRing(sample.context, sample.lifts, sample.now);
  expect(view.total).toBe(projection.total);
  expect(view.lifts).toMatchObject(projection.lifts);
  expect(view.lifts.filter(lift => lift.paid).map(lift => lift.title)).toEqual(["Bench press"]);
  const pullUp = view.lifts.find(lift => lift.title === "Assisted pull-up")!;
  expect(pullUp.daysAway).toBeGreaterThanOrEqual(GUARDRAILS.absenceDays);
  expect(pullUp.restart).toBeNull();
  expect(view.next?.title).toBe("Squat");
});

test("a pause leaves the projection visible without a suggested lift", () => {
  const sample = sampleRing();
  const pause = { lifterId: sample.context.lifterId, start: sample.now, end: null };
  const view = ringView({ ...sample, context: { ...sample.context, pauses: [pause] } });
  expect(view.lifts).toHaveLength(sample.lifts.length);
  expect(view.next).toBeUndefined();
});

test("at the absence boundary restart weight is floored after unit conversion", () => {
  const { context, now, lifts, unit } = sampleRing();
  const squat = lifts.find(lift => lift.templateId === "sample-squat")!;
  const workout = context.history[0]!;
  const startTime = now - GUARDRAILS.absenceDays * DAY_MS;
  const history = [{
    ...workout, startTime,
    sets: workout.sets.map(set => ({ ...set, weightKg: 73 })),
  }];
  const input = { context: { ...context, history }, lifts: [squat], now, unit };
  expect(ringView({ ...input, unit: "kg" }).next?.restart).toBe("65 kg");
  expect(ringView({ ...input, unit: "lb" }).next?.restart).toBe("144 lb");
  expect(ringView({ ...input, now: now - DAY_MS }).next?.restart).toBeNull();
});

test("the initial page prints every value on steel and repeats it in the projection table", async () => {
  const view = ringView(sampleRing());
  const html = renderToStaticMarkup(await RingPage()).replaceAll("&#x27;", "'");
  expect(html).toContain("Sample data");
  expect(html).toContain("Rust is a game score, not a measure of strength.");
  expect(html).toContain("Preview a comeback");
  expect(html).toContain("Train next");
  expect(html).toContain(view.next!.restart);
  expect(html).toContain(SAFETY_NOTICE);
  expect(html).toContain("Weekly projection");
  const segments = html.match(/<g data-lift=.*?<\/g>/gs) ?? [];
  const rows = html.match(/<tr>.*?<\/tr>/g) ?? [];
  expect(segments).toHaveLength(view.lifts.length);
  for (const lift of view.lifts) {
    const segment = segments.find(item => item.includes(lift.templateId));
    expect(segment).toContain(lift.title);
    expect(segment).toContain(`>${lift.value}</text>`);
    const row = rows.find(item => item.includes(lift.title));
    expect(row).toContain(`>${lift.value}</td>`);
    expect(row).toContain(`>${lift.projected}</td>`);
  }
  expect(html).toContain(`>${view.total}</td>`);
});
