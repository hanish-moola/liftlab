# T-003-domain-guardrails: Guardrails and odds

- Status: review
- Workstream: domain
- Requirement: PRD sections 2 (Odds) and 3; DECISIONS D1, D3, D12
- Depends: T-002-domain-kernel
- Branch: `task/T-003-domain-guardrails`

## Goal

Shared safety checks and the odds formula, used by all line tasks.

## Files

- `src/core/guardrails.ts, src/core/guardrails.test.ts`
- `src/core/odds.ts, src/core/odds.test.ts`

## Acceptance criteria

- [x] Days away uses real days, including paused ones
- [x] The absence check blocks at 28 days and not at 27
- [x] Restart weight is 90% of baseline from 28 to 56 days and 80% beyond; the baseline is the median top weight of the last 3 sessions
- [x] RT22 (restart half): a 30-day pause still counts toward restart weight
- [x] The spike check is true above 1.5x and false at exactly 1.5x
- [x] Odds take hits, tries and a market prior, and return over and under multipliers
- [x] RT26: odds stay within 1.2x to 6x for every hits and tries pair up to 200, including 0 and 0, and Step-up stays within 1.2x to 3x

## Verify

```bash
npx vitest run src/core/guardrails.test.ts src/core/odds.test.ts && npm run verify
```

## Out of scope

Opening lines. User-facing wording.
