import { NextRequest, NextResponse } from "next/server";
import { connect, sessionCookie, sessionSeconds } from "../../../../server/auth/connection";
import { checkedZone, cookieOptions, stateCookie } from "../../../../server/auth/state";
import { database } from "../../../../server/db";
import { RateLimited } from "../../../../server/hevy/throttle";

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams;
  const zone = checkedZone(query.get("state"), request.cookies.get(stateCookie())?.value);
  const code = query.get("code");
  let response = new NextResponse("Connection cancelled or expired.", { status: 400 });
  if (zone && code && !query.has("error")) {
    try {
      const session = await connect(database(), code, zone);
      response = NextResponse.redirect(new URL("/", process.env.HEVY_REDIRECT_URI));
      response.cookies.set(sessionCookie(), session, { ...cookieOptions(), maxAge: sessionSeconds });
    } catch (error) {
      response = error instanceof RateLimited
        ? new NextResponse("Try again later.", { status: 429, headers: { "Retry-After": error.retryAt.toUTCString() } })
        : new NextResponse("Could not connect to Hevy.", { status: 502 });
    }
  }
  response.cookies.set(stateCookie(), "", { ...cookieOptions(), maxAge: 0 });
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
