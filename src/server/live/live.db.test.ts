import { createHmac, randomBytes } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { fakeHevy } from "../../../test/fake-hevy/server";
import { POST as webhook } from "../../app/api/hevy/webhook/route";
import { GET, POST } from "../../app/api/live/route";
import { DAY_MS } from "../../core/config";
import { connect, sessionCookie, sessionStatus } from "../auth/connection";
import { calls, connections, jobs, ledger, lines, rateWindows, ringReceipts, sets, users, workouts } from "../db/schema";
import { db } from "../db/test";
import { sync } from "../hevy/sync";
import { daily, runWorkouts } from "../jobs/daily";
import { disconnect } from "./disconnect";
import { live } from "./service";

const pending: (() => Promise<void>)[] = [];
vi.mock("next/server", async importOriginal => ({
  ...await importOriginal<typeof import("next/server")>(),
  after: (fn: () => Promise<void>) => pending.push(fn),
}));

const base = "http://127.0.0.1:3100";
const monday = Date.parse("2090-01-02T08:00:00Z");
const iso = (t: number) => new Date(t).toISOString();
let now: number;
let fake: Awaited<ReturnType<typeof fakeHevy>>;
let token: string;
let userId: string;

function workout(id: string, start = now, reps = 9, updated = now) {
  return {
    id, start_time: iso(start), end_time: iso(start + 100), updated_at: iso(updated),
    title: "private workout", description: "private description", media: ["private photo"],
    exercises: [{ index: 0, exercise_template_id: "lift", notes: "private notes", title: "private title",
      sets: [0, 1].map(index => ({ index, type: "normal" as const, weight_kg: 50, reps })) }],
  };
}

async function login() {
  const url = new URL("/oauth/authorize", fake.origin);
  url.searchParams.set("redirect_uri", base);
  const response = await fetch(url, { redirect: "manual" });
  const code = new URL(response.headers.get("location")!).searchParams.get("code")!;
  token = await connect(db, code, "UTC");
  userId = (await sessionStatus(db, token))!.userId;
}

beforeEach(async () => {
  now = monday;
  vi.spyOn(Date, "now").mockImplementation(() => now);
  fake = await fakeHevy();
  fake.events = [];
  fake.workouts = Array.from({ length: 12 }, (_, i) => {
    const start = now - (1 + 7 * i) * DAY_MS;
    return workout("prior-" + i, start, 8, start);
  });
  fake.workouts.reverse();
  fake.templates.push(...["a", "b"].map(id => ({ ...fake.templates[0]!, id })));
  vi.stubEnv("HEVY_CLIENT_ID", "fake-client");
  vi.stubEnv("HEVY_CLIENT_SECRET", "fake-secret");
  vi.stubEnv("HEVY_TOKEN_KEY", randomBytes(32).toString("base64"));
  vi.stubEnv("HEVY_REDIRECT_URI", base + "/api/auth/callback");
  vi.stubEnv("HEVY_FAKE_ORIGIN", fake.origin);
  vi.stubEnv("VERCEL", undefined);
  vi.stubEnv("VERCEL_ENV", undefined);
  await login();
});

afterEach(async () => {
  pending.length = 0;
  await fake.close();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  for (const row of await db.select().from(connections)) await disconnect(db, row.userId);
  await db.delete(ringReceipts);
});

function request(body?: object, cookie = token, origin = base) {
  return new NextRequest(base + "/api/live", {
    headers: { cookie: sessionCookie() + "=" + cookie, origin },
    ...(body && { method: "POST", body: JSON.stringify(body) }),
  });
}
const post = (body: object) => POST(request({ lifterId: userId, ...body }));
const read = async () => (await GET(request())).json();
const lift = { action: "open", market: "lift", templateId: "lift", calledKg: 50 };
const stake = (lineId: string) => ({ action: "call", side: "over", stake: 100, lineId });

async function open() {
  await sync(db, userId);
  const line = await (await post(lift)).json();
  expect(line).toMatchObject({ kind: "line", line: 8.5 });
  return line.id as string;
}

async function points(expected: number) {
  expect(await live(db, userId)).toMatchObject({ balance: expected });
  const [row] = await db.select({ total: sql<number>`sum(amount)::integer` }).from(ledger)
    .where(eq(ledger.userId, userId));
  expect(row!.total).toBe(expected);
}

