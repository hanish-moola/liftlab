# T-010-domain-settle: Settlement

- Status: review
- Workstream: domain
- Requirement: PRD section 5; DECISIONS D2, D4, D8, D9
- Depends: T-003-domain-guardrails, T-006-domain-ledger
- Branch: `task/T-010-domain-settle`

## Goal

Given a line, its calls and the workouts, decide the outcome and the ledger entries.

## Files

- `src/core/settle/calls.ts, src/core/settle/calls.test.ts`
- `src/core/settle/resolve.ts, src/core/settle/resolve.test.ts`
- `src/core/settle/settle.ts, src/core/settle/settle.test.ts`

## Acceptance criteria

- [x] RT5, RT6, RT7, RT8, RT9, RT10, RT11, RT13, RT15 and RT25
- [x] RT16: a past-goal workout doesn't change Week or the bonus, but still settles other markets
- [x] RT17 at settlement: a Lift or Step-up line whose session lands at 28+ days away is void
- [x] Lift is void when the lift was trained below the called weight
- [x] Week locks at the first workout or the end of Monday, whichever is first; a mid-week pause follows D4
- [x] The goal bonus pays once per week
- [x] Every outcome names the workout and sets that decided it
- [x] A reversal adds entries and never deletes any

## Verify

```bash
npx vitest run src/core/settle && npm run verify
```

## Out of scope

Storage, webhooks, polling.

## Notes from earlier reviews

- A late call is a `CallVoidReason` on that call, never a void line.
- Count days with the line's stored time zone (D11).
- Use the ledger functions in `src/core/settle/ledger.ts`. A late top-up check runs before settling.
