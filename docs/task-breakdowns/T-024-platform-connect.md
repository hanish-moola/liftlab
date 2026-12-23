# T-024-platform-connect: Hevy client, jobs and OAuth (T-024 to T-026)

- Status: ready
- Workstream: platform
- Requirement: PRD sections 5, 8 and 9; docs/HEVY_API.md
- Depends: T-023-platform-database
- Branch: `task/T-024-platform-connect`

## Goal

A lifter connects Hevy and we hold working tokens safely.

## Files

`src/server/hevy/`, `src/server/jobs/`, `src/server/auth/`, `src/server/db/`, `src/app/api/`, `src/config/`, `.env.example`, `test/fake-hevy/`, `vercel.json`

## Acceptance criteria

- [ ] Typed client for only the endpoints in HEVY_API.md, with the three read scopes
- [ ] One throttle shared through Postgres at 800 per 5 minutes; a 429 waits out the window
- [ ] Job queue in Postgres with retry, plus a daily scheduled route protected by a secret (E4, E5)
- [ ] OAuth with a random `state` checked on return; lifters are 16 or over; purpose and permissions shown before connecting
- [ ] Tokens encrypted at rest (AES-256-GCM); session cookie is httpOnly, secure in production, sameSite
- [ ] Refresh is locked per user and the new token is saved before use; a failing refresh keeps data, stops new lines and asks to reconnect (C9)
- [ ] No tokens or workout contents in logs
- [ ] A fake Hevy server drives tests of all of the above

## Verify

```bash
npm run verify
```

## Out of scope

Real Hevy, hosting or database accounts. Real workout data. Crew.