test("RT1/5/27: paged, private history, immutable openings, session-only calls and connection eligibility", async () => {
  fake.workouts.push(workout("at-open", now, 19));
  const board = await read();
  expect(board.synced).toBe(true);
  expect(board.workouts).toHaveLength(13);
  expect(board.workouts.map((w: { startTime: number }) => w.startTime)).toEqual(
    fake.workouts.map(w => Date.parse(w.start_time)).sort((a, b) => a - b));
  expect(JSON.stringify(board)).not.toMatch(/private|access_token|refresh_token/);
  expect(fake.paths).toContain("/v1/workouts?page=2&pageSize=10");
  const id = await open();
  const under = await post({ ...stake(id), side: "under" });
  expect(under.status).toBe(400);
  expect(await under.json()).toMatchObject({ error: expect.stringMatching(/own line/) });
  expect((await post({ ...stake(id), stake: 1 })).status).toBe(400);
  expect((await GET(request(undefined, "wrong"))).status).toBe(401);
  expect((await POST(request(stake(id), token, "https://other.test"))).status).toBe(403);
  const owner = userId;
  fake.userId = "other";
  fake.workouts = [];
  await login();
  expect(await read()).toMatchObject({ workouts: [], lines: [], calls: [] });
  expect((await post({ ...stake(id), callerId: owner, userId: owner })).status).toBe(400);
  expect((await post({ ...lift, lifterId: owner })).status).toBe(409);
  expect(await db.select().from(lines).where(eq(lines.lifterId, userId))).toHaveLength(0);
  await db.update(connections).set({ refreshFailedAt: new Date(now) }).where(eq(connections.userId, userId));
  expect((await post(lift)).status).toBe(400);
});

test("disconnect rejects a stale or missing displayed account without deleting either lifter", async () => {
  const first = userId;
  fake.userId = "other";
  await login();
  const id = await open();
  expect((await post({ action: "disconnect", lifterId: first })).status).toBe(409);
  expect((await POST(request({ action: "disconnect" }))).status).toBe(409);
  expect(await sessionStatus(db, token)).toMatchObject({ userId });
  expect(await live(db, userId)).toMatchObject({ lines: [{ id }], balance: 1000 });
  expect(await live(db, first)).toMatchObject({ lifterId: first });
});

test("missing custom templates skip only their sets during import and event sync", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  fake.workouts[0]!.exercises[0]!.exercise_template_id = "gone";
  const id = await open();
  await post(stake(id));
  now += 1000;
  const mixed = workout("mixed");
  mixed.exercises.push({ ...mixed.exercises[0]!, index: 1, exercise_template_id: "gone-too" });
  fake.events = [{ type: "updated", workout: mixed }];
  fake.beforeRead = async () => {
    fake.beforeRead = async () => {};
    fake.nextStatus = 500;
  };
  await expect(sync(db, userId)).rejects.toMatchObject({ status: 500 });
  await points(900);
  await sync(db, userId);
  await points(1100);
  expect(await db.select().from(sets).where(eq(sets.workoutId, mixed.id))).toHaveLength(2);
  expect(await db.select().from(sets).where(eq(sets.workoutId, fake.workouts[0]!.id))).toHaveLength(0);
  expect(warn).toHaveBeenCalledTimes(2);
  expect(JSON.stringify(warn.mock.calls)).not.toContain("gone");
});

test("a cursor race retries with the template that lost the first transaction", async () => {
  await sync(db, userId);
  const added = workout("added");
  added.exercises[0]!.exercise_template_id = "custom";
  fake.templates.push({ ...fake.templates[0]!, id: "custom" });
  fake.events = [{ type: "updated", workout: added }];
  now += 1000;
  fake.beforeRead = async () => {
    if (fake.paths.at(-1) !== "/v1/exercise_templates/custom") return;
    fake.beforeRead = async () => {};
    await db.update(connections).set({ eventsSince: new Date(now - 500) }).where(eq(connections.userId, userId));
  };
  await sync(db, userId);
  expect(await db.select().from(sets).where(eq(sets.templateId, "custom"))).toHaveLength(2);
});

