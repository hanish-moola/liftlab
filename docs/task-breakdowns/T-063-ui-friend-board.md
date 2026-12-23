# T-063-ui-friend-board: Friend board as the app

- Status: ready
- Workstream: experience
- Requirement: PRD section 7 (v6); DECISIONS C13, D22, D24 to D26
- Depends: T-061-ui-board-mock, T-062-domain-exercise-volume
- Branch: `task/T-063-ui-friend-board`

## Goal

Turn the approved prototype into the app, without changing how it looks or flows.

## Files

- `src/app/page.tsx`, `src/app/page.module.css`, `src/app/layout.tsx`, `src/app/globals.css`
- `src/app/board/` (becomes the home page; `/board` redirects to `/`)
- `src/components/board/`
- `src/components/replay/Scorecard.tsx`, `src/components/replay/scorecardImage.ts`, `src/components/replay/format.ts` and their tests
- `src/components/announcer/`

## Acceptance criteria

- [ ] `/` is the friends board, with one sentence that explains the game
- [ ] "You" is listed first and calls your own past workouts
- [ ] Exercise volume lines come from the core line module; no "Trial line" label remains
- [ ] After every 10 calls: the scorecard with you against the line-maker, and Save image with preview
- [ ] The Rust Ring is one tap from the home page
- [ ] No line ever reveals another card's result
- [ ] Sample data and invented records are labeled on every screen
- [ ] "Call", "line" and "points" only; 4.5:1 contrast, keyboard, reduced motion, 390 and 1440 px

## Carried over from the PR #25 review

- [ ] A double tap on "Lock it in" cannot skip the reveal
- [ ] The stake buttons are a labeled group
- [ ] Exercise volume lines apply the spike and minimum-history rules (via the core module); no absence rule, as for Session (D23)

## Verify

```bash
npm run verify
```

## Out of scope

Real friends, saving points or calls, Hevy.
