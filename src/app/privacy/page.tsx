import { cookies } from "next/headers";
import { HEVY_MIN_AGE } from "../../core/config";
import { friendCookie } from "../../server/auth/connection";
import { sessionDays } from "../../server/auth/lifetime";
import { DeleteFriend } from "../../components/crew/DeleteFriend";
import { AppShell } from "../../components/AppShell";
import { APP_NAME } from "../../config/app";
import s from "./privacy.module.css";

export const metadata = { title: `Privacy · ${APP_NAME}` };

export default async function PrivacyPage() {
  const hasFriend = (await cookies()).has(friendCookie());
  return (
    <AppShell active="You">
      <article className={s.notice}>
        <h1>Privacy</h1>
        <p>You can play with invented friends and workouts without connecting Hevy.
          If you’re {HEVY_MIN_AGE} or older and choose to connect, we rely on your consent to use your
          Hevy data for your game. You can withdraw it at any time.</p>

        <h2>What we read and keep</h2>
        <p><strong>Profile (read-profile).</strong> We keep your Hevy ID and username to identify
          your account and your preferred unit to display weights.</p>
        <p><strong>Browser.</strong> We save your browser’s time zone when you first connect
          to count local weeks. Your appearance preference stays on this device in browser storage.
          Clear it by choosing You → Appearance → System.</p>
        <p><strong>Workouts (read-workout).</strong> We read your history, workout count, new workout
          notifications, edits and deletions. We store workout IDs, start, creation and update times,
          exercise and set positions, set types, weights and reps. These let us replay past workouts,
          set marks and show the sets behind each result.</p>
        <p><strong>Exercises (read-exercise).</strong> We store catalog and custom template IDs,
          titles, types and primary muscles to match exercises and calculate badges.</p>
        <p>We discard workout titles, descriptions, notes, media and profile pictures.
          We don’t request body measurements or write to Hevy.</p>
        <p><strong>Game.</strong> We keep settings, weekly goals, pause times without reasons,
          rotation choices, live marks, calls, results, evidence references and points history.
          Practice calls stay in your browser tab and reset on reload or when you leave Today and You
          for another page, including Journal or Circle.
          Today shows at most the latest win settled in the past 24 hours. To avoid replaying wins,
          we save their random mark IDs in this browser, including older wins. Disconnect and delete clears
          those IDs here. You can also clear this site’s browser storage. Scorecard images are made in your browser. Downloads stay on your device until you remove them.</p>
        <p><strong>Connection.</strong> We use a sign-in cookie for up to 10 minutes and a session
          cookie for up to {sessionDays} days. We store a hash of the session token, encrypted Hevy access
          and refresh tokens, expiry and retry times, sync progress, poll limits, queued work and
          event IDs to keep your history current and avoid processing changes twice.</p>

        <h2>Who sees it</h2>
        <p>{APP_NAME} is independent of Hevy. Hevy handles authorization and supplies your data.
          Vercel hosts the app and processes requests. Supabase hosts the database.
          The app operator can access the database. Only you see your full workouts in the game.
          We don’t combine your workouts with other players’ for statistics or use them to train AI.</p>

        <h2>Invite-only circles</h2>
        <p>Anyone with a current invite link can join until the circle fills up. Keep links private.
          We store a hash of the invite, circle memberships, roles, sharing choices and changes,
          calls, reactions and circle points history. To limit repeated requests, we keep counts and
          start times for invites and joins by account. Signed-out joins share one counter.</p>
        <p>Members see your display name (your username if you use Hevy), circle points and reactions.
          Other members see your picks and wins on a mark only after making their own call.</p>
        <p>Workout sharing starts off. In <a href="/crew">Circle</a>, choose each market separately
          for each circle. Members can see its open marks and new results, including exercise names,
          called weights, mark values, returns and time left. Sharing your rotation shows exercise
          names and rotation values. Members never see days away or your workout history.
          Pausing replaces shared items with “Paused”. Switch off a market to hide its items
          on the next request.</p>
        <p>Leaving or being removed stops sharing and removes your reactions. We keep your sharing
          history, points and calls until account deletion. If you rejoin, your points and calls
          can reappear. Sharing stays off until you turn it back on.
          If the owner leaves, another member takes over if one remains.
          After the last member leaves or deletes their account, nobody can join that circle again.</p>

        <h2>Friend accounts</h2>
        <p>Joining with a display name creates a separate account without Hevy. We keep that name,
          the circle data above and a hash of your session token. Access lasts {sessionDays} days in
          this browser. Expiry or clearing cookies ends access and leaves your data on file.</p>
        <p>Before access ends, use <strong>Delete friend account → Confirm friend deletion</strong>
          here or in Circle while playing as a friend. This permanently erases that account and its
          sessions, memberships, calls, reactions and points. Your Hevy account stays separate.
          If you’ve lost access, contact the operator for deletion.</p>
        {hasFriend && <DeleteFriend />}

        <h2>Disconnect and delete</h2>
        <p>Choose <strong>You → Disconnect and delete → Confirm deletion</strong>.
          This deletes your account, sessions, tokens, imported data, game history, solo points
          and sync records from the app database immediately. Your original Hevy log stays intact.
          Your circle memberships and shared items disappear. Other players keep their points totals
          with open calls on your marks refunded.</p>
        <p>We keep account data while connected. Pausing or letting a session expire doesn’t delete it.
          Removing access in Hevy under Apps and AI plugins stops access there, but Hevy doesn’t
          notify us immediately. Opening the app or processing a workout may trigger a token refresh.
          Even if you never return, daily maintenance tries a refresh once your access token has
          been expired for at least 72 hours.</p>
        <p>When Hevy rejects a refresh, we block new marks and retry. The seven days start at the
          first rejection, which can be days after you remove access. A successful refresh or
          reconnect cancels deletion. Otherwise, daily maintenance deletes your account when Hevy
          rejects another refresh at least seven days after the first.</p>
        <p>We count a refresh refusal (HTTP 400 or 401) even if Hevy gives only a written
          message or no reason. We exclude recognized error codes for app settings, invalid
          requests and service problems. Network failures, server errors and rate limits don’t
          count. If checks keep failing for these reasons, your data may stay indefinitely.
          Use the in-app steps above for immediate deletion.</p>
        <p>Even if you haven’t removed access, a routine check can lose the connection.
          Hevy replaces a single-use token each time we refresh. If the response gets lost
          or we can’t save the replacement, Hevy can reject the old token. Repeated refusals
          can then delete your account here under the same seven-day rule. If you see
          <strong> Reconnect Hevy</strong>, reconnect to keep your data.</p>

        <h2>What stays after deletion</h2>
        <p>If you earned a rotation award or weekly goal bonus, we keep a keyed digest and its
          expiry to prevent paying twice if you reconnect. The digest lets us match the same Hevy
          account, week and award, including the lift for a rotation award. The receipt contains no raw
          IDs, sets or points. It expires at the end of your local week and daily maintenance
          removes expired receipts.</p>
        <p>After the last member leaves or deletes their account, we keep the random circle ID and
          replace the invite hash with a random, invalidated invite value.</p>
        <p>Deleting either account removes its Circle request counters. The shared Hevy request counter,
          the signed-out join counter and their timing information remain. They contain no account or workout IDs.</p>
        <p>Vercel and Supabase may retain data in logs or backups until their retention periods end.
          Deleting your account doesn’t erase those copies immediately.</p>

        <h2>Questions or erasure requests</h2>
        <p>If you can’t sign in or want to request deletion, contact the operator.
          Don’t send passwords, tokens or workout details.</p>
        <p><strong>[OWNER TO FILL IN BEFORE RELEASE — OPERATOR AND PRIVACY CONTACT]</strong></p>
      </article>
    </AppShell>
  );
}
