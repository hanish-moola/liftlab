# T-046-ui-next-set: Rebrand as Next Set

- Status: review
- Workstream: ui
- Requirement: D37
- Depends: T-045-platform-crew-release-check
- Branch: `task/T-046-ui-next-set`

## Goal

The product is Next Set: friends call each other's next set, and Hevy settles it.

## Files
- `src/config/app.ts`
- `src/app/**` (metadata, copy, icon, styles; no server or API logic)
- `src/components/**` (header, wordmark, scorecard, copy)
- `e2e/**`, tests that assert changed copy
- `README.md`, `docs/JUDGE_GUIDE.md`, `docs/DEPLOY.md`

## Acceptance criteria
- [ ] Name is "Next Set" everywhere a person sees it, still from the one constant in code (E7)
- [ ] One short tagline about calling the next set, used in the page description, home and submission draft
- [ ] A simple wordmark in the header and an original app icon (`src/app/icon.svg`), in the existing palette, contrast and touch targets unchanged or better
- [ ] Scorecard image carries the new name and still fits at its size
- [ ] Judge guide, submission draft and README read as Next Set; no claim of testing that did not happen
- [ ] No "bet" or "wager"; no Hevy branding; game rules, evidence claims and safety text keep their meaning

## Verify
`npm run verify && npm run e2e`

## Out of scope
Renaming the GitHub repo, package, database or cookie names. Game rules. New screens.
