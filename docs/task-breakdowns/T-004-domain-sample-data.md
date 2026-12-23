# T-004-domain-sample-data: Synthetic lifters

- Status: ready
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

- [ ] The same seed always gives the same history
- [ ] At least 4 profiles: steady, irregular, returning after a long break, and new with little history
- [ ] Histories include warm-ups, a bodyweight and an assisted exercise, light and heavy lifts, and lb and kg users
- [ ] The steady profile has at least 12 months of data, enough for 10 Replay rounds
- [ ] Every history carries an `isSample: true` marker
- [ ] No names or numbers come from a real account

## Verify

```bash
npx vitest run src/sample && npm run verify
```

## Out of scope

Sample crew data (Phase 4). Screens.
