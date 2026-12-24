import { randomBytes } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { fakeHevy } from "../../../test/fake-hevy/server";
import { GET as callback } from "../../app/api/auth/callback/route";
import { GET as consent, POST as start } from "../../app/api/auth/connect/route";
import { GET as session } from "../../app/api/auth/session/route";
import { GET as cron } from "../../app/api/cron/daily/route";
import { calls, connections, jobs, ledger, lines, rateWindows, sessions, users, workouts } from "../db/schema";
import { disconnect } from "../live/disconnect";
import { db } from "../db/test";
import { hevyClient, HevyRequestError } from "../hevy/client";
import { RateLimited } from "../hevy/throttle";
import { enqueue, runNext } from "../jobs/queue";
import { hevyForUser, ReconnectRequired, sessionCookie } from "./connection";
import { stateCookie } from "./state";
import { unseal } from "./tokens";

let fake: Awaited<ReturnType<typeof fakeHevy>>;
const base = "http://127.0.0.1:3100/api/auth/";
beforeEach(async () => {
  fake = await fakeHevy();
  vi.stubEnv("HEVY_FAKE_ORIGIN", fake.origin);
  vi.stubEnv("HEVY_CLIENT_ID", "fake-client");
  vi.stubEnv("HEVY_CLIENT_SECRET", "fake-secret");
  vi.stubEnv("HEVY_TOKEN_KEY", randomBytes(32).toString("base64"));
  vi.stubEnv("HEVY_REDIRECT_URI", base + "callback");
  vi.stubEnv("VERCEL", undefined);
  vi.stubEnv("VERCEL_ENV", undefined);
  vi.stubEnv("CRON_SECRET", "fake-cron");
});
afterEach(async () => {
  await fake.close();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await db.delete(users).where(sql`id in (select user_id from connections where hevy_user_id = 'synthetic')`);
  await db.delete(rateWindows);
  await db.delete(jobs);
});

function submit(age: string, origin = new URL(base).origin, consent = "on") {
  return start(new Request(base + "connect", {
    method: "POST", headers: { origin }, body: new URLSearchParams({ age, consent, zone: "America/New_York" }),
  }));
}

async function authorize() {
  const response = await submit("on");
  const url = new URL(response.headers.get("location")!);
  expect(url.origin).toBe(fake.origin);
  expect(url.searchParams.get("client_id")).toBe("fake-client");
  expect(url.searchParams.has("client_secret")).toBe(false);
  const redirected = await fetch(url, { redirect: "manual" });
  const cookie = response.headers.get("set-cookie")!.split(";")[0]!;
  return new NextRequest(redirected.headers.get("location")!, { headers: { cookie } });
}

async function login() {
  const response = await callback(await authorize());
  expect(response.status).toBe(307);
  const cookie = response.cookies.get(sessionCookie())!;
  const [row] = await db.select().from(connections);
  const request = new NextRequest(base + "session", { headers: { cookie: sessionCookie() + "=" + cookie.value } });
  return { cookie, request, row: row!, api: hevyForUser(db, row!.userId) };
}

const daily = () => cron(new Request(base, { headers: { authorization: "Bearer fake-cron" } }));
const expire = () => db.update(connections).set({ expiresAt: new Date(0) });
const idle = () => db.update(connections).set({ expiresAt: sql`now() - interval '72 hours'` });
const retryDue = () => db.update(connections).set({ refreshRetryAt: new Date(0) });
const dayEight = () => db.update(connections).set({
  refreshFailedAt: sql`now() - interval '8 days'`, refreshRetryAt: new Date(0),
});
const connection = async () => (await db.select().from(connections))[0]!;

