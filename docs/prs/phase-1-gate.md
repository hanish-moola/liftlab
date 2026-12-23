# Phase 1 gate

Task T-012-domain-phase1-gate · Branch `task/T-012-domain-phase1-gate`

## Required tests

The table follows the Phase 1 task assignments in [ROADMAP.md](../ROADMAP.md) and the numbered tests in [PRD.md](../PRD.md). All paths are relative to `src/core/`. The core suite passed 352 tests in 19 files, including the three new cross-package tests.

| Test | Phase 1 test file(s) | Coverage and result |
|---|---|---|
| RT1 | `lines/lift.test.ts`, `lines/session.test.ts`, `lines/week.test.ts`, `lines/step-up.test.ts`, `lines/backtest.test.ts` | Pass. Opening cutoffs exclude current and future workouts, including in bias, odds and historical openings. |
| RT2 | `lines/lift.test.ts` | Pass. Two sessions are insufficient and three open a line. |
| RT3 | `lines/lift.test.ts` | Pass. The 95–100% range is enforced with D10's weight tolerance and a refusal reason. |
| RT4 | `lines/lift.test.ts`, `lines/session.test.ts`, `lines/week.test.ts` | Pass. Lift, Session and Week use half-point lines, including the minimum Lift line and Week goal cap. |
| RT5 | `settle/calls.test.ts` | Pass. The core validator refuses a lifter's own under call. Server enforcement recurs in Phase 3. |
| RT6 | `settle/calls.test.ts`, `settle/settle.test.ts` | Pass. A call after start is late and refunded independently. |
| RT7 | `settle/ledger.test.ts`, `settle/settle.test.ts` | Pass. Repeated events and settlement pay once. |
| RT8 | `settle/settle.test.ts` | Pass. Deletion reverses within 24 hours, including the exact boundary. Later events leave the final result intact. |
| RT9 | `settle/resolve.test.ts`, `settle/settle.test.ts` | Pass. The seven-day deadline voids a no-show and refunds callers. |
| RT10 | `settle/resolve.test.ts`, `settle/settle.test.ts` | Pass. A pause voids open calls and refunds stakes. The pure core records the pause status. Display behavior is covered in Phase 4. |
| RT11 | `settle/resolve.test.ts`, `settle/settle.test.ts` | Pass. A workout started before a pause can settle on late sync, including after an earlier refund. |
| RT12 | `time.test.ts`, `lines/week.test.ts` | Pass. Sunday 11:30 PM belongs to the correct local week, including across DST. |
| RT13 | `settle/resolve.test.ts` | Pass. Warm-ups cannot settle Lift or Session or win Step-up. A four-rep attempt settles Step-up under, and a short excessive jump still voids. |
| RT14 | `lines/step-up.test.ts` | Pass. One qualifying session, seven reps and 28 days away refuse the opening. The line can open at 27 days. |
| RT15 | `settle/resolve.test.ts` | Pass. From 200 lb, 220 lb wins and 225 lb voids. From 20 lb, 25 lb wins and 30 lb voids. |
| RT16 | `settle/resolve.test.ts`, `settle/settle.test.ts`, `phase1.test.ts` | Pass. The integrated post-goal workout leaves Week settlement and goal bonus intact and wins Lift, Session and Step-up and earns its ring award. |
| RT17 | `rust/bank.test.ts`, `lines/lift.test.ts`, `lines/step-up.test.ts`, `settle/resolve.test.ts` | Pass. At 28 days away the first session cannot have a scored Lift or Step-up line, and the rust bank pays the first half once. |
| RT18 | `rust/value.test.ts` | Pass. All specified rust-value boundaries, including 20, 21, 49 and 200 days. |
| RT19 | `rust/bank.test.ts` | Pass. Two comeback sessions total 20 points for each tested absence from 0 through 400 days. |
| RT20 | `rust/bank.test.ts` | Pass. Expired bank yields 10 points at 15–20 days, and ordinary rust resumes from 21 days. |
| RT21 | `rust/bank.test.ts` | Pass. Repeat training of the same lift in a week pays once. |
| RT22 | `guardrails.test.ts`, `rust/value.test.ts` | Pass. A 30-day pause freezes rust while absence and restart weights count those days. |
| RT23 | `phase1.test.ts` | Pass. A swap changes displayed rust value from 10 to 5 while the new Lift line, previous result and recorded ring and call payouts remain identical. |
| RT24 | `lines/session.test.ts`, `lines/step-up.test.ts` | Pass. Session and Step-up refuse an opening above the spike limit. |
| RT25 | `settle/settle.test.ts` | Pass. Nine and fourteen reps pay the same on an 8.5 line. |
| RT26 | `odds.test.ts` | Pass. Week odds stay in 1.2x–6x and Step-up in 1.2x–3x, including no history. |
| RT29 | `settle/ledger.test.ts`, `phase1.test.ts` | Pass. Randomized ledger events and the simulated calendar-month season reconcile each balance after every transition, including retries, pause refunds, deletion, a positive Monday top-up and the crew season reset. |

