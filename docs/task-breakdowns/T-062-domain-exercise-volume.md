# T-062-domain-exercise-volume: Exercise volume market

- Status: ready
- Workstream: domain
- Requirement: PRD sections 2 and 5; DECISIONS C14, D23
- Depends: T-012-domain-phase1-gate
- Branch: `task/T-062-domain-exercise-volume`

## Goal

Make "squat volume over/under" a real market for any weighted exercise, set and settled by the same rules as Session.

## Files

- `src/core/config.ts`, `src/core/types.ts`, `src/core/history.ts`
- `src/core/lines/volume.ts`, `src/core/lines/volume.test.ts`
- `src/core/lines/backtest.ts`, `src/core/lines/backtest.test.ts`
- `src/core/settle/` (resolve, calls, ledger, settle and their tests)
- `src/core/replay/replay.ts`, only if the new type needs it to compile
- `scripts/backtest.ts`

## Acceptance criteria

- [ ] `line = floor(median volume of the last 8 sessions of the exercise) + 0.5`; fewer than 8 gives no line and says why
- [ ] Uses only data from before the line opened (RT1); ends in .5 (RT4)
- [ ] Assisted and bodyweight exercises and warm-ups are excluded
- [ ] The spike guardrail blocks it, as for Session (RT24)
- [ ] Settles on that exercise's volume; a workout without the exercise neither settles nor counts; edits and deletions behave as for Session
- [ ] One open line per lifter per exercise for this market; pays even
- [ ] The backtest reports a count and over rate for it on each account, against 45 to 55%. Report the numbers even if they miss; do not tune to pass

## Verify

```bash
npm run verify
```

## Out of scope

Any screen. Cutting the market (decided from the backtest numbers).