test.each(["disconnect", "day eight"])("%s refunds and compacts a different caller's balance", async path => {
  const { row, request } = await login();
  const [caller] = await db.insert(users).values({ displayName: "Caller", timeZone: "UTC", unit: "kg" }).returning();
  const userId = caller!.id;
  const createdAt = new Date();
  const [line] = await db.insert(lines).values({
    lifterId: row.userId, market: "session", unit: "kg", timeZone: "UTC", ruleVersion: "v5",
    openedAt: createdAt, expiresAt: new Date(Date.now() + 60000), odds: { over: 2, under: 2 },
  }).returning();
  const [call] = await db.insert(calls).values({
    lineId: line!.id, callerId: userId, stake: 50, side: "over", placedAt: createdAt,
  }).returning();
  await db.insert(ledger).values([
    { userId, createdAt, amount: 1000, reason: "opening_balance", idempotencyKey: userId },
    { userId, createdAt, amount: -50, reason: "stake", idempotencyKey: call!.id, callId: call!.id },
  ]);
  if (path === "day eight") {
    await dayEight();
    fake.nextStatus = 401;
    expect((await daily()).status).toBe(200);
  } else await disconnect(db, row.userId);
  expect((await session(request)).status).toBe(401);
  const remaining = await db.select().from(ledger).where(eq(ledger.userId, userId));
  expect(remaining.reduce((sum, row) => sum + row.amount, 0)).toBe(1000);
  expect(remaining).toContainEqual(expect.objectContaining({ reason: "carried_forward", callId: null }));
  expect(JSON.stringify(remaining)).not.toContain(call!.id);
  await db.delete(users).where(eq(users.id, userId));
});

test("consent, age and browser-bound state precede any code exchange", async () => {
  const html = await consent().text();
  for (const text of ["16 or older", "Only you", "replay", "read-workout", "read-exercise", "read-profile"]) {
    expect(html).toContain(text);
  }
  expect((await submit("off")).status).toBe(403);
  expect((await submit("on", undefined, "off")).status).toBe(403);
  expect((await submit("on", "https://other.test")).status).toBe(403);
  const first = await authorize();
  const second = await authorize();
  expect(first.nextUrl.searchParams.get("state")).toHaveLength(43);
  expect(first.nextUrl.searchParams.get("state")).not.toBe(second.nextUrl.searchParams.get("state"));
  expect((await callback(new NextRequest(first.url))).status).toBe(400);
  first.nextUrl.searchParams.set("state", second.nextUrl.searchParams.get("state")!);
  const rejected = await callback(first);
  expect(rejected.status).toBe(400);
  expect(rejected.cookies.get(stateCookie())?.value).toBe("");
  second.nextUrl.searchParams.set("error", "access_denied");
  const cancelled = await callback(second);
  expect(cancelled.status).toBe(400);
  expect(cancelled.headers.get("content-type")).toContain("text/html");
  expect(await cancelled.text()).toContain('<a href="/">Back home</a>');
  expect(fake.paths).toHaveLength(2);
});

test("secure opaque session, encrypted credentials and profile preferences", async () => {
  vi.stubEnv("NODE_ENV", "production");
  const pending = await submit("on");
  expect(pending.headers.get("set-cookie")).toMatch(/^__Host-liftlab_oauth=.*Path=\/.*Secure/i);
  const { cookie, request, row } = await login();
  expect(cookie).toMatchObject({ name: "__Host-liftlab_session", httpOnly: true, sameSite: "lax", secure: true, path: "/" });
  const [stored] = await db.select().from(sessions);
  expect(stored!.tokenHash).not.toContain(cookie.value);
  expect(JSON.stringify(row)).not.toMatch(/access-1|refresh-1/);
  expect(unseal(row.refreshTokenEncrypted, "refresh:synthetic")).toBe("refresh-1");
  expect(() => unseal(row.accessTokenEncrypted, "refresh:synthetic")).toThrow();
  expect(await db.select().from(users).where(eq(users.id, row.userId)))
    .toMatchObject([{ timeZone: "America/New_York", unit: "lb" }]);
  expect(await (await session(request)).json()).toEqual({ userId: row.userId, canOpenLines: true, message: null });
  await db.update(sessions).set({ expiresAt: new Date(0) });
  expect((await session(request)).status).toBe(401);
});

