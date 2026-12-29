# T-041-ui-crew: Live crew screens

- Status: review
- Workstream: experience
- Requirement: PRD sections 6 and 7
- Depends: T-037-ui-sample-crew, T-040-domain-crew-calls
- Branch: `task/T-041-ui-crew`

## Goal

Wire the Crew screen to real crews: create, invite, join, share, call, react.

## Files
- `src/server/auth/**`
- `src/app/api/auth/**`
- `src/sample/crew.ts`
- `src/sample/crew.test.ts`
- `src/app/crew/**`
- `src/components/crew/**`
- `src/app/join/**`
- `src/app/privacy/**`
- `src/app/board/Settings.tsx`
- `e2e/crew-sample.spec.ts`

## Acceptance criteria
- [x] Flag on and signed in: create a crew, copy the invite link, set sharing with a preview, call friends' lines, react, see standings
- [x] A friend opens the invite link on a phone and joins with a display name
- [x] Flag off or signed out: the labeled sample crew, unchanged
- [x] Privacy notice covers crews, what members see, friends' data and how to delete it
- [x] 390 and 1440 px, keyboard, reduced motion, accessible names
- [x] Leave, remove member, friend self-delete (`/api/auth/friend`) and choosing between Hevy and friend accounts are reachable; time left comes from `scheduledExpiryMs`
- [x] Friend sessions renew while used, or the 30-day limit is stated to friends
- [x] From the T-037 review: viewer name is linked to 'You' in standings; sample points reflect its wins; the call slip explains the chosen side; no Under on your own line; paused and void states handle lists

## Verify
`npm run verify && npm run e2e`

## Out of scope
Push notifications, free text.