test("a deletion between pages triggers a recount and recovers the skipped workout", async () => {
  fake.beforeRead = async () => {
    if (!fake.paths.at(-1)?.startsWith("/v1/workouts?page=2")) return;
    fake.beforeRead = async () => {};
    fake.events = [{ type: "deleted", id: fake.workouts.shift()!.id, deleted_at: iso(now) }];
  };
  const board = await read();
  expect(board.synced).toBe(true);
  expect(board.workouts.map((w: { id: string }) => w.id)).toEqual(fake.workouts.map(w => w.id));
  expect(fake.paths.filter(p => p === "/v1/workouts/count")).toHaveLength(2);
});

test("a stale page cannot restore a deletion or block import after the recount", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const id = fake.workouts[0]!.id;
  fake.events = [{ type: "deleted", id, deleted_at: iso(now) }];
  const board = await read();
  expect(board.synced).toBe(true);
  expect(board.workouts).toHaveLength(fake.workouts.length - 1);
  expect(await db.select().from(workouts).where(eq(workouts.id, id))).toHaveLength(0);
  expect(await (await post(lift)).json()).toMatchObject({ kind: "line" });
  expect(fake.paths.filter(p => p === "/v1/workouts/count")).toHaveLength(2);
  expect(warn).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(warn.mock.calls)).not.toContain(id);
});

test("simultaneous board reads share one poll slot, released after the interval", async () => {
  await Promise.all([read(), read(), read()]);
  const polls = () => fake.paths.filter(p => p.startsWith("/v1/workouts/events?"));
  expect(polls()).toHaveLength(1);
  await db.update(rateWindows).set({ startedAt: new Date(0) }).where(eq(rateWindows.key, "poll:" + userId));
  await read();
  expect(polls()).toHaveLength(2);
  await disconnect(db, userId);
  expect(await db.select().from(rateWindows).where(eq(rateWindows.key, "poll:" + userId))).toHaveLength(0);
});

test.each(["no_show", "paused"])("a delayed edit can settle a refunded %s line", async reason => {
  const id = await open();
  await post(stake(id));
  now += 2 * DAY_MS;
  const edited = workout("edited");
  fake.events = [{ type: "updated", workout: { ...edited, exercises: [] } }];
  await sync(db, userId);
  edited.updated_at = iso(now + DAY_MS);
  now += 5 * DAY_MS;
  if (reason === "paused") {
    now -= DAY_MS;
    await post({ action: "pause" });
  } else await daily(db);
  expect(await live(db, userId)).toMatchObject({ balance: 1000, lines: [{ voidReason: reason }] });
  now += 2 * DAY_MS;
  fake.events = [{ type: "updated", workout: edited }];
  await sync(db, userId);
  expect(await live(db, userId)).toMatchObject({ calls: [{ result: "win" }] });
  await points(1100);
});

test.each([
  ["lift", 0], ["lift", 1], ["week", 0], ["week", 1],
] as const)("paused %s edits use the event timestamp at 24 hours + %i ms", async (market, extra) => {
  await sync(db, userId);
  await post({ action: "goal", targetWorkouts: 3 });
  const line = await (await post({ ...lift, market })).json();
  await post(stake(line.id));
  now += DAY_MS;
  const edited = workout("edited");
  // Lift gains qualifying sets. Week gains its second workout from the prior week.
  const original = market === "lift" ? { ...edited, exercises: [] }
    : workout("edited", monday - 2 * DAY_MS);
  fake.events = [{ type: "updated", workout: original }];
  if (market === "week") fake.events.push({ type: "updated", workout: workout("first", now - 1000) });
  await sync(db, userId);
  now += DAY_MS;
  await post({ action: "pause" });
  const pausedAt = now;
  expect(await live(db, userId)).toMatchObject({ balance: 1000, lines: [{ voidReason: "paused" }] });
  edited.updated_at = iso(now + DAY_MS + extra);
  now += 3 * DAY_MS;
  fake.events = [{ type: "updated", workout: edited }];
  await sync(db, userId);
  expect(await live(db, userId)).toMatchObject({
    lines: [{ settledAt: pausedAt }], calls: [{ result: extra ? "void" : "win" }],
  });
  // A later workout during the pause must not bring the rejected edit back.
  fake.events = [{ type: "updated", workout: workout("unrelated") }];
  await sync(db, userId);
  await points(extra ? 1000 : 900 + Math.round(100 * line.odds.over));
});