test("production rejects fake Hevy on deployed or non-loopback origins", async () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("VERCEL", "1");
  await expect(submit("on")).rejects.toThrow("Invalid fake origin");
  vi.stubEnv("VERCEL", undefined);
  vi.stubEnv("HEVY_REDIRECT_URI", "https://example.test/api/auth/callback");
  await expect(submit("on", "https://example.test")).rejects.toThrow("Invalid fake origin");
  vi.stubEnv("HEVY_REDIRECT_URI", base + "callback");
  vi.stubEnv("HEVY_FAKE_ORIGIN", "http://127.0.0.1.example.test:8080");
  await expect(submit("on")).rejects.toThrow("Invalid fake origin");
  expect(fake.paths).toHaveLength(0);
});

test("concurrent first callbacks issue two sessions on one connection", async () => {
  const [a, b] = await Promise.all([login(), login()]);
  expect(a.cookie.value).not.toBe(b.cookie.value);
  expect(await db.select().from(connections)).toHaveLength(1);
  for (const { request } of [a, b]) {
    expect(await (await session(request)).json()).toMatchObject({ userId: a.row.userId });
  }
  await expire();
  await expect(a.api.count()).resolves.toEqual({ workout_count: 0 });
});

test("read-only API paths, paging, filters and safe upstream errors", async () => {
  const { api } = await login();
  expect((await api.workouts(2)).page).toBe(2);
  expect((await api.count()).workout_count).toBe(0);
  expect((await api.events(1, "2026-01-01")).events[0]).toEqual({ type: "deleted", id: "old" });
  expect((await api.workout("sample")).id).toBe("sample");
  await api.templates();
  await api.template("lift");
  await api.history("lift", { start_date: "2026-01-01" });
  expect(fake.paths.slice(2)).toEqual([
    "/v1/user/info", "/v1/workouts?page=2&pageSize=10", "/v1/workouts/count",
    "/v1/workouts/events?page=1&pageSize=10&since=2026-01-01", "/v1/workouts/sample",
    "/v1/exercise_templates?page=1&pageSize=100", "/v1/exercise_templates/lift",
    "/v1/exercise_history/lift?start_date=2026-01-01",
  ]);
  const log = vi.spyOn(console, "error");
  fake.nextStatus = 500;
  await expect(api.workouts()).rejects.toThrow(/^Hevy returned 500$/);
  expect(log).not.toHaveBeenCalled();
});

test("concurrent reads rotate once and use the replacement only after commit", async () => {
  const { api } = await login();
  await expire();
  const seen: string[] = [];
  fake.beforeRead = async () => {
    const [row] = await db.select().from(connections);
    seen.push(unseal(row!.refreshTokenEncrypted, "refresh:synthetic"));
  };
  await Promise.all([api.count(), api.count(), api.count()]);
  expect(fake.refreshes).toBe(1);
  expect(seen).toEqual(["refresh-2", "refresh-2", "refresh-2"]);
});

test("a throttled refresh preserves the single-use token and does not start the deletion clock", async () => {
  const { api, request } = await login();
  await expire();
  fake.nextStatus = 429;
  await expect(api.count()).rejects.toThrow(RateLimited);
  await expect(api.count()).rejects.toThrow(RateLimited);
  expect(await (await session(request)).json()).toMatchObject({ canOpenLines: true });
  await db.update(rateWindows).set({ startedAt: new Date(0), blockedUntil: new Date(0) });
  await expect(api.count()).resolves.toEqual({ workout_count: 0 });
  expect(fake.refreshes).toBe(1);
});

test("one token rejection blocks new lines until a later read recovers without reconnecting", async () => {
  const { api, request } = await login();
  await expire();
  fake.nextStatus = 401;
  await expect(api.count()).rejects.toThrow(ReconnectRequired);
  const failed = await connection();
  expect(failed.refreshFailedAt).toBeInstanceOf(Date);
  expect(failed.refreshRetryAt!.getTime()).toBeGreaterThan(Date.now());
  expect(await (await session(request)).json()).toMatchObject({ canOpenLines: false });
  const calls = fake.paths.length;
  await expect(api.count()).rejects.toThrow(ReconnectRequired);
  expect((await daily()).status).toBe(200);
  expect(fake.paths).toHaveLength(calls);
  await retryDue();
  await Promise.all([api.count(), api.count()]);
  expect(fake.refreshes).toBe(1);
  expect(await connection()).toMatchObject({ refreshFailedAt: null, refreshRetryAt: null, refreshFailures: 0 });
  expect(await (await session(request)).json()).toMatchObject({ canOpenLines: true, message: null });
});

