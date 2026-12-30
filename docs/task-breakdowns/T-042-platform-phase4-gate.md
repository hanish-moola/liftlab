# T-042-platform-phase4-gate: Two-user test and judge docs

- Status: review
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
- `src/app/api/crew/route.ts`, `src/app/api/crew/**/*.test.ts`
- `src/app/join/Join.tsx`
- `src/app/privacy/page.tsx` (one sentence only)

## Acceptance criteria
- [ ] Against fake Hevy at both widths: two users share, call each other, train, and both calls settle into crew balances
- [ ] Flag-off test on every route (RT27)
- [ ] DEPLOY.md no longer requires a tester allowlist for judges (D31) and documents `CREW_ENABLED`
- [ ] Judge guide and submission draft describe connecting your own account and Crew, and claim only what was tested
- [ ] In the fake server each code, grant and access token maps to its own user and workouts

- [ ] Joining with a display name says so explicitly to the server, so a Hevy connection made in another tab between the check and the join is never used by mistake; tested
- [ ] The privacy page says an invalidated invite value (not the invite hash) remains after the last member leaves

## Verify
`npm run verify && npm run e2e`

## Out of scope
Real Hevy testing.
