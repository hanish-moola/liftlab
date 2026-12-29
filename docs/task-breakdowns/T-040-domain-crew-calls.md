# T-040-domain-crew-calls: Friend calls, crew balances and seasons

- Status: review
- Workstream: domain
- Requirement: PRD sections 3 and 6
- Depends: T-038-platform-crews
- Branch: `task/T-040-domain-crew-calls`

## Goal

Friends call a shared line; settlement pays crew balances.

## Files
- `src/server/jobs/daily.ts`
- `src/core/**`
- `src/server/crew/**`
- `src/server/live/**`
- `src/server/db/**`
- `src/app/api/crew/**`

## Acceptance criteria
- [x] A crew member can call a shared open line; non-members and unshared lines are refused; the lifter still cannot call under on their own line
- [x] Other callers' picks are hidden until the viewer has called
- [x] Each crew has its own balance, seasons and standings from the ledger (`calls.crew_id`); repeated settlement pays once; RT29 holds
- [x] Late calls, voids, refunds, deletion reversals and D17 behave as they do solo
- [x] Disconnect voids and refunds open friend calls before compacting the ledger
- [x] Reactions are stored as ids from a fixed list only
- [x] Decide and record whether the weekly goal bonus is reversed when its workout is deleted
- [x] Daily maintenance applies top-ups and season resets to every crew balance, including members without Hevy
- [x] Reaching the weekly goal pays every crew member 10 points in that crew's balance, once; ring points also go to each crew where the lifter shares the ring, once per lift per week
- [x] Disconnect folds goal bonuses earned from the departing lifter into `carried_forward`; no remaining row or key contains their ID and totals are unchanged
- [x] From the T-038 review: `createCrew` takes the same user lock as `joinCrew`; crew row locks use `FOR NO KEY UPDATE` so crew ledger inserts cannot deadlock

## Verify
`npm run verify`

## Out of scope
Screens.