test("a deletion published just behind the events cursor reverses the payout once", async () => {
  const id = await open();
  await post(stake(id));
  now += 1000;
  fake.events = [{ type: "updated", workout: workout("delayed") }];
  await sync(db, userId);
  await points(1100);
  now += 60_000;
  await sync(db, userId);
  fake.events.unshift({ type: "deleted", id: "delayed", deleted_at: iso(now - 300) });
  now += 60_000;
  await sync(db, userId);
  await sync(db, userId);
  await points(1000);
  expect(await db.select().from(workouts).where(eq(workouts.id, "delayed"))).toHaveLength(0);
});

test("all markets use core terms, goals cannot rise midweek, ring swaps and duplicate lines are limited", async () => {
  await sync(db, userId);
  expect((await post({ action: "goal", targetWorkouts: 2 })).status).toBe(200);
  expect((await post({ action: "goal", targetWorkouts: 4 })).status).toBe(400);
  expect((await post({ action: "goal", targetWorkouts: 4, nextWeek: true })).status).toBe(200);
  for (const market of ["lift", "step_up", "exercise_volume", "session", "week"]) {
    const terms = await (await post({ ...lift, market })).json();
    expect(terms).toMatchObject({ kind: "line", market, status: "open" });
    expect(await (await post({ ...lift, market })).json()).toMatchObject({ reason: "already_open" });
  }
  expect(await (await post({ action: "ring", templateId: "lift" })).json()).toEqual({ ok: true });
  expect(await (await post({ action: "ring", templateId: "a", replaceTemplateId: "lift" })).json()).toEqual({ ok: true });
  expect(await (await post({ action: "ring", templateId: "b", replaceTemplateId: "a" })).json())
    .toMatchObject({ reason: "weekly_swap_limit" });
});

test("saving the current goal cancels Monday's scheduled raise", async () => {
  const goal = { action: "goal", targetWorkouts: 2 };
  await post(goal);
  await post({ ...goal, targetWorkouts: 5, nextWeek: true });
  expect((await read()).nextGoal).toBe(5);
  await post(goal);
  expect((await read()).nextGoal).toBeUndefined();
  now += 7 * DAY_MS;
  expect((await read()).goal.targetWorkouts).toBe(2);
});

test.each(["first workout", "end of Monday"])("Week cannot open after the %s", async cutoff => {
  if (cutoff === "first workout") fake.workouts.push(workout("first", monday - 1000));
  else now += DAY_MS;
  await sync(db, userId);
  await post({ action: "goal", targetWorkouts: 2 });
  expect((await read()).weekLocked).toBe(true);
  expect((await post({ action: "open", market: "week" })).status).toBe(400);
  expect((await read()).lines).toEqual([]);
});

test("settings keep opening units and the record reports only this account’s aggregate results", async () => {
  const id = await open();
  expect((await post({ action: "unit", unit: "lbs" })).status).toBe(400);
  expect((await post({ action: "unit", unit: "kg" })).status).toBe(200);
  await post({ action: "goal", targetWorkouts: 2 });
  await post({ action: "goal", targetWorkouts: 3, nextWeek: true });
  expect(await read()).toMatchObject({
    unit: "kg", goal: { targetWorkouts: 2 }, nextGoal: 3, lines: [{ id, unit: "lb" }],
    badges: { step: false, comeback: false, balanced: false, streak: false },
    importing: false, reconnect: false,
  });
  expect(await (await post({ action: "open", market: "session" })).json()).toMatchObject({ unit: "kg" });
  const record = request();
  record.nextUrl.searchParams.set("record", "");
  const report = await (await GET(record)).json();
  expect(report).toMatchObject({ size: 12, markets: { lift: { count: 9, overs: 0 } } });
  expect(Object.keys(report)).toEqual(["markets", "size"]);
});

test("a training spike blocks Step-up and both volume markets", async () => {
  fake.workouts.push(workout("extra", now - 2 * DAY_MS));
  await sync(db, userId);
  for (const market of ["step_up", "exercise_volume", "session"]) {
    expect(await (await post({ ...lift, market })).json()).toMatchObject({ kind: "no_line", reason: "spike" });
  }
});

test("concurrent calls on different lines cannot spend the same points", async () => {
  const first = await open();
  const second = await (await post({ action: "open", market: "session" })).json();
  await db.insert(ledger).values({
    userId, createdAt: new Date(now), amount: -900, reason: "carried_forward", idempotencyKey: userId,
  });
  const results = await Promise.all([post(stake(first)), post(stake(second.id))]);
  expect(results.map(r => r.status).sort()).toEqual([200, 400]);
  await points(0);
  now += 7 * DAY_MS;
  expect(await live(db, userId)).toMatchObject({ balance: 100, calls: [{ result: "void" }] });
  await points(100);
});

