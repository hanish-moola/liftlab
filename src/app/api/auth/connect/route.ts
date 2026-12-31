import { HEVY_MIN_AGE } from "../../../../core/config";
import { begin } from "../../../../server/auth/state";

export function GET() {
  return new Response(null, { status: 307, headers: { Location: "/connect", "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const callback = process.env.HEVY_REDIRECT_URI;
  if (!callback || request.headers.get("origin") !== new URL(callback).origin) {
    return new Response("Start from the connect page.", { status: 403 });
  }
  const form = await request.formData().catch(() => null);
  if (form?.get("age") !== "on") return new Response(`You must be ${HEVY_MIN_AGE} or older.`, { status: 403 });
  if (form.get("consent") !== "on") return new Response("Consent required to connect.", { status: 403 });
  const zone = String(form.get("zone") || "UTC");
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
    if (zone.includes(":")) throw new Error();
  } catch {
    return new Response("Invalid time zone.", { status: 400 });
  }
  return begin(zone);
}
