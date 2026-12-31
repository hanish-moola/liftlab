# Decisions

> The human can overrule anything here. Agents follow it without re-asking. The Product agent adds new decisions; other agents record theirs in the PR under "Decisions made".

## Confirmed by the human, December 22, 2026

| # | Decision |
|---|---|
| C1 | Week pays by odds from the lifter's own hit rate. It leaves the 45-55% test. |
| C2 | Past-goal workouts affect only the Week line and goal bonus. Other markets and ring points still work. |
| C3 | Replay, backtests and bias correction use the previous session's top-set weight as the called weight. Unreached weights are skipped. |
| C4 | Replay is score only. It never writes to the ledger. |
| C5 | "Called Shot" is a placeholder. |
| C6 | Agents have free rein on decisions that keep with the project's intent. They document each one and share it in chat. |
| C7 | Hosting is Vercel, with Supabase for Postgres. The human leaned this way ("maybe a supabase database") on December 22, 2026. |
| C8 | Fairness is tested on each test account separately. Results are never pooled across users. |
| C9 | If a token refresh keeps failing and revocation is unconfirmed, delete the data after 7 days without a reconnect. |
| C10 | We are building locally for now, so Hevy policy questions (such as keeping points totals after disconnect) wait until real users connect. |
| C11 | A Lift line that sits just out of reach is fine, since it pushes people to lift more. Lift's over rate may be as low as 35% (orchestrator chose the number); Session stays 45 to 55%. |
| C12 | The Step-up payout cap stays at 3x. |
| C13 | December 23: the main flow is pick a friend, pick a market, call over or under. Its UI and UX take inspiration from DraftKings (dark board, line tiles, a call slip from the bottom), with none of its branding. The human approved the `/board` prototype. This replaces the "old stadium scoreboard" look and relaxes "no sportsbook look" for layout and interaction. The human may reword VISION.md to match. |
| C14 | December 23: add per-exercise volume markets (for example, squat volume over/under). |

## Made by Claude under C6 (in force unless the human strikes them)

### Game rules the PRD leaves open

| # | Gap | Default |
|---|---|---|
| D1 | Week's prior odds | `prior_hits = 5` (50%). Past weeks are scored against today's goal, since old goals don't exist |
| D2 | A line opens at 27 days away, but the session lands at 28+ | Void at settlement. The guardrail is about the session, not the opening |
| D3 | Does a pause count as days away for the 28-day rule? | Yes, real days, like restart weights. Only rust ignores pauses |
| D4 | Pausing mid-week with a Week line open | Settle it if the count has already passed the line, otherwise void |
| D5 | When does a Week line open? | Monday 00:00 in the lifter's time zone |
| D6 | "Topped back up" | To 100, in each balance. Points in open calls count, so a full stake isn't topped up twice |
| D7 | Goal bonus for a lifter with no crew | 10 points to the solo balance too |
| D8 | Several lines at once | One open line per lifter per market, except Lift: one per exercise. One call per person per line |
| D9 | Edits and deletions seen late | Compare the event's own time with settled_at, not the time we polled |
| D10 | Weight comparisons across lb and kg | Store kg, compare with 0.1 kg tolerance. A line keeps the unit it opened in |
| D11 | Time zone changes | A line keeps the time zone it opened in |
| D12 | Spike check with little history | Empty weeks count as 0, so a first week back can block Session and Step-up lines |
| D13 | Lift allowed 5% above the heaviest recent set, but section 11 says heavier lines must be earned | Cap at 100% of the heaviest recent top set. Step-up is the only way to go heavier |
| D14 | Step-up paid up to 6x to lifters who miss most often, against section 3 | Cap Step-up at 3x, both sides. Week keeps 6x |
| D15 | Live lifters chase "over", so live results won't match backtests | Publish the live and backtest records separately |
| D16 | What is a "day away"? | Local calendar days (`daysBetween`), in the line's time zone, so a clock change never shifts the 28-day rule or rust |
| D17 | A late refund or reversal for a call from an earlier crew season | It does not change the new season's balance |
| D18 | Which sets count as having trained a lift (absence and spike)? | Non-warm-up sets with reps above 0 |
| D19 | Which lifts can go in the Rust Ring? | Any rep-logged type, including bodyweight and assisted. Training during a pause is ignored; the projection counts paused weeks as empty |
| D20 | A workout with no eligible volume (cardio or bodyweight only) | It neither counts toward the Session line's 8 workouts nor settles it |
| D21 | An edit removes all eligible volume from the workout that settled a Session line | The line voids, as a deletion would |

### Friend board (December 23)

