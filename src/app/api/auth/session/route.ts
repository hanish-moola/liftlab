import type { NextRequest } from "next/server";
import { sessionCookie, sessionStatus } from "../../../../server/auth/connection";
import { database } from "../../../../server/db";

export async function GET(request: NextRequest) {
  const status = await sessionStatus(database(), request.cookies.get(sessionCookie())?.value);
  return Response.json(status, { status: status ? 200 : 401, headers: { "Cache-Control": "no-store" } });
}
