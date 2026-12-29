# T-041-ui-crew: Live crew screens

- Status: ready
- Workstream: experience
- Requirement: PRD sections 6 and 7
- Depends: T-037-ui-sample-crew, T-040-domain-crew-calls
- Branch: `task/T-041-ui-crew`

## Goal

Wire the Crew screen to real crews: create, invite, join, share, call, react.

## Files
- `src/app/crew/**`
- `src/components/crew/**`
- `src/app/join/**`
- `src/app/privacy/**`
- `src/app/board/Settings.tsx`
- `e2e/crew-sample.spec.ts`

## Acceptance criteria
- [ ] Flag on and signed in: create a crew, copy the invite link, set sharing with a preview, call friends' lines, react, see standings
- [ ] A friend opens the invite link on a phone and joins with a display name
- [ ] Flag off or signed out: the labeled sample crew, unchanged
- [ ] Privacy notice covers crews, what members see, friends' data and how to delete it
- [ ] 390 and 1440 px, keyboard, reduced motion, accessible names

## Verify
`npm run verify && npm run e2e`

## Out of scope
Push notifications, free text.
