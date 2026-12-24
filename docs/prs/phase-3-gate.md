# T-036 · Connected browser test

**Phase 3's gate is NOT passed.** Real Hevy, a real lift, deployed webhook latency and the watch-someone-play gate are untested. Nobody has been observed finishing ten rounds unaided on a phone as part of this run. Fairness on each real test account also remains unverified.

The local fake-Hevy run passed at both widths. Hosted CI passed on PR #32.

## Run locally

Use Node 22 or later with project dependencies installed, PostgreSQL 15 tools on PATH and Playwright Chromium installed (`npx playwright install chromium`). Leave port 3100 free.

```sh
npm run verify
npm run e2e
```

Verification runs database test files one at a time. The end-to-end command builds the app, runs the sample flows, then runs the connected test once at each width. Locally, `scripts/test-db.sh` creates and removes a temporary Postgres cluster on a private socket. CI uses a separate disposable Postgres service for the browser run.

## What Chromium checks at 390 and 1440 px

1. Connect through fake Hevy OAuth and import 14 invented workouts. Replay a past lift, add a Rust Ring lift and set a weekly goal.
2. Open a Moon press line at 50 kg and stake 50 points on over 8.5 reps. The balance drops from 1,000 to 950.
3. Save a new workout in fake Hevy. Check that the Lift line is still open and the call has no result. Sign its event with the fake secret and POST it to the running app's webhook. Wait for settlement, reload and check the nine-rep set, 100 points returned and 1,050 balance.
4. Disconnect and confirm the session gets HTTP 401. Check every public table before reconnecting. Repeat the deletion check after a fresh two-workout import.

Only the shared `hevy` request counter in `rate_windows` may remain in this fixture. It earns no weekly award, so even `ring_receipts` must be empty.

A lifter who earns a Rust Ring award or weekly goal bonus leaves a keyed digest and expiry in `ring_receipts` after disconnect to prevent duplicate payments on reconnect. It expires at the end of the lifter’s local week. Daily maintenance removes expired rows.
