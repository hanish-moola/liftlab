import { NextRequest, NextResponse } from "next/server";
import { reactions } from "../../../components/crew/reactions";
import { crewEnabled } from "../../../config/crew";
import { friendCookie, friendSession, joinKey, sessionCookie, sessionSeconds, sessionStatus } from "../../../server/auth/connection";
import { cookieOptions } from "../../../server/auth/state";
import { crewActivity } from "../../../server/crew/activity";
import { reserveCrewRequest } from "../../../server/crew/limits";
import { depart, myCrews } from "../../../server/crew/membership";
import { createCrew, isCurrentInvite, joinCrew, markets, renewInvite, setSharing } from "../../../server/crew/service";
import { crewView } from "../../../server/crew/view";
import { database } from "../../../server/db";
import { Refused } from "../../../server/live/service";
import { DELETE as deleteFriend } from "../auth/friend/route";

function reply(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

function limited() {
  const response = reply({ error: "Too many attempts. Try again in a minute." }, 429);
  response.headers.set("Retry-After", "60");
  return response;
}

function validId(id: unknown): id is string {
  return typeof id === "string" && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id);
}

async function handle(request: NextRequest) {
  if (!crewEnabled()) return reply(null, 404);
  if (request.method === "DELETE") return deleteFriend(request);
  const read = request.method === "GET" || request.method === "HEAD";
  if (!read && request.method !== "POST") {
    return new NextResponse(null, {
      status: request.method === "OPTIONS" ? 204 : 405,
      headers: { Allow: "GET, HEAD, POST, DELETE, OPTIONS", "Cache-Control": "no-store" },
    });
  }
  if (!read) {
    const callback = process.env.HEVY_REDIRECT_URI;
    if (!callback || request.headers.get("origin") !== new URL(callback).origin) return reply(null, 403);
  }
  const db = database();
  const body = request.method === "POST" ? await request.json().catch(() => null) : null;
  const params = request.nextUrl.searchParams;
  const account = params.get("account");
  if (account !== null && account !== "hevy" && account !== "friend") return reply(null, 400);
  const hevyToken = request.cookies.get(sessionCookie())?.value;
  const friendToken = request.cookies.get(friendCookie())?.value;
  const [hevy, friend] = await Promise.all([
    account === "friend" ? null : sessionStatus(db, hevyToken),
    account === "hevy" ? null : friendSession(db, friendToken),
  ]);
  const viewer = hevy ?? friend;
  if (account && !viewer) return reply(null, 401);

  if (body?.action === "join") {
    const token = hevy ? hevyToken : friendToken;
    if (viewer && (body.newFriend === true || !token || body.joinKey !== joinKey(token))) {
      return reply({ error: "Your sign-in changed. Reload to check who will join." }, 409);
    }
    if (!viewer && body.joinKey !== undefined) return reply(null, 401);
    const name = typeof body.displayName === "string" ? body.displayName.trim() : "";
    if (typeof body.token !== "string" || !body.token ||
        (!viewer && (!name || name.length > 64 || /\p{Cc}/u.test(name)))) return reply(null, 400);
    if (!await isCurrentInvite(db, body.token)) return reply(null, 404);
    if (!await reserveCrewRequest(db, "join", viewer?.userId)) return limited();
    const joined = await joinCrew(db, body.token, viewer?.userId, name);
    if (!joined) return reply(null, 404);
    if (joined === "full") return reply({ error: "Crew is full." }, 409);
    const response = reply({ crewId: joined.crewId });
    if (joined.session) {
      response.cookies.set(friendCookie(), joined.session, { ...cookieOptions(), maxAge: sessionSeconds });
    }
    return response;
  }
  if (!viewer) return reply(null, 401);
  if (body?.action === "create") {
    if (!await reserveCrewRequest(db, "invite", viewer.userId)) return limited();
    const created = await createCrew(db, viewer.userId);
    return reply(created, created ? 200 : 401);
  }
  const id = read ? params.get("crewId") : body?.crewId;
  if (read && id === null) {
    return reply({ connected: !!hevy, crews: await myCrews(db, hevy?.userId, friend?.userId) });
  }
  if (!validId(id)) return reply(null, 400);
  const crewId = id.toLowerCase();
  // Prefer Hevy for overlapping memberships. An explicit account never
  // falls back to the other identity, even after session expiry.
  let { userId } = viewer;
  if (hevy && friend) {
    const crews = await myCrews(db, hevy.userId, friend.userId);
    if (!crews.some(c => c.crewId === crewId && c.account === "hevy")) userId = friend.userId;
  }
  if (read) {
    const view = await crewView(db, userId, crewId);
    return reply(view, view ? 200 : 404);
  }
  if (body.action === "call" || body.action === "react") {
    if (!validId(body.lineId)) return reply(null, 400);
    if (body.action === "call" && (typeof body.stake !== "number" ||
      (body.side !== "over" && body.side !== "under"))) return reply(null, 400);
    if (body.action === "react" && (typeof body.reaction !== "string" ||
      !Object.hasOwn(reactions, body.reaction))) return reply(null, 400);
    try {
      const ok = await crewActivity(db, userId, crewId, body.lineId, body);
      return ok ? reply({ ok }) : reply(null, 404);
    } catch (error) {
      if (error instanceof Refused || error instanceof RangeError) return reply({ error: error.message }, 400);
      throw error;
    }
  }
  if (body.action === "leave" || body.action === "remove") {
    const remove = body.action === "remove";
    if (remove && typeof body.memberId !== "string") return reply(null, 400);
    const ok = await depart(db, userId, crewId, remove ? body.memberId : undefined);
    return ok ? reply({ ok }) : reply(null, 404);
  }
  if (body.action === "invite") {
    if (!await reserveCrewRequest(db, "invite", userId)) return limited();
    const invite = await renewInvite(db, userId, crewId);
    return reply(invite, invite ? 200 : 404);
  }
  if (body.action === "share") {
    if (userId !== hevy?.userId) return reply(null, 403);
    if (!markets.includes(body.market) || typeof body.enabled !== "boolean") return reply(null, 400);
    const ok = await setSharing(db, userId, crewId, body.market, body.enabled);
    return ok ? reply({ ok }) : reply(null, 404);
  }
  return reply(null, 400);
}

async function route(request: NextRequest) {
  try { return await handle(request); }
  catch { return reply(null, 503); }
}

// Also gate the methods for which Next would otherwise respond automatically.
export { route as GET, route as HEAD, route as POST, route as DELETE, route as OPTIONS, route as PUT, route as PATCH };