| # | Gap | Default |
|---|---|---|
| D22 | Calls on past workouts have stakes, but Replay is score only (C4) | The board keeps a practice balance that starts at 1,000, lives only on the page and is never written to the ledger |
| D23 | How is an exercise volume line set, and when is it cut? | `floor(median of the last 8 sessions of that exercise) + 0.5`, needs 8, same exclusions and spike guardrail as Session, even payout, 45 to 55% over on each test account or it is cut |
| D24 | What happens to Solo, the landing page and `/replay`? | "You" is the first entry on the friends list, so calling your own past workouts is Replay. The board becomes the home page, the landing and `/replay` pages are retired, and the Rust Ring stays one tap away |
| D25 | What happens to the ten-round scorecard? | It appears after every 10 calls, with you against the line-maker and the saved image |
| D26 | Who are the sample friends before Hevy approves sharing? | Names with invented workouts and records, labeled as such on screen. No real person's workouts |

| D27 | The human said to keep going before the Phase 2b watch test | Build Phase 3 against a fake Hevy server and a local Postgres. The watch test and the Phase 3 real-lift gate stay open and are not marked passed |
| D28 | Small tasks cost a review round each | Phase 3 ships as grouped pull requests: T-023; T-024 to T-026; T-027 to T-029 with T-034; T-030 to T-033 with T-035; T-036; T-043 to T-045 |
| D29 | A lifter revokes access in Hevy and never comes back | Daily maintenance refreshes any connection whose token expired 72 hours or more ago, so the 7-day deletion clock starts without a visit |
| D30 | Which token refresh errors count toward deletion, when Hevy does not document them | Every 400 or 401 except seven OAuth codes that are about the client or server, not the grant. Recheck against real Hevy before release |
| D31 | Can judges connect their own Hevy accounts? (human, December 29) | Yes. They do not count toward the 10 test accounts, so no tester allowlist is needed |
| D32 | Can the real Crew phase be built? (human, December 29: "Crew works") | Yes. It ships behind a flag that is off by default. Keeping Hevy's written approval on file stays an open question |
| D33 | Is a friend account merged into a Hevy account for the same person? | No. They stay separate, which keeps balances and identities apart. A lifter can therefore join their own crew as a friend; invite-only crews limit this |
| D34 | What happens when a crew owner leaves or disconnects, or a member is removed? | Ownership passes to another member. Removal cancels the outstanding invite link |
| D35 | Is a crew goal bonus reversed if its workout is deleted? | No, the same as solo |
| D36 | Who gets a goal bonus that syncs late? | The members at the time it is first paid |
| D37 | What is the product called? | Next Set (human, December 31). Replaces the placeholder in C5 |
| D38 | What does the app look and feel like? | Calm and premium (human: closer to Alo, Lululemon or Equinox, not DraftKings or FanDuel). Replaces the sportsbook-style UX of D22 to D26. See docs/design/redesign |
| D39 | Light or dark? | Both, chosen in You → Appearance: System (default), Light, Dark. Saved on the device (human, December 31) |
| D40 | How is the app organised? | Four tabs: Today, Journal (sessions and lifts), Circle, You. The Rust Ring becomes the five-lift rotation under Journal → Lifts; scoring is unchanged, the steel ring graphic is dropped |
| D41 | What words do people see? | Mark (line), More / Fewer (over / under), "I'll beat it", Circle (Crew). Code, API and database names are unchanged |
| D42 | How much energy? | Human chose row C: colour blocks, serif italic headlines, turning plate rings, motion, and a full-screen moment when you beat your mark |
| D43 | When does "Beaten." show? | Only for the newest win settled in the last 24 hours, on Today, once; older wins stay in My marks. Practice calls reset on leaving Today or You, and the app says so |


### Technical

| # | Default |
|---|---|
| E1 | One Next.js app, npm, TypeScript strict. No monorepo: the pure packages are folders under `src/core/`, and lint blocks network, database, React and Next imports there |
| E2 | Vitest for unit tests. Playwright from Phase 2 for the main flows |
| E3 | Drizzle for schema and queries, from Phase 3. Phases 1 and 2 use no database |
| E4 | Queue, webhook dedupe and Hevy throttle live in Postgres. In-memory versions break when more than one server instance runs |
| E5 | Overdue lines, Monday top-ups and season resets are applied when read, plus a daily scheduled job as backup |
| E6 | Dates use the built-in `Intl` API. No date library |
| E7 | The product name appears in one constant, `src/config/app.ts`. Nothing else hardcodes it |
| E8 | Core functions take `now` as an argument and never read the clock |
| E9 | Supabase is used as plain Postgres, reached only from the server. T-023 must make sure its public data API can't read our tables, and check the right connection mode for Vercel |

### Data model additions to PRD section 9

- `calls.crew_id` (null means solo). Needed because every crew has its own balance.
- `lines`: `unit`, `time_zone`, `p`, `locks_at`, `expires_at`, `settled_at`, `result_value`, `void_reason`, `workout_id`.
- `exercises.primary_muscle`, for the Balanced Week badge.
- `ledger.idempotency_key`, unique. This is what makes repeat settlement safe.
- `sessions`, `jobs`, `webhook_events` and `rate_windows` tables.
- On disconnect, replace the ledger rows that point to deleted lines with one `carried_forward` row per balance. Totals stay right and no workout data survives.
