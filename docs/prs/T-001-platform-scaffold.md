# PR: T-001-platform-scaffold — App scaffold and checks

- Source: `task/T-001-platform-scaffold`
- Target: `agent/integration`
- Author agent: `T-001-platform-scaffold`
- Status: review (local only, not pushed)

## Summary

Next.js and TypeScript app, one `npm run verify` command, CI, and lint rules that keep `src/core/` pure.

## Verification

`npm ci && npm run verify && scripts/check-core-boundary.sh` passes on a clean install, and the built page serves the app name. The GitHub workflow has not run yet.

## Decisions made

- TypeScript 6.0, not 7.1: eslint-config-next 16.5 needs a version below 6.1.
- ESLint 9, which npm marks as no longer supported: npm chose it to satisfy the Next lint plugins. Revisit when they support 10.
- Core lint also blocks `Math.random` and dynamic imports, so results stay repeatable.
- Core test files may import vitest and `src/sample`; other core files may not.
- No path alias. Relative imports keep the core boundary easy to check.
- DECISIONS.md and OPEN_QUESTIONS.md are updated here with the human's hosting answer, outside this slice's file list.

## Merge notes / risks

`npm run backtest` fails until T-011 adds `scripts/backtest.ts`.
