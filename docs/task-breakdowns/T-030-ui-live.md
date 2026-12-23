# T-030-ui-live: My lines, settings, live board, result and badges (T-030 to T-033, T-035)

- Status: ready
- Workstream: experience
- Requirement: PRD sections 5, 8 and 9; docs/HEVY_API.md
- Depends: T-027-platform-live
- Branch: `task/T-030-ui-live`

## Goal

A connected lifter uses the same board on their own data.

## Files

`src/app/`, `src/components/`, `src/core/badges/`, `src/server/` (read models and actions), `e2e/`

## Acceptance criteria

- [ ] Connect Hevy from home; without a connection or configuration the sample board works exactly as before
- [ ] "My lines": name a lift weight, set a weekly goal, see lift, volume, session, week and step-up lines; only "over" on your own live lines
- [ ] "You" and the Rust Ring use real data, with a "how many more sessions" state
- [ ] Result screen shows the sets behind each settled line
- [ ] Settings: units, pause, disconnect and delete with a confirm step; "How lines work" with the guardrail text, evidence links and the line-maker's record
- [ ] The four habit badges
- [ ] Existing board look; accessibility as for the board

## Verify

```bash
npm run verify
```

## Out of scope

Real Hevy, hosting or database accounts. Real workout data. Crew.
