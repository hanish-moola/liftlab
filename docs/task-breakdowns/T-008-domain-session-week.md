# T-008-domain-session-week: Session and Week lines

- Status: review
- Workstream: domain
- Requirement: PRD section 2 (Session, Week, Odds); DECISIONS C1, D1, D5
- Depends: T-003-domain-guardrails
- Branch: `task/T-008-domain-session-week`

## Goal

Open the Session and Week lines, or say why not.

## Files

- `src/core/lines/session.ts, src/core/lines/session.test.ts`
- `src/core/lines/week.ts, src/core/lines/week.test.ts`

## Acceptance criteria

- [x] Session needs 8 workouts, uses median volume, and skips bodyweight and assisted exercises
- [x] RT24 (Session half)
- [x] Week needs 6 full weeks, counts empty weeks as 0, and never exceeds the goal minus 0.5
- [x] Week carries odds from past weeks scored against the current goal, with a 50% prior
- [x] RT4 in the lifter's display unit
- [x] RT12 at the Week level
- [x] RT1 for both markets

## Verify

```bash
npx vitest run src/core/lines/session.test.ts src/core/lines/week.test.ts && npm run verify
```

## Out of scope

Settlement. Goal editing.

## Notes from earlier reviews

- Without a weekly goal, return `no_goal`.
- Use the spike helper in guardrails; don't define another window.