test("RT6/29: concurrent stakes serialize and a one-second late call is refunded", async () => {
  const id = await open();
  now += 2000;
  const results = await Promise.all([post(stake(id)), post(stake(id))]);
  expect(results.map(r => r.status).sort()).toEqual([200, 400]);
  await points(900);
  fake.events = [{ type: "updated", workout: workout("late", now - 1000) }];
  await Promise.all([sync(db, userId), sync(db, userId)]);
  await points(1000);
  expect(await db.select().from(calls).where(eq(calls.lineId, id))).toMatchObject([{ result: "void", voidReason: "late_call" }]);
});

function deliver(raw: string, signed = raw) {
  const tag = createHmac("sha256", "fake-secret").update(signed).digest("hex");
  return webhook(new Request(base, { method: "POST", body: raw, headers: { "Hevy-Signature": "sha256=" + tag } }));
}

test("RT7: authenticate exact bytes, enqueue once without HTTP work, retry and settle once", async () => {
  const id = await open();
  await post(stake(id));
  now += 2000;
  fake.workouts.push(workout("new"));
  const raw = '{ "type":"workout.created", "userId":"synthetic", "workoutId":"new" }';
  const before = fake.paths.length;
  expect((await deliver(raw, raw.trim() + " ")).status).toBe(401);
  expect((await deliver('{"type":"future.event"}')).status).toBe(200);
  expect(await db.select().from(jobs)).toHaveLength(0);
  const responses = await Promise.all([deliver(raw), deliver(raw)]);
  expect(responses.map(r => r.status)).toEqual([200, 200]);
  expect(pending).toHaveLength(1);
  expect(fake.paths).toHaveLength(before);
  expect(await db.select().from(jobs)).toHaveLength(1);
  await pending[0]!();
  expect(await db.select().from(jobs)).toHaveLength(0);
  await sync(db, userId, "new");
  await runWorkouts(db);
  await points(1100);
  expect((await db.select().from(ledger).where(eq(ledger.userId, userId))).filter(e => e.reason === "payout")).toHaveLength(1);
});

test.each([0, 1])("RT8: late poll uses event time at the 24h boundary + %i ms", async extra => {
  const id = await open();
  await post(stake(id));
  now += 1000;
  const start = now;
  fake.events = [{ type: "updated", workout: workout("edited") }];
  await sync(db, userId);
  await points(1100);
  now += 3 * DAY_MS;
  fake.events = [
    { type: "deleted", id: "edited", deleted_at: iso(start + DAY_MS + extra) },
    { type: "updated", workout: workout("edited", start, 10, start + 3000) },
    { type: "updated", workout: workout("edited", start, 4, start + 2000) },
  ];
  await sync(db, userId);
  await points(extra ? 1100 : 1000);
  const entries = await db.select().from(ledger).where(eq(ledger.userId, userId));
  expect(entries.filter(e => e.reason === "payout")).toHaveLength(2);
  // An overlapping feed page and a late webhook must not restore a deleted workout.
  fake.events = [{ type: "updated", workout: workout("edited", start, 10, now) }];
  await sync(db, userId, "edited");
  expect(await db.select().from(sets).where(eq(sets.workoutId, "edited"))).toHaveLength(0);
});

test("Week revisions see only changes through their event, across feed pages", async () => {
  await sync(db, userId);
  await post({ action: "goal", targetWorkouts: 2 });
  const week = await (await post({ action: "open", market: "week" })).json();
  expect(week.line).toBe(1.5);
  await post(stake(week.id));
  now += DAY_MS;
  const first = workout("first");
  now += DAY_MS;
  const second = workout("second");
  fake.events = [{ type: "updated", workout: second }, { type: "updated", workout: first }];
  await sync(db, userId);
  now = week.expiresAt;
  expect(await live(db, userId)).toMatchObject({ lines: [{ winner: "over", resultValue: 2 }] });
  await points(910 + Math.round(100 * week.odds.over));

  // The second deletion is final for history but outside the line's edit window.
  fake.events = [
    { type: "deleted", id: second.id, deleted_at: iso(now + DAY_MS + 1) },
    ...Array.from({ length: 9 }, (_, i) => ({
      type: "deleted" as const, id: "missing-" + i, deleted_at: iso(now + 2000),
    })),
    { type: "deleted", id: first.id, deleted_at: iso(now + 1000) },
  ];
  now += 2 * DAY_MS;
  const board = await read();
  expect(fake.paths.some(p => p.startsWith("/v1/workouts/events?page=2"))).toBe(true);
  expect(board.lines).toMatchObject([{ winner: "under", resultValue: 1, evidence: [{ workoutId: second.id }] }]);
  expect(board.workouts).toHaveLength(12);
  await points(910);
});

