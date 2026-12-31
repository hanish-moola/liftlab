import { boardMode } from "../../server/live/mode";
import { AppShell } from "../../components/AppShell";
import { SAFETY_NOTICE } from "../../components/copy";
import { APP_NAME } from "../../config/app";
import { crewEnabled } from "../../config/crew";
import { HEVY_MIN_AGE } from "../../core/config";
import { scopes } from "../../server/hevy/client";
import { ConsentForm } from "./ConsentForm";
import s from "../board/board.module.css";

export const metadata = { title: `Connect Hevy · ${APP_NAME}` };

export default async function ConnectPage() {
  const available = await boardMode() !== "sample";
  const crew = crewEnabled();
  return <AppShell active="You">
    <div className={s.stack}>
      <h1>Connect Hevy</h1>
      <p>{APP_NAME} reads your workouts, exercises and profile to replay past sessions and set marks for your next workout.</p>
      <p>Only you see your full workouts in the game. Vercel runs the app and Supabase stores the data.
        We never write to Hevy.</p>
      <p>{crew ? `If you join a circle, members can see your display name (your Hevy username) and circle points.
        Workout sharing is off by default. You choose what to share per circle and per market, including exercise names,
        called weights, marks, results and rotation values. Pausing replaces shared items with “paused”.
        You can turn sharing off at any time. Friends keep their points after you disconnect.`
        : "Sharing is off. Other players cannot see your data."}</p>
      <p>Read permissions<br /><small>{scopes.join(", ")}</small></p>
      <p>Withdraw consent in You with Disconnect and delete.
        See <a href="/privacy">Privacy</a> for what stays after deletion.</p>
      <p>{SAFETY_NOTICE}</p>
      {available ? <ConsentForm>
        <label><input type="checkbox" name="age" required /> I’m {HEVY_MIN_AGE} or older</label>
        <label><input type="checkbox" name="consent" required /> I consent to {APP_NAME} reading and storing
          my Hevy profile, exercises and workouts for my game, including scoring and preventing duplicate awards{crew ? ", and sharing only as described above" : ""}.</label>
        <button className={s.primary}>Continue to Hevy</button>
      </ConsentForm> : <p role="status">Unavailable · Hevy is not configured.</p>}
    </div>
  </AppShell>;
}