test.each(["network", "invalid JSON", "server"])("a %s error during refresh leaves the connection alone", async reason => {
  const { api, request } = await login();
  await expire();
  const before = await connection();
  const upstream = vi.spyOn(globalThis, "fetch");
  if (reason === "network") upstream.mockRejectedValueOnce(new TypeError("fetch failed"));
  else if (reason === "invalid JSON") upstream.mockResolvedValueOnce(new Response("{"));
  else fake.nextStatus = 500;
  await expect(api.count()).rejects.toThrow(HevyRequestError);
  expect(await connection()).toEqual(before);
  expect(await (await session(request)).json()).toMatchObject({ canOpenLines: true });
  await expect(api.count()).resolves.toEqual({ workout_count: 0 });
  expect(fake.refreshes).toBe(1);
});

test("maintenance refreshes only idle grants, once, within the shared budget", async () => {
  const { api } = await login();
  const prior = fake.paths.length;
  await db.update(connections).set({ expiresAt: sql`now() - interval '71 hours'` });
  expect((await daily()).status).toBe(200);
  expect(fake.paths).toHaveLength(prior);
  await idle();
  await db.update(rateWindows).set({ requests: 800 });
  const before = await connection();
  vi.spyOn(console, "error").mockImplementation(() => {});
  expect((await daily()).status).toBe(500);
  expect(fake.paths).toHaveLength(prior);
  expect(await connection()).toEqual(before);
  expect(await db.select().from(jobs)).toMatchObject([{ type: "maintenance", lockedAt: null }]);

  await db.update(rateWindows).set({ requests: 799 });
  expect((await daily()).status).toBe(200);
  expect((await daily()).status).toBe(200);
  expect(fake.paths.slice(prior)).toEqual(["/api/token"]);
  expect(await db.select().from(rateWindows)).toMatchObject([{ requests: 800 }]);
  expect(await db.select().from(jobs)).toHaveLength(0);
  expect(unseal((await connection()).refreshTokenEncrypted, "refresh:synthetic")).toBe("refresh-2");
  await db.update(rateWindows).set({ startedAt: new Date(0) });
  await expect(api.count()).resolves.toEqual({ workout_count: 0 });
  expect(fake.refreshes).toBe(1);
});

test("revocation without a return visit deletes only on a rejection after seven days", async () => {
  const { row } = await login();
  await db.delete(sessions);
  fake.revoke();
  await idle();
  await Promise.all([daily(), daily()]);
  const first = await connection();
  expect(first.refreshFailedAt).toBeInstanceOf(Date);
  expect(first.refreshFailures).toBe(1);
  expect(fake.refreshes).toBe(1);
  await db.update(connections).set({ refreshFailedAt: sql`now() - interval '167 hours'`, refreshRetryAt: new Date(0) });
  expect((await daily()).status).toBe(200);
  expect((await connection()).refreshFailures).toBe(2);
  await dayEight();
  const overdue = await connection();
  vi.spyOn(console, "error").mockImplementation(() => {});
  fake.nextStatus = 503;
  expect((await daily()).status).toBe(500);
  expect(await connection()).toEqual(overdue);
  expect((await daily()).status).toBe(200);
  expect((await daily()).status).toBe(200);
  expect(fake.refreshes).toBe(3);
  expect(await db.select().from(users).where(eq(users.id, row.userId))).toHaveLength(0);
  expect(await db.select().from(jobs)).toHaveLength(0);
});

