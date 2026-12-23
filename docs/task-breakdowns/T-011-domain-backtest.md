# T-011-domain-backtest: Backtest command

- Status: review
- Workstream: domain
- Requirement: PRD section 2 (Fairness check); DECISIONS C3
- Depends: T-004-domain-sample-data, T-007-domain-lift-line, T-008-domain-session-week, T-009-domain-step-up, T-010-domain-settle
- Branch: `task/T-011-domain-backtest`

## Goal

Walk through a history one session at a time and report how each market would have done.

## Files

- `src/core/lines/backtest.ts, src/core/lines/backtest.test.ts`
- `scripts/backtest.ts`

## Acceptance criteria

- [x] `npm run backtest` runs on the synthetic lifters and exits 0
- [x] It reuses the real line and settlement code, with no second copy of the rules
- [x] For each market it prints lines offered, voids, count, and over rate, per account (never pooled, DECISIONS C8)
- [x] Lift and Session show pass or miss against 45-55%; Week and Step-up show predicted against actual hit rate
- [x] RT1: every line equals the line made from history cut off at its opening time
- [x] `npm run backtest -- <file>` reads a local JSON history and prints totals only, no workout contents

## Verify

```bash
npx vitest run src/core/lines/backtest.test.ts && npm run backtest && npm run verify
```

## Out of scope

Tuning the config to pass on synthetic data. Fairness on real accounts (Phase 3).

## Notes from earlier reviews

- Sample data has no `failure` or `dropset` sets and never triggers weight-not-reached or excessive-jump voids; cover those with fixtures.
- The `steady` profile's Week market always hits over; judge Week on `irregular`.
- Step-up odds replay all history on every opening, and Lift and Week rescan history too. Measure speed; cache if slow.
- Step-up's past-hit rule (`historicalHit`) and settlement must agree; report any difference.
