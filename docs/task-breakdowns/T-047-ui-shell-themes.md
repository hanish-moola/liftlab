# T-047-ui-shell-themes: Shared look, themes and four tabs

- Status: ready
- Workstream: ui
- Requirement: D38 to D41, docs/design/redesign
- Depends: T-046-ui-next-set
- Branch: `task/T-047-ui-shell-themes`

## Goal

Every screen uses one design system in light and dark, reached by four tabs.

## Files
- `src/app/**` (not `src/app/api/**`)
- `src/components/**`
- `e2e/**`, tests that assert changed markup or copy
- `docs/JUDGE_GUIDE.md`, `README.md`

## Acceptance criteria
- [ ] One set of colour, type and spacing tokens with light and dark values; no screen keeps its old navy, lime or chalkboard colours; Jost served by the app itself (next/font), so no outside requests from the browser
- [ ] You tab has Appearance: System (default), Light, Dark; saved on the device; no flash of the wrong theme on load; works before connecting Hevy
- [ ] Tab bar (Today, Journal, Circle, You) on every main screen, with the current tab marked for screen readers; old URLs (/, /crew, /ring, /join, /privacy) still work
- [ ] The You tab holds the existing settings, privacy links and connect or disconnect actions
- [ ] App icon is ink and cream; the scorecard image uses the light look
- [ ] Every existing feature is still reachable; text contrast at least 4.5:1 in both themes; touch targets at least 44px; no horizontal scroll at 320px

## Verify
`npm run verify && npm run e2e`

## Out of scope
Game rules, scoring, database schema, server and API changes unless a criterion needs one (then say why). New dependencies.