test.each([
  [400, "Invalid refresh token"],
  [401, "Unauthorized"],
] as const)("a token %i with %s blocks new lines and counts toward deletion", async (status, error) => {
  const { request, row } = await login();
  await idle();
  const upstream = vi.spyOn(globalThis, "fetch");
  upstream.mockResolvedValueOnce(Response.json({ error }, { status }));
  expect((await daily()).status).toBe(200);
  expect(await connection()).toMatchObject({ refreshFailedAt: expect.any(Date), refreshFailures: 1 });
  expect(await (await session(request)).json()).toMatchObject({ canOpenLines: false, message: expect.stringMatching(/Reconnect/) });

  await dayEight();
  upstream.mockResolvedValueOnce(Response.json({ error }, { status }));
  expect((await daily()).status).toBe(200);
  expect(await db.select().from(users).where(eq(users.id, row.userId))).toHaveLength(0);
});

test.each([
  "invalid_client", "unauthorized_client", "invalid_request", "unsupported_grant_type",
  "invalid_scope", "temporarily_unavailable", "server_error",
])("token error %s cannot complete an overdue deletion", async error => {
  await login();
  await dayEight();
  const before = await connection();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(Response.json({ error }, { status: 400 }));
  expect((await daily()).status).toBe(500);
  expect(await connection()).toEqual(before);
  expect(await db.select().from(jobs)).toMatchObject([{ type: "maintenance", attempts: 1, lockedAt: null }]);
});

test.each(["client", "server", "network", "throttle", "OAuth outage"])(
  "idle probe leaves the connection unchanged on %s failure", async reason => {
    await login();
    await idle();
    const before = await connection();
    vi.spyOn(console, "error").mockImplementation(() => {});
    if (reason === "client") vi.stubEnv("HEVY_CLIENT_SECRET", "incorrect");
    else if (reason === "network") vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(new TypeError());
    else if (reason === "OAuth outage") vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      Response.json({ error: "temporarily_unavailable" }, { status: 400 }));
    else fake.nextStatus = reason === "server" ? 500 : 429;
    expect((await daily()).status).toBe(500);
    expect(await connection()).toEqual(before);
    expect(await db.select().from(jobs)).toMatchObject([{ type: "maintenance", attempts: 1, lockedAt: null }]);
  },
);

test.each([
  [undefined, "Missing Hevy client secret"],
  ["incorrect", "Hevy rejected the client configuration"],
] as const)("client secret %s throws without marking the connection", async (secret, message) => {
  const { api, request } = await login();
  await expire();
  vi.stubEnv("HEVY_CLIENT_SECRET", secret);
  await expect(api.count()).rejects.toThrow(message);
  expect(await connection()).toMatchObject({ refreshFailedAt: null, refreshRetryAt: null, refreshFailures: 0 });
  expect(await (await session(request)).json()).toMatchObject({ canOpenLines: true });
});

test("a successful day-eight retry keeps workouts and the original session", async () => {
  const { api, request, row } = await login();
  await db.insert(workouts).values({ lifterId: row.userId, id: "sample", startTime: new Date(), updatedAt: new Date() });
  await expire();
  fake.nextStatus = 401;
  await expect(api.count()).rejects.toThrow(ReconnectRequired);
  await dayEight();
  expect((await daily()).status).toBe(200);
  expect(fake.refreshes).toBe(1);
  expect(await connection()).toMatchObject({ refreshFailedAt: null, refreshRetryAt: null, refreshFailures: 0 });
  expect(await db.select().from(workouts).where(eq(workouts.lifterId, row.userId))).toHaveLength(1);
  expect(await (await session(request)).json()).toMatchObject({ canOpenLines: true });
  await expect(api.count()).resolves.toEqual({ workout_count: 0 });
});

