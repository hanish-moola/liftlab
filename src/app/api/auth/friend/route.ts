import { NextRequest, NextResponse } from "next/server";
import { friendCookie, friendSession, sessionCookie } from "../../../../server/auth/connection";
import { cookieOptions } from "../../../../server/auth/state";
import { deleteFriend } from "../../../../server/crew/service";
import { database } from "../../../../server/db";

// Account deletion remains available when the entire crew API is disabled.
export async function DELETE(request: NextRequest) {
  const reply = (status: number) => NextResponse.json(status === 200 ? { ok: true } : null,
    { status, headers: { "Cache-Control": "no-store" } });
  try {
    const callback = process.env.HEVY_REDIRECT_URI;
    if (!callback || request.headers.get("origin") !== new URL(callback).origin) return reply(403);
    const db = database();
    const friend = await friendSession(db, request.cookies.get(friendCookie())?.value);
    if (!friend) return reply(request.cookies.has(sessionCookie()) ? 403 : 401);
    await deleteFriend(db, friend.userId);
    const response = reply(200);
    response.cookies.set(friendCookie(), "", { ...cookieOptions(), maxAge: 0 });
    return response;
  } catch { return reply(503); }
}
