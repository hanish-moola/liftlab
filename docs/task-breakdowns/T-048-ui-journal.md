# T-048-ui-journal: Journal: sessions and lift pages

- Status: done
- Workstream: ui
- Requirement: D38 to D41, docs/design/redesign
- Depends: T-047-ui-shell-themes
- Branch: `task/T-048-ui-journal`

## Goal

A place to review every workout, with a player-style page per lift.

## Files
- `src/app/**` (not `src/app/api/**`)
- `src/components/**`
- `e2e/**`, tests that assert changed markup or copy
- `docs/JUDGE_GUIDE.md`, `README.md`
- `src/core/**` (pure read-only helpers for stats, with tests)

## Acceptance criteria
- [x] Journal → Sessions lists every imported workout, newest first, grouped by week, with volume and set count, and opens one to show its sets
- [x] A lift page per exercise: last top set, estimated max, trend with honest axis labels, and a session-by-session log
- [x] Journal → Lifts shows the five-lift rotation (rust value 0 to 10 as a number and a meter, projection, restart weight, safety notice, add and swap) and all other lifts
- [x] Sample mode shows the same screens from invented data, labelled Sample
- [x] Only the signed-in lifter's own workouts appear; nothing new is shared with a circle
- [x] Empty, loading and error states; large histories stay responsive

## Verify
`npm run verify && npm run e2e`

## Out of scope
Game rules, scoring, database schema, server and API changes unless a criterion needs one (then say why). New dependencies.
