# T-042-platform-phase4-gate: Two-user test and judge docs

- Status: ready
- Workstream: platform
- Requirement: PRD sections 6 and 10, D31
- Depends: T-041-ui-crew
- Branch: `task/T-042-platform-phase4-gate`

## Goal

Prove two people can call each other's workouts, and make the docs match.

## Files
- `test/fake-hevy/server.ts`
- `e2e/**`
- `playwright.config.ts`
- `scripts/test-db.sh`
- `src/app/board/connected.db.test.ts`
- `docs/JUDGE_GUIDE.md`
- `docs/DEPLOY.md`
- `README.md`

## Acceptance criteria
- [ ] Against fake Hevy at both widths: two users share, call each other, train, and both calls settle into crew balances
- [ ] Flag-off test on every route (RT27)
- [ ] DEPLOY.md no longer requires a tester allowlist for judges (D31) and documents `CREW_ENABLED`
- [ ] Judge guide and submission draft describe connecting your own account and Crew, and claim only what was tested
- [ ] In the fake server each code, grant and access token maps to its own user and workouts

## Verify
`npm run verify && npm run e2e`

## Out of scope
Real Hevy testing.
