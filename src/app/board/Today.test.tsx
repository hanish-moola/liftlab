import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, test, vi } from "vitest";
import { Beaten, claimWin, forgetWins } from "../../components/Beaten";
import { playerMessage } from "../../components/copy";
import { CallSlip, FeedCard } from "../../components/crew/Feed";
import { ODDS, POINTS } from "../../core/config";
import type { Workout } from "../../core/types";
import type { Snapshot } from "../../server/live/service";
import { Board } from "./Board";
import { makeFriends } from "./data";
import { calledMarks, liveWins } from "./liveLines";
import { nextMark } from "./Today";
import { weeklyProgress } from "./week";

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
afterEach(() => vi.unstubAllGlobals());

test("Today leads with a playable sample mark, then the week, Circle and practice", () => {
  const friends = makeFriends();
  const lift = friends[0]!.lines.find(item => item.unit === "reps")!;
  const html = renderToStaticMarkup(<Board mode="sample" friends={friends} circle={null}
    sampleWeek={{ count: 2, goal: 4 }} />);
  expect(html).toContain(lift.load + " lb");
  expect(html).toContain(">" + lift.line + "</span>");
  expect(html).toMatch(/beats it\..*I’ll beat it.*This week.*2 of 4 sessions.*two to go.*From your circle.*Practice rounds/);
  expect(html).toContain("Sample data · Made-up friends and workouts");
  expect(html).toContain("You, 0W – 0L vs mark-maker");
  expect(html).toContain("Chalk Fox, 0W – 0L vs you");
  expect(html.replace(/<[^>]*>/g, " ")).not.toMatch(/\b(lines?|under|over|crew|bet|wager)\b/i);
});

test("the week starts on local Monday, ignores future workouts and leaves a missing goal unset", () => {
  const now = Date.parse("2026-12-28T12:00:00Z");
  const workouts = ["05:59", "06:00", "11:00", "13:00"].map(time =>
    ({ startTime: Date.parse("2026-12-28T" + time + ":00Z") } as Workout));
  expect(weeklyProgress(workouts, now, "America/Chicago", 4)).toEqual({ count: 2, goal: 4 });
  expect(weeklyProgress(workouts, now, "UTC")).toEqual({ count: 3, goal: undefined });
});

const lift = {
  id: "press", lifterId: "self", market: "lift", templateId: "bench", line: 6.5, winningNumber: 7,
  calledKg: 65, unit: "kg", odds: { over: 2, under: 2 }, status: "open", expiresAt: 100, locksAt: null,
};
const call = { callerId: "self", lineId: lift.id, side: "over", stake: 50, result: "win", voidReason: null };
function snapshot(lines: object[], calls: object[] = []) {
  return { lifterId: "self", now: 42, lines, calls, exercises: [{ templateId: "bench", title: "Bench press" }] } as Snapshot;
}

test("prefer an available lift, never offer another call after lock or a call", () => {
  const other = { ...lift, id: "session", market: "session" };
  expect(nextMark(snapshot([other, lift]))).toMatchObject({
    id: "press", title: "Bench press", label: "65 kg", value: 6.5, detail: "reps. Seven beats it.",
  });
  expect(nextMark(snapshot([lift], [call]))?.id).toBeUndefined();
  expect(nextMark(snapshot([{ ...lift, locksAt: 41 }]))?.id).toBeUndefined();
  expect(nextMark(snapshot([{ ...lift, expiresAt: 41 }]))).toBeUndefined();
  expect(nextMark(snapshot([lift, other], [call]))?.id).toBe("session");
});

test("only the lifter’s settled calls count, and only beaten marks celebrate", () => {
  const met = { ...lift, status: "settled", winner: "over", resultValue: 8 };
  for (const calls of [[], [{ ...call, callerId: "other" }], [{ ...call, result: "void" }],
    [{ ...call, result: null }], [{ ...call, voidReason: "late_call" }]]) {
    expect(calledMarks(snapshot([met], calls))).toEqual([]);
    expect(liveWins(snapshot([met], calls))).toEqual([]);
  }
  const missed = { ...met, id: "miss", winner: "under", resultValue: 6 };
  const data = snapshot([met, missed, { ...met, id: "uncalled" }], [call, call, { ...call, lineId: "miss", result: "loss" }]);
  expect(calledMarks(data)).toHaveLength(2);
  expect(liveWins(data)).toEqual([{
    id: lift.id, title: "Lift · Bench press at 65 kg", result: 8, unit: "reps", mark: "6.5 reps", points: 50,
  }]);
});

test("Beaten has a name, description, dismissal and no invented points or streak", () => {
  const win = { id: "one", title: "Squat", result: 9, unit: "reps", mark: "8.5 reps" };
  const html = renderToStaticMarkup(<Beaten win={win} dismiss={vi.fn()} />);
  expect(html).toContain('aria-labelledby="beaten-title"');
  expect(html).toContain('aria-describedby="beaten-result beaten-copy beaten-points"');
  expect(html).toMatch(/Squat.*>9<.*reps.*Beaten\..*8\.5 reps.*Done/);
  expect(html.replace(/<[^>]*>/g, " ")).not.toMatch(/points|streak|in a row|Share/i);
});

test("live wins are claimed once across views and reloads, even with a storage fallback", () => {
  const flags = new Map([["next-set:beaten:prior", "1"]]);
  vi.stubGlobal("localStorage", {
    getItem: flags.get.bind(flags), setItem: flags.set.bind(flags), removeItem: flags.delete.bind(flags),
  });
  expect(claimWin("prior")).toBe(false);
  expect(claimWin("fresh")).toBe(true);
  expect(claimWin("fresh")).toBe(false);
  expect(flags.size).toBe(2);
  forgetWins([{ id: "prior" }, { id: "fresh" }]);
  expect(flags.size).toBe(0);
  vi.stubGlobal("localStorage", undefined);
  expect(claimWin("blocked")).toBe(true);
  expect(claimWin("blocked")).toBe(false);
});

test("live self calls offer only More and show the return before locking", () => {
  const line = { id: "one", kind: "new", self: true, name: "You", title: "Press", value: 6.5,
    unit: "reps", odds: { over: ODDS.even, under: ODDS.even } } as const;
  const card = renderToStaticMarkup(<FeedCard line={line} onPick={vi.fn()} onReact={vi.fn()} label="You" />);
  expect(card).toContain("I’ll beat it · More");
  expect(card).not.toContain("Fewer");
  const slip = renderToStaticMarkup(<CallSlip line={line} side="over" balance={POINTS.start}
    onLock={vi.fn()} dismiss={vi.fn()} label="You" />);
  expect(slip).toMatch(/Return if you win.*20 points.*Lock it in/);
  expect(playerMessage("Cannot call under on your own line")).toBe("Cannot call Fewer on your own mark");
  expect(playerMessage("Crew is full.")).toBe("Circle is full.");
});
