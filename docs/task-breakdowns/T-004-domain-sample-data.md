# T-004-domain-sample-data: Synthetic lifters

- Status: review
- Workstream: domain
- Requirement: PRD section 10; rule: never use a real person's workouts
- Depends: T-002-domain-kernel
- Branch: `task/T-004-domain-sample-data`

## Goal

Repeatable made-up training histories for tests, backtests and the sample mode.

## Files

- `src/sample/generate.ts, src/sample/generate.test.ts`
- `src/sample/profiles.ts`

## Acceptance criteria

- [x] The same seed always gives the same history
- [x] At least 4 profiles: steady, irregular, returning after a long break, and new with little history
- [x] Histories include warm-ups, a bodyweight and an assisted exercise, light and heavy lifts, and lb and kg users
- [x] The steady profile has at least 12 months of data, enough for 10 Replay rounds
- [x] Every history carries an `isSample: true` marker
- [x] No names or numbers come from a real account

## Verify

```bash
npx vitest run src/sample && npm run verify
```

## Out of scope

Sample crew data (Phase 4). Screens.
