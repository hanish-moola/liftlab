# T-027-platform-live: Sync, live lines, settlement and disconnect (T-027 to T-029, T-034)

- Status: ready
- Workstream: platform
- Requirement: PRD sections 5, 8 and 9; docs/HEVY_API.md
- Depends: T-024-platform-connect
- Branch: `task/T-027-platform-live`

## Goal

Real data flows from Hevy to settled lines, and leaves completely on disconnect.

## Files

`src/server/`, `src/app/api/`, `src/core/` (only for gaps the server exposes), `test/fake-hevy/`

## Acceptance criteria

- [ ] History import sorted by `start_time`, then edits and deletions from the events feed; no titles of workouts, notes, media or profile picture stored
- [ ] Server rules for opening lines, calls, weekly goal, pause and ring picks, using `src/core` only for game logic
- [ ] Webhook verifies the HMAC on the raw body in constant time, returns 200 within 5 seconds, queues work, ignores duplicates
- [ ] Overdue lines settle without an event; workout state is as of the event
- [ ] RT1, RT5 to RT11, RT29 hold against the database
- [ ] Disconnect voids and refunds open calls, then deletes workouts, lines, results, tokens and totals; a reconnect in the same week cannot pay a ring lift twice
- [ ] No route returns another user's data (RT27)

## Carried over from the PR #28 and #29 reviews

- [ ] Lock the line and the affected balances while staking and settling (ledger keys include a revision)
- [ ] Every deletion path, including the daily 7-day one, compacts the ledger first; test it when another user called the lifter's line
- [ ] One bad connection must not stop the daily maintenance pass for the others
- [ ] Job handlers are idempotent or renew their lease
- [ ] New lines check connection eligibility

## Verify

```bash
npm run verify
```

## Out of scope

Real Hevy, hosting or database accounts. Real workout data. Crew.
