# T-040-domain-crew-calls: Friend calls, crew balances and seasons

- Status: ready
- Workstream: domain
- Requirement: PRD sections 3 and 6
- Depends: T-038-platform-crews
- Branch: `task/T-040-domain-crew-calls`

## Goal

Friends call a shared line; settlement pays crew balances.

## Files
- `src/core/**`
- `src/server/crew/**`
- `src/server/live/**`
- `src/server/db/**`
- `src/app/api/crew/**`

## Acceptance criteria
- [ ] A crew member can call a shared open line; non-members and unshared lines are refused; the lifter still cannot call under on their own line
- [ ] Other callers' picks are hidden until the viewer has called
- [ ] Each crew has its own balance, seasons and standings from the ledger (`calls.crew_id`); repeated settlement pays once; RT29 holds
- [ ] Late calls, voids, refunds, deletion reversals and D17 behave as they do solo
- [ ] Disconnect voids and refunds open friend calls before compacting the ledger
- [ ] Reactions are stored as ids from a fixed list only
- [ ] Decide and record whether the weekly goal bonus is reversed when its workout is deleted

## Verify
`npm run verify`

## Out of scope
Screens.
