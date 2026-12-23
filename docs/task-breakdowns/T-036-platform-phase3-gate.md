# T-036-platform-phase3-gate: Phase 3 gate on a fake Hevy

- Status: ready
- Workstream: platform
- Requirement: PRD sections 5, 8 and 9; docs/HEVY_API.md
- Depends: T-030-ui-live
- Branch: `task/T-036-platform-phase3-gate`

## Goal

One end-to-end run: connect, import, open a line, "train" in the fake, webhook, settle, see the result, disconnect.

## Files

`e2e/`, `test/fake-hevy/`, `playwright.config.ts`, `.github/workflows/`, `docs/prs/phase-3-gate.md`

## Acceptance criteria

- [ ] The run above passes locally and in CI (`npm run e2e`), at 390 and 1440 px
- [ ] After disconnect the database holds none of the lifter's data
- [ ] The report says plainly that real Hevy and a real lift are untested

## Verify

```bash
npm run verify
```

## Out of scope

Real Hevy, hosting or database accounts. Real workout data. Crew.
