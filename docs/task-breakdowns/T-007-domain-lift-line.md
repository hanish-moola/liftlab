# T-007-domain-lift-line: Lift line

- Status: review
- Workstream: domain
- Requirement: PRD section 2 (Lift, Historical called weight); DECISIONS C3
- Depends: T-003-domain-guardrails
- Branch: `task/T-007-domain-lift-line`

## Goal

Open a Lift line for a called weight, or say why not.

## Files

- `src/core/lines/lift.ts, src/core/lines/lift.test.ts`

## Acceptance criteria

- [x] RT2 and RT3, each with a reason code
- [x] RT4, with a minimum line of 1.5
- [x] RT17 (Lift half): no line at 28+ days away
- [x] No line when implied reps are under 1 or over 20
- [x] Bias correction starts at 10 earlier lines, uses the last 40 across all lifts, and uses the previous top weight for past sessions
- [x] RT1: adding or changing any workout on or after the opening time never changes the line
- [x] Returns the winning number for display (8.5 gives 9)
- [x] Refuses bodyweight and assisted exercises

## Verify

```bash
npx vitest run src/core/lines/lift.test.ts && npm run verify
```

## Out of scope

Settlement. Other markets.

## Notes from earlier reviews

- `estimate` on the line is the value before bias correction.
- Use `isEligibleExercise` for market eligibility and `daysAway` from guardrails, in the line's time zone.