test("RT9: daily expires an overdue line without events even when another connection fails", async () => {
  const id = await open();
  await post(stake(id));
  const owner = userId;
  fake.userId = "broken";
  await login();
  await db.update(connections).set({ refreshFailedAt: new Date(now), refreshTokenEncrypted: "invalid" })
    .where(eq(connections.userId, userId));
  fake.userId = "synthetic";
  await db.update(connections).set({ refreshFailedAt: new Date(now) }).where(eq(connections.userId, owner));
  now += 7 * DAY_MS;
  vi.spyOn(console, "error").mockImplementation(() => {});
  expect(await daily(db)).toBe(false);
  expect(await db.select().from(connections).where(eq(connections.userId, owner)))
    .toMatchObject([{ refreshFailedAt: null }]);
  expect(await db.select().from(lines).where(eq(lines.id, id))).toMatchObject([{ voidReason: "no_show" }]);
  userId = owner;
  await points(1000);
  await db.delete(jobs);
});

test("RT10/11: pause discloses no reason, refunds, then settles a pre-pause start even after a day", async () => {
  const id = await open();
  await post(stake(id));
  now += 5000;
  await post({ action: "pause", reason: "private" });
  await points(1000);
  expect(await (await post(lift)).json()).toMatchObject({ reason: "paused" });
  expect(JSON.stringify(await live(db, userId))).not.toContain("private");
  const start = now - 1000;
  now += 2 * DAY_MS;
  fake.events = [{ type: "updated", workout: workout("delayed", start) }];
  await sync(db, userId);
  await points(1100);
  await post({ action: "resume" });
  expect(await live(db, userId)).toMatchObject({ paused: false });
});

test("setting the goal again after a reconnect cannot repeat this week's bonus", async () => {
  fake.workouts.push(workout("first", now - 2000), workout("second", now - 1000));
  const goal = { action: "goal", targetWorkouts: 2 };
  await sync(db, userId);
  expect((await post(goal)).status).toBe(200);
  await points(1010);
  await disconnect(db, userId);
  await login();
  await sync(db, userId);
  expect((await post(goal)).status).toBe(200);
  await points(1000);
  now += 7 * DAY_MS;
  fake.events = ["third", "fourth"].map(id => ({ type: "updated", workout: workout(id) }));
  await sync(db, userId);
  await points(1010);
});

test("disconnect removes the account and totals but a reconnect cannot claim a ring award again", async () => {
  const id = await open();
  await post(stake(id));
  await post({ action: "ring", templateId: "lift" });
  now += 1000;
  fake.events = [{ type: "updated", workout: workout("first") }];
  now += 1000;
  await sync(db, userId);
  await points(1110);
  expect((await post({ action: "disconnect" })).status).toBe(200);
  expect(await sessionStatus(db, token)).toBeNull();
  expect(await db.select().from(users).where(eq(users.id, userId))).toHaveLength(0);
  expect(await db.select().from(workouts).where(eq(workouts.lifterId, userId))).toHaveLength(0);
  expect(await db.select().from(ledger).where(eq(ledger.userId, userId))).toHaveLength(0);
  expect(await db.select().from(lines).where(eq(lines.lifterId, userId))).toHaveLength(0);
  await login();
  await sync(db, userId);
  await post({ action: "ring", templateId: "lift" });
  now += 1000;
  fake.events = [{ type: "updated", workout: workout("second") }];
  now += 1000;
  await sync(db, userId);
  await points(1000);
  // Replaying history after the receipt expires must not back-pay the duplicate.
  now += 7 * DAY_MS;
  await db.delete(ringReceipts);
  await points(1000);
  fake.events = [{ type: "updated", workout: workout("next-week") }];
  now += 1000;
  await sync(db, userId);
  await points(1010);
});
