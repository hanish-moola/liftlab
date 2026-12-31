# Technical Roadmap

Owned by the Product agent. Turns [PRD.md](PRD.md) into waves of tasks. Rules come from the PRD and [DECISIONS.md](DECISIONS.md), never from here.

## How to use this

- Only the current phase has slice files in `task-breakdowns/`. At each phase gate the Product agent writes the next phase's files from the tables below.
- Tasks in the same wave touch different files and run in parallel. A wave starts when everything it depends on is merged into `agent/integration`.
- A phase starts only after the previous gate passes. Exception: T-022 is research only and can run now.
- Every game number is defined once, in `src/core/config.ts` (T-002). Later tasks import it.

**Current phase: 5** (Phase 4 gate passed against fake Hevy only; the Phase 2b watch test and Phase 3 real-lift gate stay open, D27)

## Architecture

```
src/core/        pure: no network, database, React, Next or clock
  config types time units history guardrails odds
  lines/  settle/  rust/  replay/
src/server/      database, Hevy client, OAuth, jobs, settlement service
src/app/         Next.js routes and screens
src/components/  scoreboard UI
src/sample/      synthetic data, always labeled as sample
src/config/      app name, feature flags
```

`app -> server -> core`. Core imports nothing outside itself.

## Phase 1: Lines and settlement (by December 27)

| Wave | Task | Delivers | Depends |
|---|---|---|---|
| A | T-001-platform-scaffold | App, lint boundary, test and verify commands, CI | none |
| B | T-002-domain-kernel | Types, config, time, units, history helpers | 001 |
| C | T-003-domain-guardrails | Absence, spike, restart weight, odds | 002 |
| C | T-004-domain-sample-data | Seeded synthetic lifters | 002 |
| C | T-005-domain-rust | Value, bank, projection | 002 |
| C | T-006-domain-ledger | Entries, balances, payouts, top-ups | 002 |
| D | T-007-domain-lift-line | Lift line and bias correction | 003 |
| D | T-008-domain-session-week | Session and Week lines | 003 |
| D | T-009-domain-step-up | Step-up line | 003 |
| D | T-010-domain-settle | Resolve, void, reverse | 003, 006 |
| E | T-011-domain-backtest | Backtest command and report | 004, 007, 008, 009, 010 |
| F | T-012-domain-phase1-gate | Cross-package tests | 005, 011 |

**Gate:** `npm run verify` passes on `agent/integration`; every test marked Phase 1 below passes; the backtest prints a count and over rate per market. Synthetic data proves the code works, not that the lines are fair. Real fairness is checked in Phase 3.

