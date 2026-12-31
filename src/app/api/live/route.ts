import { NextRequest, NextResponse } from "next/server";
import { backtest } from "../../../core/lines/backtest";
import { sessionCookie, sessionStatus } from "../../../server/auth/connection";
import { cookieOptions } from "../../../server/auth/state";
import { database } from "../../../server/db";
import { sync } from "../../../server/hevy/sync";
import { reservePoll } from "../../../server/hevy/throttle";
import { disconnect } from "../../../server/live/disconnect";
import { live, Refused, type Action } from "../../../server/live/service";

function reply(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

function session(request: NextRequest) {
  return sessionStatus(database(), request.cookies.get(sessionCookie())?.value);
}

export async function GET(request: NextRequest) {
  const owner = await session(request);
  if (!owner) return reply(null, 401);
  const db = database();
  let synced = false;
  try {
    if (await reservePoll(db, owner.userId)) {
      await sync(db, owner.userId);
      synced = true;
    }
  } catch { /* Serve the last local snapshot. */ }
  // Keep overdue settlement and the local board available during outages.
  try {
    const data = await live(db, owner.userId);
    if (request.nextUrl.searchParams.has("record") && "balance" in data && data.balance !== undefined) {
      // Keep the expensive historical simulation off the main board and outside database locks.
      const { lifterId, unit, timeZone, goal, now, workouts } = data;
      const recent = workouts.slice(-50);
      const { markets } = backtest({ lifterId, unit, timeZone, weeklyGoal: goal?.targetWorkouts ?? null,
        asOf: now, workouts: recent });
      return reply({ markets, size: recent.length });
    }
    return reply({ ...data, synced });
  } catch { return reply(null, 503); }
}

function valid(body: Record<string, unknown>): boolean {
  switch (body?.action) {
    case "pause": case "resume": case "disconnect": return true;
    case "unit": return body.unit === "kg" || body.unit === "lb";
    case "goal": return typeof body.targetWorkouts === "number"
      && (body.nextWeek === undefined || typeof body.nextWeek === "boolean");
    case "ring": return typeof body.templateId === "string"
      && (body.replaceTemplateId === undefined || typeof body.replaceTemplateId === "string");
    case "call": return typeof body.lineId === "string" && typeof body.stake === "number"
      && (body.side === "over" || body.side === "under");
    case "open": return body.market === "session" || body.market === "week"
      || (typeof body.templateId === "string" && (body.market === "step_up" || body.market === "exercise_volume"
        || (body.market === "lift" && typeof body.calledKg === "number")));
    default: return false;
  }
}

export async function POST(request: NextRequest) {
  const callback = process.env.HEVY_REDIRECT_URI;
  if (!callback || request.headers.get("origin") !== new URL(callback).origin) return reply(null, 403);
  const owner = await session(request);
  if (!owner) return reply(null, 401);
  const body = await request.json().catch(() => null);
  if (!valid(body)) return reply(null, 400);
  if (body.lifterId !== owner.userId) return reply(null, 409);
  try {
    if (body.action === "disconnect") {
      await disconnect(database(), owner.userId);
      const response = reply({ ok: true });
      response.cookies.set(sessionCookie(), "", { ...cookieOptions(), maxAge: 0 });
      return response;
    }
    return reply(await live(database(), owner.userId, body as Action));
  } catch (error) {
    if (error instanceof Refused || error instanceof RangeError) return reply({ error: error.message }, 400);
    return reply(null, 503);
  }
}