RT27 and RT28 are assigned to later phases in the roadmap. All 27 Phase 1 test IDs have corresponding passing coverage.

## Decisions made

- The season test uses synthetic weight/reps workouts, two independent balances and a fixed UTC calendar month. Expected balance deltas and raw ledger sums independently check the balance function throughout the simulation.
- The RT16 integration test also exercises Session and Step-up using their actual opening functions because C2 applies to all markets.
- The RT13 mapping follows the existing Step-up settlement test. The next session with the lift decides the call, so a four-rep attempt does not satisfy the five-rep over condition.
- RT23 preserves historical ring membership when swapping and replays previously recorded awards using their ledger idempotency keys.

## Backtest output

The standard `npm run backtest` invocation failed with `listen EPERM` when the `tsx` CLI attempted to create its sandbox-blocked IPC socket. Running the same script with `node --import tsx scripts/backtest.ts` exited 0 and printed the following output.

```text
Sample steady lifter
Lift | offered 314 | voids 0 | count 314 | over rate 37.3% | pass (35.0%–55.0%)
Session | offered 100 | voids 0 | count 100 | over rate 49.0% | pass (45.0%–55.0%)
Week | offered 48 | voids 0 | count 48 | over rate 100.0% | predicted 81.2% | actual 100.0%
Step-up | offered 297 | voids 0 | count 297 | over rate 4.4% | predicted 6.8% | actual 4.4%

Sample irregular lifter
Lift | offered 230 | voids 0 | count 230 | over rate 42.6% | pass (35.0%–55.0%)
Session | offered 42 | voids 0 | count 42 | over rate 47.6% | pass (45.0%–55.0%)
Week | offered 42 | voids 0 | count 42 | over rate 33.3% | predicted 40.1% | actual 33.3%
Step-up | offered 128 | voids 0 | count 128 | over rate 5.5% | predicted 10.6% | actual 5.5%

Sample returning lifter
Lift | offered 147 | voids 0 | count 147 | over rate 40.1% | pass (35.0%–55.0%)
Session | offered 43 | voids 0 | count 43 | over rate 48.8% | pass (45.0%–55.0%)
Week | offered 31 | voids 0 | count 31 | over rate 67.7% | predicted 70.9% | actual 67.7%
Step-up | offered 130 | voids 0 | count 130 | over rate 5.4% | predicted 8.5% | actual 5.4%

Sample new lifter
Lift | offered 0 | voids 0 | count 0 | over rate n/a | n/a (35.0%–55.0%)
Session | offered 0 | voids 0 | count 0 | over rate n/a | n/a (45.0%–55.0%)
Week | offered 0 | voids 0 | count 0 | over rate n/a | predicted n/a | actual n/a
Step-up | offered 0 | voids 0 | count 0 | over rate n/a | predicted n/a | actual n/a
```

The three synthetic accounts with sufficient history pass the Lift and Session targets individually (C8, C11). Week and Step-up report predicted and actual rates. The new lifter has insufficient history for an over-rate measurement. Phase 3 must still assess fairness on each connected test account.

## Verification and gate result

- `npx vitest run src/core && npm run backtest && npm run verify` exited 1 at the backtest IPC restriction, after the core tests passed.
- `npx vitest run src/core && node --import tsx scripts/backtest.ts && npm run verify` exited 0. The core run passed 352 tests in 19 files. `npm run verify` passed lint, typecheck, all 365 tests in 21 files, and the production build.
- Phase 1 checks pass on this task worktree using the sandbox-compatible backtest invocation. The integration gate requires the integrator to run verification on `agent/integration` after merging the task.
- Orchestrator rerun outside the sandbox: the exact Verify command (with `npm run backtest`) passed.
