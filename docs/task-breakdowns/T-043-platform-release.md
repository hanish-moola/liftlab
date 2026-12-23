# T-043-platform-release: Privacy page, judge guide and release check (T-043 to T-045)

- Status: ready
- Workstream: platform
- Requirement: PRD sections 5, 8 and 9; docs/HEVY_API.md
- Depends: T-036-platform-phase3-gate
- Branch: `task/T-043-platform-release`

## Goal

Ready to deploy and submit once the accounts exist.

## Files

`src/app/privacy/`, `README.md`, `docs/JUDGE_GUIDE.md`, `docs/DEPLOY.md`, small fixes the audit finds

## Acceptance criteria

- [ ] Privacy page: what is read, stored, why, how to delete (Terms clauses 7 to 9), matching what the code does
- [ ] DEPLOY.md: exact steps and environment variables for Vercel, Supabase and registering the Hevy app
- [ ] Judge instructions and a draft submission text
- [ ] Audit of accessibility, security headers, wording (no "bet" or "wager"), secrets in history; findings listed, small ones fixed

## Verify

```bash
npm run verify
```

## Out of scope

Real Hevy, hosting or database accounts. Real workout data. Crew.
