# Called Shot: PRD

> Human-owned. Agents change it only through a decision logged in DECISIONS.md. Task order lives in [ROADMAP.md](ROADMAP.md); rulings on gaps live in [DECISIONS.md](DECISIONS.md).

Working title; the name is not final and availability has not been checked. Version 5, December 22, 2026. Target: Hevy Labs, Funniest Idea category.

**Changed from version 5** (marked "v6" in the text; DECISIONS C13, C14, D22 to D26): the app opens on a friends board; you pick a friend, then a market, then a side; exercise volume is a fifth market; the look takes its UX from DraftKings; the landing and Replay pages fold into the board.

**Changed from version 4** (marked "v5" in the text): Week pays by odds; past-goal workouts affect only the Week line and goal bonus; Replay and backtests use the previous top weight; Replay is score only; required tests are numbered, and RT3, RT16 and RT20 are reworded to match; the Lift weight range stops at 100%; Step-up pays at most 3x; agents decide and document instead of stopping to ask.

## 1. Summary

Called Shot sets over/under lines on real workouts, and friends call each other's results. Hevy settles every call.

Friends can call a single lift, a session, a week, or whether someone earns a step up in weight. It uses play points only. There is no money, and there are no prizes.

Every lifter has a Rust Ring: up to 5 chosen lifts whose expected points fade with time away and come back with training (section 4). Points reward sound training habits: showing up, progressing gradually and coming back sensibly (section 3).

It ships in two layers:

- **Solo (always ships):** Replay your own past sessions as over/under calls, and call your own next workout. Needs no sharing approval.
- **Crew (ships only with Hevy's written approval):** friends, the feed, and calls on each other.

### The three-minute judge demo

1. Connect Hevy.
2. Replay: "March 14. Incline press at 80 lb. Line: 8.5 reps." Call over or under, then see what really happened. Ten quick rounds. (Sample numbers.)
3. See your score against the line-maker, and whether you know yourself better than the math does.
4. See your Rust Ring: which lifts are shiny, which are rusting, and your projected points this week.
5. Call your next workout.
6. Open a sample crew to see the feed, trash talk and standings.

Replay matters because a judge won't have friends in the app, and may not train that day.

### How it meets the judging criteria

| Funniest Idea asks for | Called Shot's answer |
|---|---|
| Originality | A line-maker for your own gym log |
| Delight | Ten-second rounds, dry announcer copy, friends who doubt you |
| Built on real data | Every line and result comes from logged sets |
| It must actually work | Lines are backtested, and settlement can be traced to the sets |

## 2. The markets

All number lines end in .5, so there are no ties. A "working set" is any set not marked as a warm-up.

| Market | Example | Settles on | Payout |
|---|---|---|---|
| Lift | "Bench at 185: 6.5 reps" | Reps on the best set at the called weight or heavier | Even |
| Session | "Next workout: 14.5k lb" | Total weight x reps, working sets | Even |
| Exercise volume (v6) | "Squat volume: 5,697.5 lb" | Weight x reps over that exercise's working sets in one workout | Even |
| Week | "This week: 2.5 workouts" | Workouts started Monday to Sunday, lifter's time zone | By odds (v5) |
| Step-up | "Squat: ready to go heavier?" | A working set of 5+ reps above the recent best weight, in the next session with that lift | By odds |

### Setting the lines

Put this in a pure module with no network, database or framework imports. Keep every number in one config file. These are starting values tuned on a single account, so re-check them on others.

**Shared rules**

- `line = floor(estimate) + 0.5`
- Use only data from before the line opened.
- If the history requirement isn't met, offer no line and say why.
- Match exercises on template ID, never on name.
- Exclude assisted and bodyweight exercises from Lift, Session volume and Step-up.

**Lift.** The lifter names the weight first.

1. Take the top set (heaviest weight, then most reps) from each of the last 3 sessions of that lift. Fewer than 3 means no line.
2. The called weight must be between 95% of the lightest and 100% of the heaviest of those top sets. (v5: was 105%. Going heavier has to be earned through Step-up.)
3. `e = median(weight * (1 + reps / 30))` across the 3.
4. `implied = 30 * (e / called_weight - 1)`. If it is under 1 or over 20, offer no line.
5. `estimate = (implied + median reps of the 3) / 2`
6. Bias correction: with 10+ earlier lines, add the median of `actual - estimate` over the last 40, across all of the lifter's lifts. Historical sessions count. Without this step, "over" can win too often.
7. The minimum line is 1.5.

After 28 or more days away from a lift, offer no Lift line for the first session back (section 3). If the lifter trains that lift but never reaches the called weight, the call is void.

**Historical called weight (v5).** Replay, backtests and bias correction have no lifter-named weight, so they use the top-set weight from the session before. Using the weight lifted that day would leak the result into the line. Sessions that never reached the weight are skipped.

**Session.** Median volume of the last 8 workouts. Needs 8.

**Exercise volume (v6).** Median volume of the last 8 sessions of that exercise. Needs 8. Follows Session's spike guardrail and settlement rules: a workout without that exercise neither counts nor settles the line.

**Week.** Median workouts across the last 6 full weeks, counting empty weeks as 0. Needs 6 weeks. The line can't be higher than the lifter's weekly goal minus 0.5. **(v5)** Week pays by odds, because weekly counts are too small for a fair even-money line and the goal cap tilts it toward over.

**Step-up.** This replaces a plain "heaviest set" market, which would reward risky attempts. It opens only when the lifter has earned it:

- Recent best is the heaviest top set across the last 3 sessions of that lift.
- They reached the recent best weight in at least 2 of those 3 sessions, with 8+ reps each time.
- They last trained that lift fewer than 28 days ago.
- If any working set jumps too far above the recent best, the line is void and earns nothing. The limit is 10%, or 5 lb (2.5 kg), whichever is larger, so light lifts can still move up.

### Odds (Step-up and Week)

`p = (past_hits + prior_hits) / (past_tries + 10)`, from the lifter's own history in that market.

- Step-up: `prior_hits = 2.5`, using past Step-up openings across all lifts.
- Week (v5): `prior_hits = 5`, using the lines past weeks would have had.
- Over returns `1 / p` times the stake. Under returns `1 / (1 - p)`.
- Round to 0.1 and keep between 1.2x and 6x. Step-up stops at 3x (v5), so the least-proven heavy attempts don't pay the most.

Even payouts return 2x the stake.

### Fairness check

- Run a backtest per market on each test account, always with past data only.
- Target for even markets (Lift, Session): over wins 45 to 55% of the time on each test account, judged separately and never pooled (DECISIONS C8). Lift may run as low as 35%, a line just out of reach (C11). Show the count, since small samples swing.
- For odds markets (Step-up, Week): report how often over hit against the predicted `p`.
- If an even market misses the target at the feature freeze, cut it rather than ship it unfair.
- Publish the line-maker's own record in the app.

## 3. Training guardrails

The app can't make lifting safe. It can make sure points never pay for a bad idea.

| Habit | What the game does |
|---|---|
| Show up regularly | The lifter sets a weekly goal of 2 to 5 workouts. Workouts past the goal don't count toward the Week line or the goal bonus (v5). Lift, Session, Step-up and ring points still work in them. Reaching the goal pays everyone in the crew 10 points, whichever side they called |
| Progress gradually | Step-up opens only after repeated solid sets, and big jumps are void |
| Stop when it's enough | Every line shows the winning number: "9 reps wins. 14 wins the same." No bonus for sets marked as failure |
| Come back sensibly | After 28+ days away from a lift, there's no scored line for the first session back. Show a restart weight (90% of the recent baseline up to 56 days, 80% beyond) and start paying back the rust bank (section 4) |
| Avoid sudden spikes | If working sets in the last 7 days are over 1.5 times the lifter's weekly average for the 4 weeks before that, open no Session or Step-up lines until it settles. Say why |
| Train the whole body | A "Balanced Week" badge for training every major muscle group at least twice, using Hevy's primary muscles |
| Rest freely | Pausing refunds open calls and shows no reason |

The baseline is the median top weight of the last 3 sessions. Goals can't be raised mid-week. All thresholds here are product choices to tune, not medical limits.

Badges reward habits, not records: 4 straight weeks on goal, Balanced Week, an earned step-up, a sensible comeback. No badge for heaviest lift, most volume, longest daily streak or training to failure.

### What the evidence says

Show this on the "How lines work" page, with links:

- The American College of Sports Medicine's 2026 guidance puts consistency ahead of complex programs, and suggests training major muscle groups at least twice a week: https://acsm.org/resistance-training-guidelines-update-2026/
- A meta-analysis found no significant difference in strength or muscle growth between training to failure and stopping short: https://pmc.ncbi.nlm.nih.gov/articles/PMC9068575
- Other reviews suggest that getting closer to failure may help muscle growth, so don't tell users that hard sets are pointless.

Only summaries and abstracts have been read so far. Read the full sources before publishing the page.

**What the app must never claim:** that a lift is safe, that form is good, or that someone is ready or recovered. Hevy's log can't show form or pain, and many people never log effort. Show this at setup and beside restart weights: "Called Shot can't see your form or how you feel. Skip any lift that hurts, and follow your clinician's advice after an injury or illness." Never ask for or store a health reason.

## 4. The Rust Ring

The lifter picks up to 5 lifts. Each one is a segment of a ring that goes from polished to rusted.

### Lift value

A ring lift earns points when it's logged with 2+ working sets of 5+ reps, at most once per lift per week (Monday to Sunday).

| Days since last session | Value |
|---|---|
| 0 to 20 | 10 |
| 21 | 9 |
| 28 | 8 |
| 35 | 7 |
| 42 | 6 |
| 49 or more | 5 (the floor) |

`value = max(5, 10 - floor(max(0, days - 14) / 7))`

### The rust bank

Fading alone would backfire: the longer you're away, the less reason you'd have to return. So lost points wait in a bank and come back with training.

- `lost = 10 - value` on the first session back.
- That session pays `value + ceil(lost / 2)`.
- The next session of that lift within 14 days, in a later week, pays its normal 10 plus the rest. After 14 days, the rest is gone.
- Example, 49 days away: the first session pays 5 + 3 = 8. The next pays 10 + 2 = 12. That's 20, the same as two fresh sessions.

Time away can never earn more than training. The real cost of an absence is the weeks that earned nothing.

### Projected points

Show a weekly projection like a fantasy lineup, per lift and in total:

`projected = value * (weeks trained in the last 6 full weeks + 1) / 8`

Both parts fall during an absence, so the projection fades faster than the value. Round to whole numbers for display and label it a projection. It never changes what a session pays.

### Rules

- Pause freezes the ring. No rust builds up while paused, and nothing is earned. Friends see only "paused".
- Restart weights ignore the pause. They always use the real number of days away.
- Swapping a lift into the ring starts it at its true days since last session. One swap per week.
- A new lift with no history starts at 10.
- Rust never changes an over/under line. Lines come from section 2 only.
- Points already earned never decay.

Say plainly: "Rust is a game score, not a measure of strength." In early testing on one account, typical performance held up for weeks after time away, though results got less predictable. Never tell a user they've lost strength because a segment rusted.

**Look:** a polished steel ring with patches of rust creeping in. A comeback session triggers a short polishing animation. Print the value on each segment, so color is never the only signal.

## 5. Game rules

- **You can only back yourself.** Lifters may call "over" on their own live lines, never "under". Otherwise they could stop early to win. Replay allows both, since the result already happened.
- **Replay is score only (v5).** It never touches a points balance.
- Friends can call either side.
- **Calls lock at the workout's start time.** Hevy may only report a workout after it's saved, so settle by timestamp: void and refund any call placed after start_time.
- **Week lines** lock at the lifter's first workout that week, or the end of Monday, whichever comes first.
- **No-shows don't lose.** A Lift, Session or Step-up line that isn't settled within 7 days is void.
- **Rest is always allowed.** A lifter can pause at any time. Open lines are void, and friends see only "paused", never a reason. If a workout started before the pause, its lines still settle, even if Hevy reports it later. Otherwise a lifter could pause to escape a bad result.
- **Winning by more pays nothing extra.** There is no reward for going far past a line.
- **Edits:** results can change for 24 hours after settling, then they're final.
- **Points:** everyone starts with 1,000. Stakes are 10, 50 or 100. Anyone under 100 is topped back up on Monday, so nobody is knocked out.
- **Balances:** each player has one solo balance, plus a separate balance in each crew. Ring points go to the solo balance, and to each crew where the lifter shares the ring. A crew season is one calendar month, and crew balances reset to 1,000 when a new one starts.

**Never build:** cash, prizes, purchases, trading of points, or links to betting sites. Use "call", "line" and "points" in the product, not "bet" or "wager". Hevy accounts are allowed from age 16.

## 6. Crew and feed

Build this phase only after Hevy approves it in writing. Their terms limit display to the authorizing user unless Hevy approves (clause 5), and prohibit posting workouts to a social feed by default (clause 6).

- Crews are invite-only, up to 10 people. No public profiles, search or global feed.
- Lifters connect Hevy. Friends who only make calls don't have to. They join by link with a display name.
- Sharing is off by default. The lifter turns on each market for each crew: Lift, Session, Week, Step-up, Rust Ring. A preview shows exactly what the crew will see.
- The crew sees only display name, market, exercise, called weight, line, calls, result and, if shared, ring values. Never days away, full workouts, notes or history.
- Turning sharing off removes the lifter's lines and results from the crew's feed at once.

| Feed item | Contents |
|---|---|
| New line | Lifter, line, time left, over and under buttons |
| Calls in | Who called what, shown after you've made your own call |
| Settled | Result, winners, one line of announcer copy |
| Standings | Points in this crew only, this season |

**Trash talk:** a fixed set of about 20 short reactions, with no free text in v1. That avoids moderation work. Jokes target the call, never someone's body, weight or strength.

## 7. Screens

- **Friends (home, v6):** one sentence, then "You" and your friends, each with record and open lines. Connect Hevy lives here.
- **Friend board (v6):** tabs per exercise and Session; each line is a card with large Over and Under tiles.
- **Call slip (v6):** rises from the bottom; side, stake, return, one button to lock it in.
- **Scorecard:** after every 10 calls, you against the line-maker. It can be saved as an image, with a preview first.
- **Rust Ring:** the ring, projected points, and the lift most worth training next.
- **My lines:** call a lift, plus weekly goal, plus current session, week and step-up lines.
- **Result:** the line, what happened, the sets behind it.
- **Crew:** feed, standings, sharing controls. Sample data only until approved, clearly labeled.
- **Settings and How lines work:** units, pause, sharing, disconnect and delete, privacy, the line-maker's record.

### Design direction

- Mobile first at 390 px, with one-thumb controls. Also works at 1440 px.
- (v6) A dark, dense board with tappable line tiles and a bottom call slip, taking its UX from DraftKings. Our own name, colors and art. No money, no prizes, and no sportsbook words or branding.
- The result reveal is the signature moment. Spend the effort there.
- Text contrast of 4.5:1, full keyboard use, reduced-motion support, no color-only meaning.

**Announcer copy:** at least 40 handwritten lines, chosen by outcome. No AI model. Examples: "The line said 8. You said 11. The line is reconsidering its career." "Nobody believed in you. Correctly, as it turns out."

## 8. Hevy integration

Read from Hevy's docs on December 21 and 22, 2026. Re-read the live docs before writing the client. If they disagree with this file, the docs win.

| Fact | Requirement |
|---|---|
| Scopes are chosen per app | Request only read-workout, read-exercise, read-profile |
| Access tokens last 1 hour, and refresh tokens work once | Lock refresh per user, and save the new token before using it |
| Client secret | Server only. Never in browser code or the repo |
| 10 workouts per page | Newest first. Open Replay once there's enough history |
| 1,000 requests per 5 minutes, per server address | One shared throttle at 800. On a limit error, wait out the window |
| Webhook for new workouts | Return 200 within 5 seconds, queue settlement, ignore duplicates |
| Edits and deletions | Poll /v1/workouts/events on open |
| No combining data across users | Lines use one lifter's data only. No averages across users |
| Data on disconnect | Delete workouts, lines and results promptly. Friends keep only their points total |
| Test limit | Up to 10 connected Hevy accounts before review. Leave room for judges |

References: Hevy's API, auth, limits and rules pages (URLs to be recorded by T-022).

## 9. Technical shape

- Stack: Next.js, TypeScript, Postgres. Hosting is the builder's choice.
- Three pure packages: `lines` (set and backtest), `settle` (resolve, void, pay) and `rust` (value, bank, projection).
- Settlement must be safe to repeat: processing a workout twice never pays twice.
- Points are a ledger, not a running total, so any balance can be rebuilt.
- Crew features sit behind one server-side flag, off by default.
- Store only what's needed: no workout notes, photos or body measurements. No tokens or workout contents in logs.

| Table | Key fields |
|---|---|
| users | display name, time zone, unit |
| connections | user, hevy_user_id, encrypted tokens, sync state |
| workouts, sets | Hevy IDs, start_time, template_id, type, weight_kg, reps |
| exercises | template_id, title, type |
| lines | lifter, market, template_id, called_kg, line, odds, rule version, opened_at, status |
| ring_lifts | lifter, template_id, added_at, removed_at |
| pauses | lifter, start, end (no reason) |
| goals | lifter, week, target workouts |
| badges | lifter, type, earned_at |
| calls | line, caller, side, stake, placed_at |
| ledger | user, crew, amount, reason, call |
| crews, memberships | invite token, role |
| shares | lifter, crew, market, enabled_at, disabled_at |

DECISIONS.md lists fields this table is missing.

## 10. Build plan

One phase at a time. Do not start the next until its checks pass. Within a phase, agents work in parallel (see ROADMAP.md).

| Phase | By | Build | Done when |
|---|---|---|---|
| 1. Lines and settlement | Dec 27 | All three pure packages, synthetic data, tests, backtest command | Every test below that applies to these packages passes, with no UI |
| 2. Replay | Dec 31 | Landing, Replay, scorecard and Rust Ring on sample data | A phone user finishes 10 rounds unaided, and wants another |
| 3. Hevy | Jan 5 | OAuth, sync, My lines, live settlement, disconnect and delete | The builder calls a real lift, trains, and it settles correctly |
| 4. Crew | Jan 10 | Section 6, behind the flag | Two people call each other's workouts end to end |
| 5. Submit | Jan 14 | Fixes, judge instructions, privacy page, form | Submitted, two days early |

**Gate on January 4:** without written approval from Hevy, skip the real Crew phase. Keep the sample crew if Hevy's rules allow it, label it "Sample data, not available yet", and spend the time on Replay.

**Feature freeze:** January 10. **Official deadline:** January 16, 2027, 11:59 PM Pacific.

If time runs short, cut in this order: Step-up, scorecard image, Session, sample crew. Never cut Replay, the Rust Ring, the Lift market, the guardrails for any market that ships, or disconnect and delete.

### Required tests

- **RT1** No line ever uses data from on or after its opening time.
- **RT2** 2 prior sessions of a lift gives no line. 3 does.
- **RT3** A called weight outside the 95% to 100% range (v5) is refused, with a reason.
- **RT4** Every number line ends in .5.
- **RT5** Lifter calls "under" on their own live line: refused by the server.
- **RT6** A call placed one second after start_time is void and refunded.
- **RT7** A repeated webhook pays once.
- **RT8** A deleted workout reverses its result inside 24 hours, and not after.
- **RT9** No session within 7 days voids the line and refunds everyone.
- **RT10** Pausing voids open lines and shows no reason.
- **RT11** A workout that started before a pause still settles when it syncs after the pause.
- **RT12** A Sunday 11:30 PM workout counts in the right week in the lifter's time zone.
- **RT13** Warm-ups never settle a line. Four-rep sets never settle Step-up.
- **RT14** Step-up stays closed with only 1 qualifying session, with 7-rep sets, or at exactly 28 days away. At 27 days it can open.
- **RT15** From 200 lb, a jump to 220 lb counts and 225 lb voids Step-up. From 20 lb, 25 lb counts and 30 lb voids it.
- **RT16** (v5) A workout past the weekly goal changes neither the Week result nor the goal bonus. Lift, Session, Step-up and ring points in it work as usual.
- **RT17** The first session after 28 days away has no scored Lift or Step-up line, and pays the first half of the rust bank once.
- **RT18** Lift value is 10 at 20 days, 9 at 21, 5 at 49 and 5 at 200.
- **RT19** For every absence length, two sessions back never pay more than two fresh sessions.
- **RT20** (v5) A second session 15 to 20 days after the first pays 10, with no leftover bank. From 21 days, normal rust applies again.
- **RT21** The same lift twice in one week pays once.
- **RT22** A 30-day pause adds no rust, but restart weights still count those days.
- **RT23** Changing rust never changes a line or a past payout.
- **RT24** Above the spike limit, no Session or Step-up line opens.
- **RT25** Nine reps and 14 reps on an 8.5 line pay the same.
- **RT26** Odds stay between 1.2x and 6x, including with no history.
- **RT27** With the Crew flag off, no route returns another user's data.
- **RT28** Turning sharing off hides that lifter's items on the next request.
- **RT29** The ledger always adds up to the shown balance.

### Rules for the agent

- If a rule here is ambiguous, make the choice that best fits the intent of this PRD and VISION.md, and document it (v5).
- Do not add out-of-scope features or paid services without asking.
- Never commit secrets. Keep them in .env.local, and commit only .env.example with empty values.
- Never use a real person's workouts in fixtures, screenshots or commits.
- Label all sample data on screen.

## 11. Risks

| Risk | Response |
|---|---|
| Hevy says no to sharing, or doesn't answer | Solo ships anyway |
| It looks like gambling | Play points, no prizes, different words, scoreboard look |
| Someone gets hurt chasing a line | The guardrails in section 3. Points never pay for more than the line, and heavier lines must be earned |
| Lines feel unfair | Backtest per account, publish the record, cut weak markets |
| A judge has little history | Offer Replay on sample data, and say how many more sessions are needed |
| It isn't funny | Read all announcer copy aloud to two people before the freeze |

## 12. Open decisions

- Hevy: is crew sharing approved?
- Hevy: is Pro needed to create the app? The Labs rules and the Developer Terms disagree.
- Hevy: how many of the 10 test accounts should stay free for judges?
- Builder: final name.