test("daily retries preserve the first failure and only a failed final retry deletes data", async () => {
  const { api, request, row } = await login();
  const lifterId = row.userId;
  await db.insert(workouts).values({ lifterId, id: "sample", startTime: new Date(), updatedAt: new Date() });
  const history = () => db.select().from(workouts).where(eq(workouts.lifterId, lifterId));
  await expire();
  fake.nextStatus = 401;
  await expect(api.count()).rejects.toThrow(ReconnectRequired);
  expect(await (await session(request)).json()).toMatchObject({ canOpenLines: false, message: expect.stringMatching(/Reconnect/) });
  const first = await connection();
  await retryDue();
  fake.nextStatus = 401;
  await daily();
  const second = await connection();
  expect(second.refreshFailedAt).toEqual(first.refreshFailedAt);
  expect(second.refreshFailures).toBe(2);
  expect(second.refreshRetryAt!.getTime()).toBeGreaterThan(Date.now() + 110_000);
  expect(await history()).toHaveLength(1);
  const back = await login();
  expect(back.row).toMatchObject({ userId: lifterId, refreshFailedAt: null, refreshRetryAt: null, refreshFailures: 0 });
  await expire();
  fake.nextStatus = 401;
  await expect(back.api.count()).rejects.toThrow(ReconnectRequired);
  await db.update(connections).set({ refreshFailedAt: sql`now() - interval '7 days'`, refreshRetryAt: new Date(0) });
  fake.nextStatus = 401;
  await daily();
  expect(fake.nextStatus).toBe(0);
  expect(await history()).toHaveLength(0);
  expect((await session(request)).status).toBe(401);
});

test("a failed maintenance job returns 500, logs only type and class and preserves overdue data", async () => {
  const { api } = await login();
  await expire();
  fake.nextStatus = 401;
  await expect(api.count()).rejects.toThrow(ReconnectRequired);
  await dayEight();
  const before = await connection();
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubEnv("HEVY_CLIENT_SECRET", undefined);
  const response = await daily();
  expect(response.status).toBe(500);
  expect(await response.json()).toEqual({ ok: false });
  expect(log.mock.calls).toEqual([[{ jobType: "maintenance", errorClass: "Error" }]]);
  expect(await connection()).toEqual(before);
  expect(await db.select().from(jobs)).toMatchObject([{ attempts: 1, lockedAt: null }]);
  vi.stubEnv("HEVY_CLIENT_SECRET", "fake-secret");
  fake.nextStatus = 429;
  expect((await daily()).status).toBe(500);
  expect(await connection()).toEqual(before);
  expect(log.mock.calls[1]).toEqual([{ jobType: "maintenance", errorClass: "RateLimited" }]);
  expect(await db.select().from(jobs)).toMatchObject([{ type: "maintenance", attempts: 2 }]);
});

test("shared last slot, fixed window reset and 429 deferral across clients", async () => {
  const { api } = await login();
  const other = hevyClient(db, async () => "access-1");
  await db.update(rateWindows).set({ requests: 799 });
  const results = await Promise.allSettled([api.count(), other.count()]);
  expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
  await expect(other.count()).rejects.toThrow(RateLimited);
  await db.update(rateWindows).set({ startedAt: new Date(0) });
  fake.nextStatus = 429;
  await enqueue(db, { type: "read" });
  await runNext(db, { read: async () => { await api.count(); } });
  const [job] = await db.select().from(jobs);
  expect(job!.runAt.getTime()).toBeGreaterThan(Date.now() + 290_000);
  await expect(other.count()).rejects.toThrow(RateLimited);
  expect(fake.paths.filter(path => path.endsWith("/count"))).toHaveLength(2);
  await db.update(rateWindows).set({ startedAt: new Date(0), blockedUntil: new Date(0) });
  await expect(other.count()).resolves.toEqual({ workout_count: 0 });
});

test("queue claims once, retries later and recovers stale locks; daily route fails closed", async () => {
  await enqueue(db, { type: "retry" });
  const retry = vi.fn(async () => { throw new Error(); });
  await Promise.all([runNext(db, { retry }), runNext(db, { retry })]);
  expect(retry).toHaveBeenCalledTimes(1);
  expect(await runNext(db, { retry })).toBe(false);
  await db.update(jobs).set({ runAt: new Date(0), lockedAt: new Date(0) });
  expect(await runNext(db, { retry: async () => {} })).toBe(true);
  expect(await db.select().from(jobs)).toHaveLength(0);
  expect((await cron(new Request(base))).status).toBe(401);
  expect((await cron(new Request(base, { headers: { authorization: "Bearer fake-cr0n" } }))).status).toBe(401);
  expect((await daily()).status).toBe(200);
  vi.stubEnv("CRON_SECRET", "");
  expect((await daily()).status).toBe(401);
});
