# T-045-platform-crew-release-check: Release check for Crew

- Status: review
- Workstream: platform
- Requirement: PRD sections 5, 6, 8 and 9; D31, D32
- Depends: T-042-platform-phase4-gate
- Branch: `task/T-045-platform-crew-release-check`

## Goal

The Phase 3 audit (docs/prs/T-043-audit.md) left Crew out. Audit Crew the same way, and close the review follow-ups.

## Files
- `src/**` (small fixes the audit finds, with their tests)
- `e2e/**`, `test/**`
- `docs/prs/T-045-audit.md` (new)
- `docs/DEPLOY.md`, `docs/JUDGE_GUIDE.md`, `README.md`
- `docs/prs/T-043-audit.md` (one dated follow-up note only)

## Acceptance criteria
- [x] Audit of Crew for accessibility, access control (no one outside a crew can read or change it; a removed member loses access), rate limiting of invite and join, security headers, wording (no "bet" or "wager"), and secrets or real data in git history. Findings listed with what was and was not tested; small ones fixed with a test
- [x] Privacy page checked against what the Crew code stores and deletes
- [x] The 409 join message offers only what the reloaded page can do
- [x] A Hevy join cannot use a different account than the one the form showed; tested
- [x] T-043 audit has a note that judges no longer need operator access control (D31)

## Verify
`npm run verify && npm run e2e`

## Out of scope
Real Hevy, hosting or database accounts. New features. A schema change or a change to game rules: report it instead.
