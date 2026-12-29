# T-037-ui-sample-crew: Sample crew: feed, standings, reactions

- Status: review
- Workstream: experience
- Requirement: PRD section 6, D31, D32
- Depends: none
- Branch: `task/T-037-ui-sample-crew`

## Goal

A Crew screen a judge can use with no friends and no sign-in, built from invented data and reusable by T-041 for live data.

## Files
- `src/app/board/Board.tsx`
- `src/app/board/board.module.css`
- `src/app/crew/**`
- `src/components/crew/**`
- `src/sample/crew.ts`
- `src/sample/crew.test.ts`
- `src/components/AppShell.tsx`
- `src/components/AppShell.module.css`
- `e2e/crew-sample.spec.ts`

## Acceptance criteria
- [x] `/crew` shows the four PRD section 6 feed items, standings and sharing controls with a preview, labeled as sample data
- [x] A friend's call is hidden until the viewer has made their own
- [x] About 20 fixed reactions, no free text; jokes target the call, never a body, weight or strength
- [x] Presentational components take data as props; they do not fetch
- [x] The feed never shows days away, full workouts, notes or history
- [x] Reachable from the app shell; works at 390 and 1440 px, by keyboard, with reduced motion; no gambling words
- [x] Reachable from the home board as well as the app shell
- [x] The sample feed includes a paused lifter and a generic void

## Verify
`npm run verify && npm run e2e`

## Out of scope
Server code, database, real crews.
