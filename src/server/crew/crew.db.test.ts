import { randomBytes, randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { eq, inArray, like } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { DELETE, GET, HEAD, OPTIONS, PATCH, POST, PUT } from "../../app/api/crew/route";
import { GET as soloRead, POST as soloWrite } from "../../app/api/live/route";
import { GET as soloSession } from "../../app/api/auth/session/route";
import { DELETE as deleteAccount } from "../../app/api/auth/friend/route";
import { CREW_CAPACITY } from "../../config/crew";
import { CALLS, DAY_MS, ODDS, POINTS, RULE_VERSION, RUST, WEEK } from "../../core/config";
import { rustValue } from "../../core/rust/value";
import { dayBounds, weekBounds } from "../../core/time";
import { friendCookie, issueSession, joinKey, sessionCookie } from "../auth/connection";
import {
  calls, connections, crews, exercises, jobs, ledger, lines, memberships, pauses, ringLifts,
  rateWindows, reactions, sessions, sets, shares, users, workouts,
} from "../db/schema";
import { db } from "../db/test";
import { daily } from "../jobs/daily";
import { live } from "../live/service";
import { disconnect } from "../live/disconnect";
import { settle } from "../live/settle";
import { loadState } from "../live/state";
import { maintainCrew } from "./balances";

const origin = "https://crew.test";
const prefix = "TestCrew-";
const created: string[] = [];
beforeEach(() => {
  vi.stubEnv("CREW_ENABLED", "true");
  vi.stubEnv("HEVY_REDIRECT_URI", origin + "/api/auth/callback");
});
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await db.delete(rateWindows).where(like(rateWindows.key, "crew:%"));
  await db.delete(users).where(like(users.displayName, prefix + "%"));
  await db.delete(crews).where(inArray(crews.id, created.splice(0)));
});

