# T-023-platform-database: Database

- Status: ready
- Workstream: platform
- Requirement: PRD sections 5, 8 and 9; docs/HEVY_API.md
- Depends: T-064-ui-board-gate
- Branch: `task/T-023-platform-database`

## Goal

The PRD section 9 schema plus the DECISIONS data model additions, in Drizzle on Postgres.

## Files

`src/server/db/`, `drizzle.config.ts`, `package.json`, lockfile, `.env.example`, `scripts/test-db.sh`, `.github/workflows/`, `vitest.config.ts`

## Acceptance criteria

- [ ] Every table and field, with migrations that apply to an empty database
- [ ] `ledger.idempotency_key` is unique; repeat settlement cannot pay twice at the database level
- [ ] Tables are unreachable through Supabase's public data API (row level security on, no policies) (E9)
- [ ] Database tests run on a throwaway local Postgres (15 is installed at /opt/homebrew/opt/postgresql@15) and in CI; `npm run verify` passes with no database already running
- [ ] No secrets committed; `.env.example` has empty values

## Verify

```bash
npm run verify
```

## Out of scope

Real Hevy, hosting or database accounts. Real workout data. Crew.
