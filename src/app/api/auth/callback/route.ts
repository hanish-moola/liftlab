import { NextRequest, NextResponse } from "next/server";
import { connect, sessionCookie, sessionSeconds } from "../../../../server/auth/connection";
import { checkedZone, cookieOptions, stateCookie } from "../../../../server/auth/state";
import { database } from "../../../../server/db";
import { RateLimited } from "../../../../server/hevy/throttle";

function failure(status: number, message: string) {
  return new NextResponse(`<!doctype html><html lang="en"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Connect Hevy</title><main><p>${message}</p><a href="/">Back home</a></main></html>`,
  { status, headers: { "Content-Type": "text/html; charset=utf-8" } });
}

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams;
  const zone = checkedZone(query.get("state"), request.cookies.get(stateCookie())?.value);
  const code = query.get("code");
  let response = failure(400, "Connection cancelled or expired.");
  if (zone && code && !query.has("error")) {
    try {
      const session = await connect(database(), code, zone);
      response = NextResponse.redirect(new URL("/", process.env.HEVY_REDIRECT_URI));
      response.cookies.set(sessionCookie(), session, { ...cookieOptions(), maxAge: sessionSeconds });
    } catch (error) {
      if (error instanceof RateLimited) {
        response = failure(429, "Try again later.");
        response.headers.set("Retry-After", error.retryAt.toUTCString());
      } else response = failure(502, "Could not connect to Hevy.");
    }
  }
  response.cookies.set(stateCookie(), "", { ...cookieOptions(), maxAge: 0 });
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
