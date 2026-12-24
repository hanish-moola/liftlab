# T-020-ui-phase2-gate: Phase 2 gate

- Status: ready
- Workstream: experience
- Requirement: PRD section 10, Phase 2
- Depends: T-016-ui-landing, T-017-ui-replay, T-018-ui-rust-ring
- Branch: `task/T-020-ui-phase2-gate`

## Goal

Playwright proves the main flow works on a phone and a desktop.

## Files

- `playwright.config.ts`
- `e2e/phase2.spec.ts`
- `package.json`
- `package-lock.json`
- `.gitignore`
- `.github/workflows/verify.yml`
- `eslint.config.mjs`
- `docs/prs/phase-2-gate.md`

The orchestrator installs `@playwright/test` and Chromium before dispatching.

## Acceptance criteria

- [ ] `npm run e2e` builds, serves and tests with Chromium only, at 390 px and 1440 px wide
- [ ] Flow: landing, sample data, 10 rounds, scorecard, another 10, Rust Ring
- [ ] The same 10 rounds can be finished with the keyboard alone
- [ ] With reduced motion, results appear without animation
- [ ] No console errors and no horizontal scrolling on any screen
- [ ] The sample data label is visible on Replay and the ring
- [ ] CI installs Chromium and runs `npm run e2e`
- [ ] The gate note records the results and how to serve the app to a phone on the same network

## Verify

```bash
npm run e2e && npm run verify
```

## Out of scope

New features. Failures go back to the task that owns the code.