function request(cookie = "", method = "GET", body?: object, path = "", site = origin) {
  return new NextRequest(origin + "/api/crew" + path, {
    method, headers: { origin: site, cookie, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}
const post = (cookie: string, body: object) => POST(request(cookie, "POST", body));
const get = (cookie: string, crewId: string) => GET(request(cookie, "GET", undefined, "?crewId=" + crewId));
const join = (token: string, displayName = prefix + "friend", cookie = "") =>
  post(cookie, { action: "join", token, displayName, ...(cookie
    ? { joinKey: joinKey(cookie.split("=")[1]!) } : { newFriend: true }) });
const share = (cookie: string, crewId: string, market: string, enabled = true) =>
  post(cookie, { action: "share", crewId, market, enabled });

async function lifter(name = "lifter") {
  const [user] = await db.insert(users).values({
    displayName: prefix + name, unit: "kg", timeZone: "UTC",
  }).returning();
  const userId = user!.id;
  await db.insert(connections).values({
    userId, hevyUserId: randomUUID(), accessTokenEncrypted: "unused",
    refreshTokenEncrypted: "unused", expiresAt: new Date(),
  });
  const token = await db.transaction(tx => issueSession(tx, userId));
  return { userId, cookie: sessionCookie() + "=" + token };
}

async function create(cookie: string) {
  const response = await post(cookie, { action: "create" });
  expect(response.status).toBe(200);
  const { crewId, invitePath } = await response.json();
  created.push(crewId);
  const link = new URL(invitePath, origin);
  expect(link.pathname).toBe("/join");
  expect(link.search).toBe("");
  return { crewId: crewId as string, token: link.hash.slice(1) };
}

async function friend(token: string) {
  const response = await join(token);
  expect(response.status).toBe(200);
  const header = response.headers.get("set-cookie")!;
  expect(header).toMatch(/HttpOnly/i);
  expect(header).toMatch(/SameSite=lax/i);
  return header.split(";")[0]!;
}

test.each(["invite", "leave"])("%s rotates the invite while a crew ledger insert is uncommitted", async action => {
  const owner = await lifter();
  const { crewId } = await create(owner.cookie);
  const [before] = await db.select().from(crews).where(eq(crews.id, crewId));
  let rotation: ReturnType<typeof post>;
  const finished = await db.transaction(async tx => {
    await tx.insert(ledger).values({
      userId: owner.userId, crewId, amount: 0, reason: "carried_forward",
      idempotencyKey: randomUUID(), createdAt: new Date(),
    });
    // The insert holds KEY SHARE until this transaction exits. Bound the
    // wait so a conflicting rotation can finish before test cleanup.
    rotation = post(owner.cookie, { action, crewId });
    return Promise.race([rotation.then(() => true), delay(1500, false, { ref: false })]);
  });
  expect((await rotation!).status).toBe(200);
  expect(finished).toBe(true);
  const [after] = await db.select().from(crews).where(eq(crews.id, crewId));
  expect(after!.inviteToken).not.toBe(before!.inviteToken);
  await expect(db.insert(crews).values({ inviteToken: after!.inviteToken }))
    .rejects.toMatchObject({ cause: { code: "23505" } });
});

test("joins serialize on the crew, including the owner and retries at capacity", async () => {
  const owner = await lifter();
  const { crewId, token } = await create(owner.cookie);
  const attempts = await Promise.all(Array.from({ length: CREW_CAPACITY + 1 }, (_, i) =>
    join(token, prefix + i)));
  expect(attempts.filter(r => r.status === 200)).toHaveLength(CREW_CAPACITY - 1);
  expect(attempts.filter(r => r.status === 409)).toHaveLength(2);
  expect((await join(token, "ignored", owner.cookie)).status).toBe(200);
  expect(await db.select().from(memberships).where(eq(memberships.crewId, crewId))).toHaveLength(CREW_CAPACITY);
  expect(await db.select().from(users).where(like(users.displayName, prefix + "%"))).toHaveLength(CREW_CAPACITY);
});

test("a Hevy join needs the session shown, even with identical display names or no account query", async () => {
  const owner = await lifter();
  const { crewId, token } = await create(owner.cookie);
  const shown = await lifter("same");
  const current = await lifter("same");
  const action = { action: "join", token };
  const stale = { ...action, joinKey: joinKey(shown.cookie.split("=")[1]!) };
  for (const path of ["?account=hevy", ""]) {
    for (const body of [action, stale, { ...action, newFriend: true, displayName: prefix + "guest" }]) {
      const response = await POST(request(current.cookie, "POST", body, path));
      expect(response.status).toBe(409);
      expect(await response.json()).toEqual({ error: "Your sign-in changed. Reload to check who will join." });
      expect(response.headers.has("set-cookie")).toBe(false);
    }
  }
  expect((await POST(request("", "POST", stale, "?account=hevy"))).status).toBe(401);
  expect(await db.select().from(memberships).where(eq(memberships.crewId, crewId))).toHaveLength(1);
  expect((await POST(request(shown.cookie, "POST", stale, "?account=hevy"))).status).toBe(200);
  expect((await get(shown.cookie, crewId)).status).toBe(200);
  expect((await get(current.cookie, crewId)).status).toBe(404);
});

test("a fresh Hevy session for the same account requires a new join key", async () => {
  const { crewId, token } = await create((await lifter()).cookie);
  const member = await lifter("member");
  const fresh = await db.transaction(tx => issueSession(tx, member.userId));
  const cookie = sessionCookie() + "=" + fresh;
  const submit = (key: string) => POST(request(cookie, "POST", {
    action: "join", token, joinKey: key,
  }, "?account=hevy"));
  const stale = await submit(joinKey(member.cookie.split("=")[1]!));
  expect(stale.status).toBe(409);
  expect(await stale.json()).toEqual({ error: "Your sign-in changed. Reload to check who will join." });
  expect((await get(cookie, crewId)).status).toBe(404);
  expect((await submit(joinKey(fresh))).status).toBe(200);
  expect((await get(cookie, crewId)).status).toBe(200);
});

test("creation and renewal share a per-account window and concurrent renewals take one remaining slot", async () => {
  const owner = await lifter();
  const { crewId } = await create(owner.cookie);
  const renew = () => post(owner.cookie, { action: "invite", crewId });
  for (let i = 0; i < 8; i++) expect((await renew()).status).toBe(200);
  const attempts = await Promise.all([renew(), renew()]);
  expect(attempts.map(r => r.status).sort()).toEqual([200, 429]);
  const token = (await attempts.find(r => r.ok)!.json()).invitePath.split("#")[1];
  expect((await post(owner.cookie, { action: "create" })).status).toBe(429);
  expect((await join(token)).status).toBe(200);
  await create((await lifter("other")).cookie);
  await db.update(rateWindows).set({ startedAt: new Date(0) }).where(eq(rateWindows.key, "crew:invite:" + owner.userId));
  expect((await renew()).status).toBe(200);
  await disconnect(db, owner.userId);
  expect(await db.select().from(rateWindows).where(like(rateWindows.key, "%" + owner.userId))).toEqual([]);
});

test("invalid names and unknown or rotated invites leave the last anonymous join slot available", async () => {
  const owner = await lifter();
  const { crewId, token } = await create(owner.cookie);
  const renewed = await (await post(owner.cookie, { action: "invite", crewId })).json();
  const current = renewed.invitePath.split("#")[1];
  const anonymous = eq(rateWindows.key, "crew:join:anonymous");
  await db.insert(rateWindows).values({ key: "crew:join:anonymous", startedAt: new Date(), requests: 59 });
  expect((await join("invalid")).status).toBe(404);
  expect((await join(token)).status).toBe(404);
  expect((await join("")).status).toBe(400);
  expect((await join(current, "   ")).status).toBe(400);
  expect(await db.select().from(rateWindows).where(anonymous)).toMatchObject([{ requests: 59 }]);
  expect((await join(current)).status).toBe(200);
  expect((await join(current)).status).toBe(429);
  expect((await join(token)).status).toBe(404);
  expect((await join(current, "   ")).status).toBe(400);
});

test("anonymous join limits are independent of signed-in accounts and invite issuance", async () => {
  const owner = await lifter();
  const { crewId, token } = await create(owner.cookie);
  const guest = await friend(token);
  const [user] = await db.select().from(users).where(eq(users.displayName, prefix + "friend"));
  const anonymous = eq(rateWindows.key, "crew:join:anonymous");
  await db.update(rateWindows).set({ requests: 60 }).where(anonymous);
  const blocked = await join(token);
  expect(blocked.status).toBe(429);
  expect(blocked.headers.get("retry-after")).toBe("60");
  expect(blocked.headers.get("cache-control")).toBe("no-store");
  expect(blocked.headers.has("set-cookie")).toBe(false);
  expect(await db.select().from(memberships).where(eq(memberships.crewId, crewId))).toHaveLength(2);
  expect((await join(token, "ignored", guest)).status).toBe(200);
  await db.update(rateWindows).set({ requests: 60 }).where(eq(rateWindows.key, "crew:join:" + user!.id));
  expect((await join("invalid", "ignored", guest)).status).toBe(404);
  expect((await join(token, "ignored", guest)).status).toBe(429);
  await create(guest);
  expect((await DELETE(request(guest, "DELETE"))).status).toBe(200);
  expect(await db.select().from(rateWindows).where(like(rateWindows.key, "%" + user!.id))).toEqual([]);
  await db.update(rateWindows).set({ startedAt: new Date(0) }).where(anonymous);
  expect((await join(token)).status).toBe(200);
});

test("RT27: disabling crews hides existing memberships on every handler", async () => {
  const owner = await lifter();
  const { crewId, token } = await create(owner.cookie);
  const cookie = await friend(token);
  await share(owner.cookie, crewId, "lift");
  await seed(owner.userId);
  expect(await (await get(cookie, crewId)).text()).toContain("Press");
  vi.stubEnv("CREW_ENABLED", undefined);
  for (const response of [
    await GET(request(owner.cookie)), await get(cookie, crewId), await join(token),
    await post(owner.cookie, { action: "invite", crewId }), await share(owner.cookie, crewId, "lift"),
    await DELETE(request(cookie, "DELETE")), await POST(request("", "POST", {}, "", "https://other.test")),
    await HEAD(request(cookie, "HEAD")), await OPTIONS(request("", "OPTIONS")),
    await PUT(request(cookie, "PUT")), await PATCH(request(cookie, "PATCH")),
  ]) {
    expect(response.status).toBe(404);
    expect(await response.json()).toBeNull();
  }
  expect(await (await soloSession(request(owner.cookie))).json()).toEqual({
    userId: owner.userId, canOpenLines: true, message: null,
  });
});

test("only the owner can renew the invite, and outsiders cannot read or change shares", async () => {
  const owner = await lifter();
  const other = await lifter("other");
  const { crewId, token } = await create(owner.cookie);
  expect(Buffer.from(token, "base64url").length).toBeGreaterThanOrEqual(32);
  expect((await db.select().from(crews).where(eq(crews.id, crewId)))[0]!.inviteToken).not.toBe(token);
  expect((await get(other.cookie, crewId)).status).toBe(404);
  expect((await share(other.cookie, crewId, "week")).status).toBe(404);
  expect((await join(crewId)).status).toBe(404);
  expect((await join(token, "   ")).status).toBe(400);
  expect((await POST(request(owner.cookie, "POST", { action: "create" }, "", "https://other.test"))).status).toBe(403);
  expect((await post("", { action: "create" })).status).toBe(401);
  const invite = { action: "invite", crewId };
  const renewed = await (await post(owner.cookie, invite)).json();
  const next = new URL(renewed.invitePath, origin).hash.slice(1);
  expect(next).not.toBe(token);
  expect((await join(token)).status).toBe(404);
  expect((await join(next, "ignored", other.cookie)).status).toBe(200);
  expect((await post(other.cookie, invite)).status).toBe(404);
  expect(await (await get(other.cookie, crewId)).text()).not.toContain(next);
  expect((await share(owner.cookie, crewId, "history")).status).toBe(400);
  expect((await DELETE(request(owner.cookie, "DELETE"))).status).toBe(403);
});

test("a friend session works only for crews, expires, and can delete only itself", async () => {
  const owner = await lifter();
  const { crewId, token } = await create(owner.cookie);
  const cookie = await friend(token);
  expect(await (await GET(request(cookie))).json()).toMatchObject({
    connected: false, crews: [{ crewId, role: "member" }],
  });
  expect((await share(cookie, crewId, "week")).status).toBe(403);
  for (const candidate of [cookie, sessionCookie() + "=" + cookie.split("=")[1]]) {
    expect((await soloRead(request(candidate))).status).toBe(401);
    expect((await soloWrite(request(candidate, "POST", { action: "pause" }))).status).toBe(401);
    expect((await soloSession(request(candidate))).status).toBe(401);
  }
  const [user] = await db.select().from(users).where(eq(users.displayName, prefix + "friend"));
  expect(await db.select().from(connections).where(eq(connections.userId, user!.id))).toEqual([]);
  expect((await DELETE(request(cookie, "DELETE", { userId: owner.userId }))).status).toBe(200);
  expect((await get(cookie, crewId)).status).toBe(401);
  expect(await db.select().from(users).where(eq(users.id, user!.id))).toEqual([]);
  expect((await get(owner.cookie, crewId)).status).toBe(200);
  const second = await friend(token);
  const [row] = await db.select().from(users).where(eq(users.displayName, prefix + "friend"));
  await db.update(sessions).set({ expiresAt: new Date(0) }).where(eq(sessions.userId, row!.id));
  expect((await get(second, crewId)).status).toBe(401);
});

test("both cookies keep independent memberships reachable and DELETE uses only the friend", async () => {
  const owner = await lifter();
  const first = await create(owner.cookie);
  const guest = await friend(first.token);
  const connected = await lifter("connected");
  const second = await create(connected.cookie);
  const both = guest + "; " + connected.cookie;
  const index = await (await GET(request(both))).json();
  expect(index.crews).toEqual(expect.arrayContaining([
    { crewId: first.crewId, role: "member", account: "friend" },
    { crewId: second.crewId, role: "owner", account: "hevy" },
  ]));
  expect((await get(both, first.crewId)).status).toBe(200);
  expect((await get(both, second.crewId)).status).toBe(200);
  expect((await join(first.token, "ignored", connected.cookie)).status).toBe(200);
  const path = "?crewId=" + first.crewId + "&account=friend";
  const view = await (await GET(request(both, "GET", undefined, path))).json();
  expect(view.members[view.selfIndex].displayName).toBe(prefix + "friend");
  expect((await POST(request(both, "POST", {
    action: "share", crewId: first.crewId, market: "lift", enabled: true,
  }, "?account=friend"))).status).toBe(403);
  const response = await DELETE(request(both, "DELETE"));
  expect(response.status).toBe(200);
  expect(response.headers.get("set-cookie")).toContain(friendCookie() + "=;");
  expect((await get(guest, first.crewId)).status).toBe(401);
  expect((await GET(request(both, "GET", undefined, path))).status).toBe(401);
  expect((await soloSession(request(both))).status).toBe(200);
  expect((await get(both, second.crewId)).status).toBe(200);
});

test("friend self-deletion stays available with crews disabled and transfers ownership", async () => {
  const owner = await lifter();
  const guest = await friend((await create(owner.cookie)).token);
  const { crewId, token } = await create(guest);
  await join(token, "ignored", owner.cookie);
  const both = owner.cookie + "; " + guest;
  vi.stubEnv("CREW_ENABLED", "false");
  const path = "/../auth/friend";
  expect((await deleteAccount(request(both, "DELETE", {}, path, "https://other.test"))).status).toBe(403);
  const forged = owner.cookie.replace(sessionCookie(), friendCookie());
  expect((await deleteAccount(request(forged, "DELETE", {}, path))).status).toBe(401);
  expect((await deleteAccount(request(both, "DELETE", {}, path))).status).toBe(200);
  expect(await db.select().from(users).where(eq(users.displayName, prefix + "friend"))).toEqual([]);
  expect((await soloSession(request(both))).status).toBe(200);
  expect((await get(both, crewId)).status).toBe(404);
  vi.stubEnv("CREW_ENABLED", "true");
  expect((await post(both, { action: "invite", crewId })).status).toBe(200);
});

test("owners can clear a specific member, invalidating the link without resetting points on rejoin", async () => {
  const owner = await lifter();
  const { crewId, token } = await create(owner.cookie);
  const member = await lifter("member");
  await join(token, "ignored", member.cookie);
  await share(member.cookie, crewId, "week");
  const view = await (await get(owner.cookie, crewId)).json();
  const [{ memberId, index }] = view.removable;
  expect(view.members[index].displayName).toBe(prefix + "member");
  expect(JSON.stringify(view)).not.toContain(member.userId);
  expect((await (await get(member.cookie, crewId)).json()).removable).toBeUndefined();
  const remove = { action: "remove", crewId, memberId };
  expect((await post(member.cookie, remove)).status).toBe(404);
  expect((await post(owner.cookie, { ...remove, crewId: (await create(owner.cookie)).crewId })).status).toBe(404);
  expect((await post(owner.cookie, remove)).status).toBe(200);
  expect((await get(member.cookie, crewId)).status).toBe(404);
  expect((await share(member.cookie, crewId, "week")).status).toBe(404);
  const history = await db.select().from(shares).where(eq(shares.lifterId, member.userId));
  expect(history).toMatchObject([{ crewId, market: "week", disabledAt: expect.any(Date) }]);
  expect((await join(token)).status).toBe(404);
  const { invitePath } = await (await post(owner.cookie, { action: "invite", crewId })).json();
  expect((await join(invitePath.split("#")[1], "ignored", member.cookie)).status).toBe(200);
  expect((await (await get(member.cookie, crewId)).json()).sharing).toEqual([]);
  expect(await db.select().from(ledger).where(eq(ledger.userId, member.userId))).toHaveLength(1);
});

test("concurrent departures leave one owner who can invite, and the last departure closes the crew", async () => {
  const owner = await lifter();
  const { crewId, token } = await create(owner.cookie);
  const other = await friend(token);
  const remaining = await friend(token);
  const leave = { action: "leave", crewId };
  const responses = await Promise.all([post(owner.cookie, leave), post(other, leave)]);
  expect(responses.map(r => r.status)).toEqual([200, 200]);
  expect((await get(owner.cookie, crewId)).status).toBe(404);
  expect((await join(token)).status).toBe(404);
  const invite = await post(remaining, { action: "invite", crewId });
  expect(invite.status).toBe(200);
  expect((await post(remaining, leave)).status).toBe(200);
  expect((await join((await invite.json()).invitePath.split("#")[1])).status).toBe(404);
});

test("a reachable successor can clear an expired friend even when both have the same display name", async () => {
  const owner = await lifter();
  const { crewId, token } = await create(owner.cookie);
  const guests = [await friend(token), await friend(token)];
  const rows = await db.select().from(users).where(eq(users.displayName, prefix + "friend")).orderBy(users.id);
  // Expire the first member in the normal tie-break order.
  await db.update(sessions).set({ expiresAt: new Date(0) }).where(eq(sessions.userId, rows[0]!.id));
  const live = (await get(guests[0]!, crewId)).status === 200 ? guests[0]! : guests[1]!;
  await disconnect(db, owner.userId);
  const view = await (await get(live, crewId)).json();
  expect(view.removable).toHaveLength(1);
  expect((await post(live, { action: "remove", crewId, memberId: view.removable[0].memberId })).status).toBe(200);
  expect(await db.select().from(memberships).where(eq(memberships.crewId, crewId))).toEqual([
    { crewId, userId: rows[1]!.id, role: "owner" },
  ]);
});

async function seed(lifterId: string) {
  const templateId = "private-template";
  const workoutId = "private-workout";
  const days = RUST.graceDays + RUST.daysPerPoint + 1;
  const startTime = new Date(Date.now() - days * DAY_MS);
  await db.insert(exercises).values({ lifterId, templateId, title: "Press", type: "weight_reps" });
  await db.insert(workouts).values({ lifterId, id: workoutId, startTime, updatedAt: startTime });
  await db.insert(sets).values({ lifterId, workoutId, id: "private-set", templateId, type: "normal", reps: 6 });
  await db.insert(ringLifts).values({ lifterId, templateId, addedAt: startTime });
  const terms = {
    lifterId, timeZone: "UTC", unit: "kg", ruleVersion: RULE_VERSION, openedAt: startTime,
    expiresAt: new Date(Date.now() + DAY_MS), odds: { over: ODDS.even, under: ODDS.even },
  } as const;
  const rows = await db.insert(lines).values([
    { ...terms, market: "lift", templateId, line: 7.5, calledKg: 45, estimate: 7.8 },
    { ...terms, market: "exercise_volume", templateId, line: 320.5 },
    { ...terms, market: "step_up", templateId, recentBestKg: 45, maxAllowedKg: 49.5 },
    { ...terms, market: "week", line: 3.5, goal: 4 },
    { ...terms, market: "session", line: 905.5, status: "settled", settledAt: new Date(),
      resultValue: 950, winner: "over", workoutId, evidence: [{ workoutId, setIds: ["private-set"] }] },
    { ...terms, market: "lift", templateId, status: "void", voidReason: "absence",
      resultValue: 123, settledAt: new Date(), workoutId },
    { ...terms, market: "session", status: "settled", settledAt: startTime, resultValue: 999 },
  ]).returning();
  return { rows, days };
}

test("a Week countdown keeps its scheduled expiry when a workout locks calls early", async () => {
  const { userId: lifterId, cookie } = await lifter();
  const { crewId, token } = await create(cookie);
  const viewer = await friend(token);
  await share(cookie, crewId, "week");
  const timeZone = "UTC";
  const { start, end } = weekBounds(Date.now(), timeZone);
  const monday = dayBounds(start, timeZone);
  const now = (start + monday.end) / 2;
  vi.spyOn(Date, "now").mockReturnValue(now);
  const [week] = await db.insert(lines).values({
    lifterId, market: "week", timeZone, unit: "kg", ruleVersion: RULE_VERSION,
    goal: WEEK.minGoal, line: WEEK.minGoal - WEEK.goalCapOffset,
    openedAt: new Date(start), locksAt: new Date(monday.end), expiresAt: new Date(end),
    odds: { over: ODDS.even, under: ODDS.even },
  }).returning();
  async function shared() {
    const view = await (await get(viewer, crewId)).json();
    return view.members.flatMap((m: { lines: unknown[] }) => m.lines)[0];
  }
  const before = await shared();
  expect(before).toMatchObject({ status: "open", scheduledExpiryMs: end });
  const startTime = new Date(now - 1);
  await db.insert(workouts).values({ lifterId, id: "private", startTime, updatedAt: new Date(now) });
  await db.transaction(async tx => settle(tx, await loadState(tx, lifterId)));
  const [updated] = await db.select().from(lines).where(eq(lines.id, week!.id));
  expect(updated).toMatchObject({ status: "open", locksAt: startTime });
  expect(await shared()).toEqual({ ...before, status: "closed" });
});

test("RT28: one crew's current grants control lines, results and ring, without history or pause details", async () => {
  const { userId, cookie } = await lifter();
  const { crewId, token } = await create(cookie);
  const other = await create(cookie);
  const viewer = await friend(token);
  expect((await join(other.token, "ignored", viewer)).status).toBe(200);
  async function read(id = crewId) {
    const response = await get(viewer, id);
    expect(response.headers.get("cache-control")).toContain("no-store");
    const text = await response.text();
    expect(text).not.toMatch(/private-|UTC|estimate|absence|voidReason|workout|evidence|history|notes|days|addedAt|settledAt|openedAt|closesAt|locksAt|expiresAt|\d{4}-\d\d-\d\dT/i);
    const view = JSON.parse(text);
    expect(view.sharing).toEqual([]);
    const lifter = view.members.find((m: { displayName: string }) => m.displayName === prefix + "lifter");
    expect(lifter.lines ?? []).not.toContainEqual(expect.objectContaining({ resultValue: 999 }));
    return lifter;
  }
  const hidden = { displayName: prefix + "lifter", lines: [], ring: [] };
  expect(await read()).toEqual(hidden);
  const markets = ["lift", "session", "exercise_volume", "step_up", "week", "ring"];
  for (const market of markets) expect((await share(cookie, crewId, market)).status).toBe(200);
  const { days } = await seed(userId);
  expect(await read(other.crewId)).toEqual(hidden);
  const visible = await read();
  const preview = await (await get(cookie, crewId)).json();
  expect(preview.sharing).toEqual([...markets].sort());
  expect(preview.members[preview.selfIndex]).toEqual(visible);
  expect(visible.ring).toEqual([{ exercise: "Press", value: rustValue(days) }]);
  expect(visible.lines).toHaveLength(markets.length);
  expect(visible.lines.map((line: { market: string }) => line.market).sort()).toEqual(
    ["lift", "lift", "exercise_volume", "step_up", "week", "session"].sort(),
  );
  expect(visible.lines).toContainEqual(expect.objectContaining({ market: "session", resultValue: 950, winner: "over" }));
  expect(visible.lines).toContainEqual(expect.objectContaining({ market: "lift", exercise: "Press", calledKg: 45 }));
  expect(visible.lines.find((l: { status: string }) => l.status === "void")).toMatchObject({ resultValue: null });
  const lift = visible.lines.find((l: { market: string; status: string }) => l.market === "lift" && l.status === "open");
  await db.update(lines).set({ locksAt: new Date(Date.now() - DAY_MS) }).where(eq(lines.id, lift.id));
  expect((await read()).lines).toContainEqual({ ...lift, status: "closed" });
  await db.update(lines).set({ locksAt: null, expiresAt: new Date(0) }).where(eq(lines.id, lift.id));
  expect((await read()).lines).toContainEqual({ ...lift, status: "closed", scheduledExpiryMs: 0 });
  for (const market of markets) {
    expect((await share(cookie, crewId, market, false)).status).toBe(200);
    const current = await read();
    expect(current.lines).not.toContainEqual(expect.objectContaining({ market }));
    if (market !== "ring") expect(current.ring).toEqual(visible.ring);
  }
  expect(await read()).toEqual(hidden);
  await Promise.all([share(cookie, crewId, "lift"), share(cookie, crewId, "lift")]);
  expect((await read()).lines).toHaveLength(1);
  await share(cookie, crewId, "ring");
  await db.insert(pauses).values({ lifterId: userId, start: new Date() });
  expect(await read()).toEqual({ displayName: prefix + "lifter", status: "paused" });
  expect(await read(other.crewId)).toEqual(hidden);
});

test("disconnect removes shared data and folds friends' settled and refunded calls into points only", async () => {
  const { userId, cookie } = await lifter();
  const { crewId, token } = await create(cookie);
  const viewer = await friend(token);
  await share(cookie, crewId, "session");
  await share(cookie, crewId, "lift");
  const { rows } = await seed(userId);
  const [caller] = await db.select().from(users).where(eq(users.displayName, prefix + "friend"));
  const account = { userId: caller!.id, crewId, createdAt: new Date() };
  const stake = POINTS.stakes[0];
  for (const line of [rows[0]!, rows.find(l => l.status === "settled")!]) {
    const [call] = await db.insert(calls).values({
      lineId: line.id, crewId, callerId: caller!.id, placedAt: new Date(), stake,
      side: "under", result: line.status === "settled" ? "loss" : null,
    }).returning();
    await db.insert(ledger).values({ ...account, reason: "stake", amount: -stake,
      callId: call!.id, idempotencyKey: call!.id });
  }
  await disconnect(db, userId);
  expect((await join(token)).status).toBe(404);
  expect((await post(viewer, { action: "invite", crewId })).status).toBe(200);
  expect((await (await get(viewer, crewId)).json()).members).toEqual([
    { displayName: caller!.displayName, lines: [], ring: [] },
  ]);
  expect(await db.select().from(shares).where(eq(shares.crewId, crewId))).toEqual([]);
  expect(await db.select().from(calls).where(eq(calls.crewId, crewId))).toEqual([]);
  const remaining = await db.select().from(ledger).where(eq(ledger.crewId, crewId));
  expect(remaining.map(e => e.reason).sort()).toEqual(["carried_forward", "opening_balance"]);
  expect(remaining.reduce((sum, e) => sum + e.amount, 0)).toEqual(POINTS.start - stake);
  expect(JSON.stringify(remaining)).not.toContain(userId);
});

const monday = Date.parse("2090-01-02T08:00:00Z");
const stake = POINTS.stakes[0];

async function sharedSession(start = monday) {
  const clock = vi.spyOn(Date, "now").mockReturnValue(start);
  const owner = await lifter();
  const { crewId, token } = await create(owner.cookie);
  const guest = await friend(token);
  const [member] = await db.select().from(users).where(eq(users.displayName, prefix + "friend"));
  await share(owner.cookie, crewId, "session");
  const [line] = await db.insert(lines).values({
    lifterId: owner.userId, market: "session", timeZone: "UTC", unit: "kg", ruleVersion: RULE_VERSION,
    openedAt: new Date(start), expiresAt: new Date(start + CALLS.noShowMs), line: 500.5,
    odds: { over: ODDS.even, under: ODDS.even },
  }).returning();
  const call = { action: "call", lineId: line!.id, crewId, side: "under", stake };
  const view = async (cookie = guest) => (await get(cookie, crewId)).json();
  return { clock, owner, crewId, guest, member: member!, call, view, token };
}

async function training(lifterId: string, id: string, at: number) {
  const templateId = "press";
  const startTime = new Date(at);
  await db.insert(exercises).values({ lifterId, templateId, type: "weight_reps", title: "Press" }).onConflictDoNothing();
  await db.insert(workouts).values({ lifterId, id, startTime, updatedAt: startTime });
  await db.insert(sets).values(Array.from({ length: RUST.minSets }, (_, index) => ({
    lifterId, workoutId: id, id: String(index), templateId, type: "normal" as const, reps: RUST.minReps, weightKg: 20,
  })));
}

async function entries(crewId: string, userId: string) {
  return (await db.select().from(ledger).where(eq(ledger.crewId, crewId))).filter(e => e.userId === userId);
}

test("outsiders and removed members cannot read or change a crew even with valid line and member IDs", async () => {
  const { owner, guest, crewId, call, token, view } = await sharedSession();
  const outsider = await lifter("outsider");
  const react = { ...call, action: "react", reaction: "ink" };
  expect((await post(guest, react)).status).toBe(200);
  const [{ memberId }] = (await view(owner.cookie)).removable;
  const remove = { action: "remove", memberId, crewId };
  expect((await post(owner.cookie, remove)).status).toBe(200);
  for (const cookie of [outsider.cookie, guest]) {
    expect((await get(cookie, crewId)).status).toBe(404);
    expect((await (await GET(request(cookie))).json()).crews).toEqual([]);
    for (const body of [call, react, remove, { action: "invite", crewId }, { action: "leave", crewId }]) {
      expect((await post(cookie, body)).status).toBe(404);
    }
  }
  expect((await join(token, "ignored", guest)).status).toBe(404);
  expect(await db.select().from(reactions).where(eq(reactions.crewId, crewId))).toEqual([]);
  expect(await db.select().from(calls).where(eq(calls.crewId, crewId))).toEqual([]);
});

test("crew calls require membership and sharing, hide picks by crew and reserve one stake", async () => {
  const { owner, guest, member, call, crewId, view } = await sharedSession();
  const outsider = await lifter("outsider");
  expect((await post(outsider.cookie, call)).status).toBe(404);
  expect((await post(owner.cookie, call)).status).toBe(400);
  const other = await create(owner.cookie);
  await join(other.token, "ignored", guest);
  expect((await post(guest, { ...call, crewId: other.crewId })).status).toBe(404);
  await share(owner.cookie, other.crewId, "session");
  for (const invalid of [{ side: "other" }, { stake: -stake }]) {
    expect((await post(guest, { ...call, ...invalid })).status).toBe(400);
  }
  const results = await Promise.all([post(guest, { ...call, callerId: owner.userId }), post(guest, call)]);
  expect(results.map(r => r.status).sort()).toEqual([200, 400]);
  expect(await db.select().from(calls).where(eq(calls.lineId, call.lineId))).toMatchObject([
    { crewId, callerId: member.id, side: "under", stake },
  ]);
  async function card() {
    const data = await view(owner.cookie);
    return data.members[data.selfIndex].lines[0];
  }
  expect((await card()).calls).toEqual([]);
  expect((await post(owner.cookie, { ...call, side: "over" })).status).toBe(200);
  expect((await card()).calls).toMatchObject([
    { name: member.displayName, side: "under", self: false },
    { name: prefix + "lifter", side: "over", self: true },
  ]);
  expect((await post(guest, { ...call, crewId: other.crewId })).status).toBe(400);
  const hidden = await (await get(guest, other.crewId)).json();
  expect(hidden.members.flatMap((m: { lines: unknown[] }) => m.lines)[0].calls).toEqual([]);
  expect(hidden.standings.every((s: { points: number }) => s.points === POINTS.start)).toBe(true);
  expect((await view()).standings.every((s: { points: number }) => s.points === POINTS.start - stake)).toBe(true);
  expect(await live(db, owner.userId)).toMatchObject({ balance: POINTS.start });
  await share(owner.cookie, crewId, "session", false);
  expect(await card()).toBeUndefined();
});

test("reactions accept only fixed IDs, replace one per member and obey the current grant", async () => {
  const { owner, guest, crewId, call, view } = await sharedSession();
  const react = { action: "react", lineId: call.lineId, crewId, reaction: "ink" };
  for (const reaction of ["free text", "constructor", ["ink"]]) {
    expect((await post(guest, { ...react, reaction })).status).toBe(400);
  }
  expect((await post(guest, react)).status).toBe(200);
  expect((await post(guest, { ...react, reaction: "bold", text: "ignored" })).status).toBe(200);
  const data = await view(owner.cookie);
  expect(data.members[data.selfIndex].lines[0].replies).toEqual([
    { name: prefix + "friend", reaction: "bold", self: false },
  ]);
  await expect(db.$client`update reactions set reaction = 'invalid' where crew_id = ${crewId}`)
    .rejects.toMatchObject({ code: "23514" });
  await share(owner.cookie, crewId, "session", false);
  expect((await post(guest, react)).status).toBe(404);
  vi.stubEnv("CREW_ENABLED", "false");
  expect((await post(guest, react)).status).toBe(404);
  expect((await post(guest, call)).status).toBe(404);
});

test.each(["late", "deleted", "final", "next season"])("RT6/7/8/29 and D17: %s crew settlement", async scenario => {
  const start = scenario === "next season" ? Date.parse("2090-01-31T23:59:58Z") : monday;
  const { clock, owner, guest, member, crewId, call, view } = await sharedSession(start);
  clock.mockReturnValue(start + 1000);
  expect((await post(guest, call)).status).toBe(200);
  await training(owner.userId, "test-session", scenario === "late" ? start : Date.now());
  await Promise.all([live(db, owner.userId), live(db, owner.userId)]);
  const paid = await entries(crewId, member.id);
  expect(paid.filter(e => e.reason === "payout")).toHaveLength(scenario === "late" ? 0 : 1);
  if (scenario !== "late") {
    const occurredAt = Date.now() + CALLS.editWindowMs + Number(scenario === "final");
    clock.mockReturnValue(occurredAt);
    const event = { id: "delete", kind: "delete", workoutId: "test-session", occurredAt } as const;
    await db.transaction(async tx => {
      const state = await loadState(tx, owner.userId);
      await settle(tx, state, event);
      await settle(tx, state, event);
    });
  }
  const rows = await entries(crewId, member.id);
  expect(rows.filter(e => e.reason === "refund")).toHaveLength(Number(["late", "deleted"].includes(scenario)));
  expect(rows.filter(e => e.reason === "reversal")).toHaveLength(Number(scenario === "deleted"));
  const points = POINTS.start + (scenario === "final" ? stake * (ODDS.even - 1) : 0);
  expect(rows.reduce((sum, row) => sum + row.amount, 0)).toBe(points);
  expect((await view()).standings).toContainEqual(expect.objectContaining({ name: member.displayName, points }));
});

async function failingSettlement() {
  const session = await sharedSession();
  expect((await post(session.guest, session.call)).status).toBe(200);
  // A malformed Week line fails the lifter's calendar calculation. Keep
  // the account time zones valid so the crew balance checks can still run.
  await db.update(lines).set({ market: "week", goal: WEEK.minGoal, timeZone: "Invalid/Zone" })
    .where(eq(lines.id, session.call.lineId));
  return session;
}

test("a failed overdue settlement leaves the feed readable and other lifters' calls refundable", async () => {
  const { guest, member, crewId, call, clock, token } = await failingSettlement();
  const other = await lifter("other");
  await join(token, "ignored", other.cookie);
  await share(other.cookie, crewId, "session");
  const [healthy] = await db.insert(lines).values({
    lifterId: other.userId, market: "session", timeZone: "UTC", unit: "kg", ruleVersion: RULE_VERSION,
    openedAt: new Date(monday), expiresAt: new Date(monday + CALLS.noShowMs), line: 500.5,
    odds: { over: ODDS.even, under: ODDS.even },
  }).returning();
  expect((await post(guest, { ...call, lineId: healthy!.id })).status).toBe(200);
  clock.mockReturnValue(monday + CALLS.noShowMs);
  const response = await get(guest, crewId);
  expect(response.status).toBe(200);
  expect((await response.json()).standings)
    .toContainEqual(expect.objectContaining({ name: member.displayName, points: POINTS.start - stake }));
  expect(await db.select().from(calls).where(eq(calls.lineId, healthy!.id))).toMatchObject([{ result: "void" }]);
  expect(await db.select().from(calls).where(eq(calls.lineId, call.lineId))).toMatchObject([{ result: null }]);
});

test("crew maintenance commits top-ups and resets before reporting a settlement failure for retry", async () => {
  const { clock, member, crewId } = await failingSettlement();
  await db.insert(ledger).values({
    userId: member.id, crewId, amount: stake - POINTS.start, reason: "carried_forward",
    idempotencyKey: randomUUID(), createdAt: new Date(monday),
  });
  clock.mockReturnValue(monday + CALLS.noShowMs);
  await expect(maintainCrew(db, crewId)).rejects.toThrow(RangeError);
  expect((await entries(crewId, member.id)).filter(e => e.reason === "top_up"))
    .toMatchObject([{ amount: POINTS.topUpTo - stake }]);

  clock.mockReturnValue(Date.parse("2090-02-01T00:00:00Z"));
  vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    expect(await daily(db)).toBe(false);
    expect(await db.select().from(jobs).where(eq(jobs.type, "maintenance"))).toMatchObject([{ lockedAt: null }]);
    const rows = await entries(crewId, member.id);
    expect(rows.filter(e => e.reason === "season_reset")).toHaveLength(1);
    expect(rows.reduce((total, row) => total + row.amount, 0)).toBe(POINTS.start);
  } finally {
    await db.delete(jobs).where(eq(jobs.type, "maintenance"));
  }
});

test("daily checks each friend balance including outstanding stakes, and a read refunds overdue calls", async () => {
  const { owner, guest, member, crewId, call, clock, view } = await sharedSession();
  const other = await create(owner.cookie);
  await join(other.token, "ignored", guest);
  for (const id of [crewId, other.crewId]) {
    await db.insert(ledger).values({ userId: member.id, crewId: id, amount: stake - POINTS.start,
      reason: "carried_forward", idempotencyKey: randomUUID(), createdAt: new Date(monday) });
  }
  clock.mockReturnValue(monday + DAY_MS);
  expect((await post(guest, call)).status).toBe(200);
  expect((await post(owner.cookie, { ...call, side: "over" })).status).toBe(200);
  // A rejoin resumes the saved balance, so even an inactive balance needs maintenance.
  expect((await post(guest, { action: "leave", crewId: other.crewId })).status).toBe(200);
  clock.mockReturnValue(weekBounds(monday, "UTC").end);
  expect(await daily(db)).toBe(true);
  for (const id of [crewId, other.crewId]) {
    expect((await entries(id, member.id)).filter(e => e.reason === "top_up"))
      .toMatchObject([{ amount: POINTS.topUpTo - stake }]);
  }
  clock.mockReturnValue(monday + CALLS.noShowMs);
  expect((await view()).standings).toContainEqual(expect.objectContaining({ name: member.displayName, points: POINTS.topUpTo }));
  expect((await entries(crewId, member.id)).filter(e => e.reason === "refund")).toHaveLength(1);
  clock.mockReturnValue(Date.parse("2090-02-01T00:00:00Z"));
  expect(await daily(db)).toBe(true);
  for (const id of [crewId, other.crewId]) {
    const rows = await entries(id, member.id);
    expect(rows.filter(e => e.reason === "season_reset")).toHaveLength(1);
    expect(rows.reduce((sum, row) => sum + row.amount, 0)).toBe(POINTS.start);
  }
  expect((await join(other.token, "ignored", guest)).status).toBe(200);
  expect((await (await get(guest, other.crewId)).json()).standings)
    .toContainEqual(expect.objectContaining({ name: member.displayName, points: POINTS.start }));
});

test("goal awards survive deletion, shared rings pay once and disconnect compacts even former members' bonuses", async () => {
  vi.stubEnv("HEVY_TOKEN_KEY", randomBytes(32).toString("base64"));
  const { owner, guest, member, crewId, call, clock } = await sharedSession();
  const lifterId = owner.userId;
  const other = await create(owner.cookie);
  await join(other.token, "ignored", guest);
  await share(owner.cookie, crewId, "ring");
  await db.insert(ringLifts).values({ lifterId, templateId: "press", addedAt: new Date(monday) });
  await live(db, lifterId, { action: "goal", targetWorkouts: WEEK.minGoal });
  for (let i = 0; i < WEEK.minGoal; i++) await training(lifterId, "goal-" + i, monday + i);
  clock.mockReturnValue(monday + DAY_MS);
  await live(db, lifterId);
  await live(db, lifterId);
  for (const id of [crewId, other.crewId]) {
    for (const userId of [member.id, lifterId]) {
      const rows = await entries(id, userId);
      expect(rows.filter(e => e.reason === "goal_bonus")).toMatchObject([{ amount: WEEK.goalBonus }]);
      expect(rows.filter(e => e.reason === "ring").map(e => e.amount))
        .toEqual(userId === lifterId && id === crewId ? [RUST.fresh] : []);
    }
  }
  await db.delete(workouts).where(eq(workouts.lifterId, lifterId));
  await live(db, lifterId);
  await post(guest, { action: "leave", crewId: other.crewId });
  const [open] = await db.insert(lines).values({
    lifterId, market: "session", timeZone: "UTC", unit: "kg", ruleVersion: RULE_VERSION,
    openedAt: new Date(Date.now()), expiresAt: new Date(Date.now() + CALLS.noShowMs), line: 500.5,
    odds: { over: ODDS.even, under: ODDS.even },
  }).returning();
  expect((await post(guest, { ...call, lineId: open!.id })).status).toBe(200);
  await disconnect(db, lifterId);
  for (const id of [crewId, other.crewId]) {
    const rows = await entries(id, member.id);
    expect(rows.map(e => e.reason).sort()).toEqual(["carried_forward", "opening_balance"]);
    expect(rows.reduce((sum, row) => sum + row.amount, 0)).toBe(POINTS.start + WEEK.goalBonus);
    expect(JSON.stringify(rows)).not.toContain(lifterId);
  }
});

test("simultaneous calls on different lines cannot overdraw one crew balance", async () => {
  const { owner, guest, member, crewId, call, view } = await sharedSession();
  await share(owner.cookie, crewId, "lift");
  const [second] = await db.insert(lines).values({
    lifterId: owner.userId, market: "lift", templateId: "press", timeZone: "UTC", unit: "kg",
    ruleVersion: RULE_VERSION, openedAt: new Date(monday), expiresAt: new Date(monday + CALLS.noShowMs),
    line: 8.5, calledKg: 20, odds: { over: ODDS.even, under: ODDS.even },
  }).returning();
  await db.insert(ledger).values({
    userId: member.id, crewId, reason: "carried_forward", amount: stake - POINTS.start,
    createdAt: new Date(monday), idempotencyKey: randomUUID(),
  });
  const results = await Promise.all([post(guest, call), post(guest, { ...call, lineId: second!.id })]);
  expect(results.map(r => r.status).sort()).toEqual([200, 400]);
  expect((await view()).standings).toMatchObject([
    { name: prefix + "lifter", points: POINTS.start }, { name: member.displayName, points: 0 },
  ]);
});

test("a paused lifter refunds crew calls, hides the line and still settles a delayed pre-pause start", async () => {
  const { clock, owner, guest, member, crewId, call, view } = await sharedSession();
  expect((await post(guest, call)).status).toBe(200);
  clock.mockReturnValue(monday + DAY_MS);
  await live(db, owner.userId, { action: "pause" });
  expect((await entries(crewId, member.id)).filter(e => e.reason === "refund")).toMatchObject([{ amount: stake }]);
  expect((await post(guest, { ...call, action: "react", reaction: "ink" })).status).toBe(404);
  expect((await view()).members).toContainEqual({ displayName: prefix + "lifter", status: "paused" });
  const start = Date.now() - 1;
  clock.mockReturnValue(Date.now() + CALLS.editWindowMs + 1);
  await training(owner.userId, "delayed", start);
  await db.transaction(async tx => settle(tx, await loadState(tx, owner.userId), {
    kind: "sync", id: "sync", workoutId: "delayed", occurredAt: Date.now(),
  }));
  expect((await entries(crewId, member.id)).reduce((n, row) => n + row.amount, 0))
    .toBe(POINTS.start + stake * (ODDS.even - 1));
});

test("a read resets the crew month once and disconnect cannot refund a previous season's stake", async () => {
  const { clock, owner, guest, member, crewId, call, view } = await sharedSession(Date.parse("2090-01-31T23:59:59Z"));
  expect((await post(guest, call)).status).toBe(200);
  clock.mockReturnValue(Date.parse("2090-02-01T00:00:00Z"));
  for (const data of await Promise.all([view(), view()])) {
    expect(data.standings).toContainEqual(expect.objectContaining({ name: member.displayName, points: POINTS.start }));
  }
  await disconnect(db, owner.userId);
  const rows = await entries(crewId, member.id);
  expect(rows.filter(e => e.reason === "season_reset")).toHaveLength(1);
  expect(rows.reduce((sum, row) => sum + row.amount, 0)).toBe(POINTS.start);
});
