import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { authorize } from "../hevy/client";

export const stateCookie = () => process.env.NODE_ENV === "production" ? "__Host-liftlab_oauth" : "liftlab_oauth";
export const cookieOptions = () => ({
  httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/",
} as const);

function signature(state: string, details: string) {
  const secret = process.env.HEVY_CLIENT_SECRET;
  if (!secret) throw new Error("Missing Hevy client secret");
  return createHmac("sha256", secret).update(`${state}:${details}`).digest("base64url");
}

export function begin(timeZone: string) {
  const state = randomBytes(32).toString("base64url");
  const details = `${Date.now() + 600_000}:${timeZone}`;
  const response = NextResponse.redirect(authorize(state), 303);
  response.cookies.set(stateCookie(), `${signature(state, details)}:${details}`, {
    ...cookieOptions(), maxAge: 600,
  });
  response.headers.set("Cache-Control", "no-store");
  return response;
}

export function checkedZone(state: string | null, cookie?: string) {
  if (!state || !cookie) return null;
  const [tag, expires, zone] = cookie.split(":");
  if (!tag || !zone || !(Number(expires) > Date.now())) return null;
  const expected = signature(state, `${expires}:${zone}`);
  return Buffer.byteLength(tag) === expected.length && timingSafeEqual(Buffer.from(tag), Buffer.from(expected))
    ? zone : null;
}
