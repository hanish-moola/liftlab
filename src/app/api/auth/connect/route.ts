import { SAFETY_NOTICE } from "../../../../components/copy";
import { APP_NAME } from "../../../../config/app";
import { crewEnabled } from "../../../../config/crew";
import { HEVY_MIN_AGE } from "../../../../core/config";
import { begin } from "../../../../server/auth/state";
import { scopes } from "../../../../server/hevy/client";

export function GET() {
  const crew = crewEnabled();
  return new Response(`<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Connect Hevy · ${APP_NAME}</title>
<style>
body{background:#11121b;color:#fafafa;font:1.1rem/1.5 system-ui;margin:10vh auto;padding:0 1.2rem;max-width:30rem}
a{color:#bdadff}
label,button{display:block;padding:1rem 0}button{background:#bdadff;color:#11121b;font:inherit;font-weight:bold;border:0;border-radius:.7rem;width:100%}
</style>
<main><h1>Connect Hevy</h1>
<p>${APP_NAME} reads your workouts, exercises and profile to replay past sessions and set lines for your next workout.</p>
<p>Only you see your full workouts in the game. Vercel runs the app and Supabase stores the data.
We never write to Hevy.</p>
<p>${crew ? `If you join a crew, members can see your display name (your Hevy username) and crew points.
Workout sharing is off by default. You choose what to share per crew and per market, including exercise names,
called weights, lines, results and ring values. Pausing replaces shared items with “paused”.
You can turn sharing off at any time.
Friends keep their points after you disconnect.` : "Sharing is off. Other players cannot see your data."}</p>
<p>Read permissions<br><small>${scopes.join(", ")}</small></p>
<p>Withdraw consent in Settings with Disconnect and delete.
See <a href="/privacy">Privacy</a> for what stays after deletion.</p>
<p>${SAFETY_NOTICE}</p>
<form method="post">
<input type="hidden" name="zone" id="zone" value="UTC">
<label><input type="checkbox" name="age" required> I’m ${HEVY_MIN_AGE} or older</label>
<label><input type="checkbox" name="consent" required> I consent to ${APP_NAME} reading and storing
my Hevy profile, exercises and workouts for my game, including scoring and preventing duplicate awards${crew ? ", and sharing only as described above" : ""}.</label>
<button>Continue to Hevy</button></form></main>
<script>document.getElementById('zone').value=Intl.DateTimeFormat().resolvedOptions().timeZone</script></html>`,
  { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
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
