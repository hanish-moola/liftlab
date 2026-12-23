# T-001-platform-scaffold: App scaffold and checks

- Status: review
- Workstream: platform
- Requirement: PRD section 9; DECISIONS E1, E2, E7
- Depends: none
- Branch: `task/T-001-platform-scaffold`

## Goal

A Next.js and TypeScript app that builds, with one command that checks everything and a lint rule that keeps the core pure.

## Files

- `package.json, package-lock.json`
- `tsconfig.json, next.config.ts, next-env.d.ts, eslint.config.mjs, vitest.config.ts`
- `.gitignore, .env.example, README.md`
- `.github/workflows/verify.yml`
- `src/app/layout.tsx, src/app/page.tsx`
- `src/config/app.ts, src/config/app.test.ts`
- `scripts/check-core-boundary.sh`

## Acceptance criteria

- [x] `npm run verify` runs lint, typecheck, tests and build, and stops at the first failure
- [x] Lint fails if a file in `src/core/` imports `next`, `react`, a database or network module, or anything outside `src/core/`; it also fails on `Date.now()`, `new Date()` with no arguments, `fetch` and `process.env`
- [x] `scripts/check-core-boundary.sh` proves that rule by linting a temporary bad file, then removes it
- [x] `npm run backtest` is defined and points to `scripts/backtest.ts` (T-011 adds the file)
- [x] CI runs `npm ci && npm run verify` on pull requests to `agent/integration` and `main`
- [x] The product name exists only in `src/config/app.ts`
- [x] `.env.example` has no values, and `.env.local` is ignored by git

## Verify

```bash
npm ci && npm run verify && scripts/check-core-boundary.sh
```

## Out of scope

Database, Playwright, styling, real screens.
