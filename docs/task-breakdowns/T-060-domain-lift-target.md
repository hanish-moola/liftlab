# T-060-domain-lift-target: Lift fairness floor of 35%

- Status: ready
- Workstream: domain
- Requirement: PRD section 2 (Fairness check); DECISIONS C11
- Depends: T-011-domain-backtest
- Branch: `task/T-060-domain-lift-target`

## Goal

Judge Lift against 35-55% and Session against 45-55%.

## Files

- `src/core/config.ts, src/core/config.test.ts`
- `src/core/lines/backtest.ts, src/core/lines/backtest.test.ts`

## Acceptance criteria

- [ ] Lift passes at 35% and 55%, and misses below 35% or above 55%
- [ ] Session is unchanged at 45-55%
- [ ] The report prints each market's own band
- [ ] A workout time that is not Unix milliseconds (for example seconds) is rejected like an implausible `asOf`

## Verify

```bash
npx vitest run src/core && npm run backtest && npm run verify
```

## Out of scope

Changing any line formula.
