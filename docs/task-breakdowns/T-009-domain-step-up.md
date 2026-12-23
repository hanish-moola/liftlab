# T-009-domain-step-up: Step-up line

- Status: review
- Workstream: domain
- Requirement: PRD section 2 (Step-up, Odds)
- Depends: T-003-domain-guardrails
- Branch: `task/T-009-domain-step-up`

## Goal

Open Step-up only when it has been earned.

## Files

- `src/core/lines/step-up.ts, src/core/lines/step-up.test.ts`

## Acceptance criteria

- [x] RT14, every case
- [x] RT24 (Step-up half)
- [x] RT17 (Step-up half)
- [x] Odds use the lifter's own past openings across all lifts, found by replaying history without future data (RT1)
- [x] Returns the recent best and the highest weight that still counts, so screens can show both

## Verify

```bash
npx vitest run src/core/lines/step-up.test.ts && npm run verify
```

## Out of scope

Settlement.

## Notes from earlier reviews

- Use the spike and absence helpers in guardrails; don't define another window.
