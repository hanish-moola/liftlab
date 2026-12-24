import { AppShell } from "../../components/AppShell";
import { APP_NAME } from "../../config/app";
import s from "./privacy.module.css";

export const metadata = { title: `Privacy · ${APP_NAME}` };

export default function PrivacyPage() {
  return (
    <AppShell>
      <article className={s.notice}>
        <h1>Privacy</h1>
        <p>You can play with invented friends and workouts without connecting Hevy.
          If you’re 16 or older and choose to connect, we rely on your consent to use your
          Hevy data for your private game. You can withdraw it at any time.</p>

        <h2>What we read and keep</h2>
        <p><strong>Profile (read-profile).</strong> We keep your Hevy ID and username to identify
          your account, your preferred weight unit and your browser’s time zone to display weights
          and count local weeks.</p>
        <p><strong>Workouts (read-workout).</strong> We read your history, workout count, new workout
          notifications, edits and deletions. We store workout IDs, start, creation and update times,
          exercise and set positions, set types, weights and reps. These let us replay past workouts,
          set lines and show the sets behind each result.</p>
        <p><strong>Exercises (read-exercise).</strong> We store catalog and custom template IDs,
          titles, types and primary muscles to match exercises and calculate badges.</p>
        <p>We discard workout titles, descriptions, notes, media and profile pictures.
          We don’t request body measurements or write to Hevy.</p>
        <p><strong>Game.</strong> We keep settings, weekly goals, pause times without reasons,
          ring choices, live lines, calls, results, evidence references and points history.
          Practice calls stay in this page and reset on reload. Scorecard images are made in your
          browser. Downloads stay on your device until you remove them.</p>
        <p><strong>Connection.</strong> We use a sign-in cookie for up to 10 minutes and a session
          cookie for up to 30 days. We store a hash of the session token, encrypted Hevy access
          and refresh tokens, expiry and retry times, sync progress, poll limits, queued work and
          event IDs to keep your history current and avoid processing changes twice.</p>

        <h2>Who sees it</h2>
        <p>{APP_NAME} is independent of Hevy. Hevy handles authorization and supplies your data.
          Vercel hosts the app and processes requests. Supabase hosts the database. Only you see
          your imported data in the game. We don’t share it with friends, combine it with other
          players’ workouts for statistics or use it to train AI.</p>

        <h2>Disconnect and delete</h2>
        <p>From Friends, choose <strong>Settings → Disconnect and delete → Confirm deletion</strong>.
          This deletes your account, sessions, tokens, imported data, game history, solo points
          and sync records from the app database. Your original Hevy log stays intact.</p>
        <p>We keep account data while connected. Pausing or letting a session expire doesn’t delete it.
          Removing access in Hevy under Apps and AI plugins stops access there. We don’t get an
          immediate disconnection notice. If a token refresh fails, we block new lines and retry.
          Daily maintenance deletes the account if a refresh still fails at least seven days after
          the first failure without recovery or reconnection. Use the in-app steps for immediate deletion.</p>

        <h2>What stays after deletion</h2>
        <p>If you earned a Rust Ring award or weekly goal bonus, we keep a keyed digest and its
          expiry to prevent paying twice if you reconnect. The digest lets us match the same Hevy
          account, week and award, including the lift for a ring award. The receipt contains no raw
          IDs, sets or points. It expires at the end of your local week and daily maintenance
          removes expired receipts.</p>
        <p>A shared Hevy request counter and timing information remain to enforce request limits.
          They contain no account or workout IDs.</p>

        <h2>Questions or erasure requests</h2>
        <p>If you can’t sign in or want to request deletion, contact the operator.
          Don’t send passwords, tokens or workout details.</p>
        <p><strong>[OWNER TO FILL IN BEFORE RELEASE — OPERATOR AND PRIVACY CONTACT]</strong></p>
      </article>
    </AppShell>
  );
}
