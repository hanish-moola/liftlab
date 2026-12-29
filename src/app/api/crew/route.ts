import { eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { crewEnabled } from "../../../config/crew";
import { crewSession, friendCookie, sessionCookie, sessionSeconds } from "../../../server/auth/connection";
import { cookieOptions } from "../../../server/auth/state";
import { createCrew, deleteFriend, joinCrew, markets, renewInvite, setSharing } from "../../../server/crew/service";
import { crewView } from "../../../server/crew/view";
import { database } from "../../../server/db";
import { memberships } from "../../../server/db/schema";

function reply(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

function validId(id: unknown): id is string {
  return typeof id === "string" && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id);
}

async function handle(request: NextRequest) {
  if (!crewEnabled()) return reply(null, 404);
  const read = request.method === "GET" || request.method === "HEAD";
  if (!read && request.method !== "POST" && request.method !== "DELETE") {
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
  const viewer = await crewSession(db, request.cookies.get(sessionCookie())?.value,
    request.cookies.get(friendCookie())?.value);
  const body = request.method === "POST" ? await request.json().catch(() => null) : null;

  if (body?.action === "join") {
    const name = typeof body.displayName === "string" ? body.displayName.trim() : "";
    if (typeof body.token !== "string" || !body.token ||
        (!viewer && (!name || name.length > 64 || /\p{Cc}/u.test(name)))) return reply(null, 400);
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
  const { userId, connected } = viewer;
  if (read) {
    const id = request.nextUrl.searchParams.get("crewId");
    if (id === null) {
      const crews = await db.select({ crewId: memberships.crewId, role: memberships.role })
        .from(memberships).where(eq(memberships.userId, userId));
      return reply({ connected, crews });
    }
    if (!validId(id)) return reply(null, 400);
    const view = await crewView(db, userId, id);
    return reply(view, view ? 200 : 404);
  }
  if (request.method === "DELETE") {
    if (connected) return reply(null, 403);
    await deleteFriend(db, userId);
    const response = reply({ ok: true });
    response.cookies.set(friendCookie(), "", { ...cookieOptions(), maxAge: 0 });
    return response;
  }
  if (body?.action === "create") return reply(await createCrew(db, userId));
  if (!validId(body?.crewId)) return reply(null, 400);
  if (body.action === "invite") {
    const invite = await renewInvite(db, userId, body.crewId);
    return reply(invite, invite ? 200 : 404);
  }
  if (body.action === "share") {
    if (!connected) return reply(null, 403);
    if (!markets.includes(body.market) || typeof body.enabled !== "boolean") return reply(null, 400);
    const ok = await setSharing(db, userId, body.crewId, body.market, body.enabled);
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