**Passed** on `agent/integration` (PR #14; see `docs/prs/phase-1-gate.md`).

## Phase 2: Replay (by December 31)

| Wave | Task | Delivers | Depends |
|---|---|---|---|
| A | T-013-ui-design-system | Scoreboard tokens, flip digits, buttons, app shell | 012 |
| A | T-014-domain-replay | Picks 10 fair rounds, scores player against line-maker | 012 |
| A | T-015-ui-announcer | 40+ handwritten lines chosen by outcome | 012 |
| B | T-016-ui-landing | Landing, sample data entry point | 013 |
| B | T-017-ui-replay | Cards, reveal, scorecard | 013, 014, 015 |
| B | T-018-ui-rust-ring | Ring, projection, next lift worth training | 013 |
| C | T-019-ui-scorecard-image | Save scorecard as image, preview first | 017 |
| C | T-020-ui-phase2-gate | Playwright flow, keyboard, reduced motion, 390 and 1440 px | 016, 017, 018 |

**Gate:** T-020 passes, and the human watches one person finish 10 rounds on a phone unaided. T-020 passed; the human watch is replaced by the Phase 2b gate (C13).

## Phase 2b: Friend board (C13, C14)

| Wave | Task | Delivers | Depends |
|---|---|---|---|
| now | T-061-ui-board-mock | Clickable `/board` prototype, approved by the human | 020 |
| A | T-062-domain-exercise-volume | Exercise volume line, settlement and backtest | 012 |
| B | T-063-ui-friend-board | Board as home page on real line rules, "You", scorecard, ring link | 061, 062 |
| C | T-064-ui-board-gate | Playwright flow for the board; old pages removed | 063 |

**Gate:** T-064 passes, and the human watches one person make 10 calls on a phone unaided.

## Phase 3: Hevy (by January 5)

Built ahead of the Phase 2b watch test against a fake Hevy server (D27), in grouped pull requests (D28).

Human work first: the Hevy app is registered, and hosting is chosen.

| Wave | Task | Delivers | Depends |
|---|---|---|---|
| Now | T-022-platform-hevy-docs | Verified API facts in `docs/HEVY_API.md` | none |
| A | T-023-platform-database | Full schema and migrations, including the DECISIONS additions | 020 |
| B | T-024-platform-hevy-client | Typed client, shared throttle in Postgres | 022, 023 |
| B | T-025-platform-jobs | Job queue, daily schedule | 023 |
| C | T-026-platform-oauth | Connect, sessions, encrypted tokens, locked refresh | 024 |
| D | T-027-platform-sync | History import, edit and delete events | 025, 026 |
| D | T-028-domain-live-lines | Open lines, calls, goals, pause, ring picks: server rules | 026 |
| E | T-029-platform-settlement | Webhook and settlement service | 027, 028 |
| E | T-030-ui-my-lines | My lines, setup notice | 028 |
| E | T-031-ui-settings | Units, pause, How lines work, line-maker's record | 028 |
| E | T-032-ui-live-replay | Replay and ring on real data, "how many more sessions" state | 027 |
| F | T-033-ui-result | Result screen with the sets behind it | 029 |
| F | T-034-platform-disconnect | Disconnect and delete everything | 029 |
| F | T-035-domain-badges | The four habit badges | 029 |
| G | T-036-platform-phase3-gate | End-to-end test on a fake Hevy server | 030 to 035 |

**Gate:** T-036 passes; the human calls a real lift, trains, and it settles correctly; the backtest runs on each connected test account and each is judged against the fairness target on its own (C8). Real workout data stays out of the repo.

## Phase 4: Crew (by January 10)

Approved to build (D32). Grouped as in D28: T-039 is part of T-038.

| Wave | Task | Delivers | Depends |
|---|---|---|---|
| A | T-037-ui-sample-crew | Labeled sample feed, reactions, standings | 036 |
| A | T-038-platform-crews | Flag, invites, friend sign-in, sharing, one filtered query | 036 |
| B | T-040-domain-crew-calls | Friend calls, hidden until you call, crew balances and seasons | 038 |
| C | T-041-ui-crew | Live crew screens | 037, 040 |
| D | T-042-platform-phase4-gate | Two-user end-to-end test, flag-off test, judge docs | 041 |

**Gate:** T-042 passes, and two people call each other's workouts end to end.

## Phase 5: Submit (by January 14)

| Wave | Task | Delivers | Depends |
|---|---|---|---|
| A | T-043-ui-privacy | Privacy page | last gate |
| A | T-044-platform-judge-guide | Judge instructions, submission text | last gate |
| B | T-045-platform-release-check | Accessibility, security, copy and secrets audit; Crew pass is T-045-platform-crew-release-check | 043, 044 |

**Gate:** the human reads the announcer copy aloud to two people, checks the evidence sources in full, and submits.

## Redesign (by January 9)

| Wave | Task | Delivers | Depends |
|---|---|---|---|
| A | T-047-ui-shell-themes | New look in light and dark, four tabs | 046 |
| B | T-048-ui-journal | Session history and lift pages | 047 |
| C | T-049-ui-today-circle | Today, Circle and the new words | 048 |

**Gate:** verify and e2e pass, and the human has tried it on a phone.

## Schedule risks

- Phase 3 is the tightest: 14 tasks in 5 days. If it slips, cut T-035 and T-019 first, then follow the PRD's cut order.
- Crew finishes on the same day as the feature freeze, so it has no slack.
- Hevy's replies are outside our control. Send both questions now.

## Required tests by task

| Test | Phase 1 task | Repeated later in |
|---|---|---|
| RT1 | 007, 008, 009, 011 | 036 |
| RT2, RT3 | 007 | |
| RT4 | 007, 008 | |
| RT5 | 010 | 028 (server) |
| RT6, RT9, RT11 | 010 | 029 |
| RT7 | 006, 010 | 029 (webhook) |
| RT8 | 010 | 029 |
| RT10 | 010 | 028, 041 (shows no reason) |
| RT12 | 002, 008 | |
| RT13, RT15, RT25 | 010 | |
| RT14 | 009 | |
| RT16 | 010, 012 | |
| RT17 | 005, 007, 009, 010 | |
| RT18, RT19, RT20, RT21 | 005 | |
| RT22 | 003, 005 | |
| RT23 | 012 | |
| RT24 | 008, 009 | |
| RT26 | 003 | |
| RT27 | | 042 |
| RT28 | | 039, 042 |
| RT29 | 006, 012 | 036 |

## Carry-over notes from Phase 1 reviews

Add these to the task files when their phase is written.

- T-032 (ring on real data, from the PR #21 review): show the restart weight and safety notice for every qualifying lift, not only "train next"; keep the preview status region rendered when empty; handle a one-lift ring, a lift with no history and "1 day".
- Scorecard image (PR #23 review): if Save does nothing on iPhone, always show a "touch and hold to save" hint under the preview.
- T-018 (ring screen): round restart weights down for display; a plain "remove lift" must not get around the one-swap-per-week limit.
- T-034 (disconnect): void and refund open calls before compacting the ledger; a reconnect in the same week must not pay the same ring lift twice.
- T-028 / T-029 (live settlement): run overdue lines without an event, and pass workout state as of the event.
- T-040 (crew settlement): the weekly goal bonus is not reversed if the workout that earned it is later deleted; decide whether it should be.
- T-060 (Phase 1, added after T-011): Lift may run as low as 35% over (C11). Done.
