# T-012-domain-phase1-gate: Phase 1 gate

- Status: review
- Workstream: domain
- Requirement: PRD section 10, Phase 1
- Depends: T-005-domain-rust, T-011-domain-backtest
- Branch: `task/T-012-domain-phase1-gate`

## Goal

Prove the packages work together, and that every Phase 1 test exists.

## Files

- `src/core/phase1.test.ts`
- `docs/prs/phase-1-gate.md`

## Acceptance criteria

- [x] A full simulated season (open, call, train, settle, pause, delete, top up) keeps RT29 true at every step
- [x] RT23: changing ring settings never changes a line or a past payout
- [x] RT16 across Week, Lift and ring points together
- [x] The gate note maps each Phase 1 test in ROADMAP.md to its test file and result
- [x] The gate note includes the backtest output

## Verify

```bash
npx vitest run src/core && npm run backtest && npm run verify
```

## Out of scope

New features. Failures go back to the task that owns the code.
