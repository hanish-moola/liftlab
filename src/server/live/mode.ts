import { cookies } from "next/headers";
import { sessionCookie } from "../auth/connection";
import { missingVercelCA } from "../db";

// Only a hint for the initial screen. The API authenticates every read and write.
export async function boardMode(): Promise<BoardMode> {
  const jar = await cookies();
  const { DATABASE_URL, HEVY_CLIENT_ID, HEVY_CLIENT_SECRET, HEVY_REDIRECT_URI, HEVY_TOKEN_KEY } = process.env;
  if (!DATABASE_URL || missingVercelCA() || !HEVY_CLIENT_ID || !HEVY_CLIENT_SECRET || !HEVY_REDIRECT_URI || !HEVY_TOKEN_KEY) {
    return "sample";
  }
  return jar.has(sessionCookie()) ? "session" : "connect";
}

export type BoardMode = "sample" | "connect" | "session";
