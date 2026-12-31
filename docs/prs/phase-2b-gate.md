# Phase 2b friend board gate

December 23, 2026 · T-063 and T-064 · `task/T-063-ui-friend-board`

**Automated checks passed.** The roadmap’s unaided phone observation is pending.

| Check | Observed result |
| --- | --- |
| `npm run verify` | Lint, typecheck, all 452 tests in 30 files and production build passed. |
| `npm run e2e` | All 8 tests passed on the production build, four at each viewport. |
| Planted horizontal overflow | Both viewport runs failed with 600 px of excess width. |
| Planted console error before reload | Both viewport runs failed with the injected message after reload. |

The sandbox initially denied temporary directory creation in seven existing backtest CLI tests. Verification passed with access to the system temporary directory. Playwright used the installed Chromium cache and its managed server on `127.0.0.1:3100`. No packages or browsers were downloaded. The deliberate failures were isolated to temporary tests and removed before the final run.

## Coverage

The [Playwright suite](../../e2e/phase2.spec.ts) runs at 390 × 844 with touch and 1440 × 900 with a mouse. Each size also runs ten calls with Tab and Enter alone and ten with reduced motion. The tests check the points controls and return, reveal and working sets, score against the line-maker, preview and PNG download. A fast second activation leaves the reveal open. The pointer flow continues with ten solo calls and checks that the second scorecard contains only that batch. Reload restores 1,000 practice points and ten open solo lines.

The suite checks for document and dialog overflow, console errors, hydration warnings and uncaught exceptions. It covers both retired routes, exercise filtering and the Rust Ring link and comeback preview. Screenshots were inspected at both widths. Contrast spot checks included muted text on a tile (6.70∶1), the loss label on a tile (7.67∶1) and the primary action (16.39∶1).

[Board tests](../../src/app/board/data.test.ts) cover past-only lines, distinct workouts per card, working-set evidence, the eight-session minimum, training spikes, a long absence and missing exercises.

## Decisions made

- The approved board is home. Both `/board` and `/replay` redirect to `/`. Hevy remains unavailable.
- “You” starts at 0–0 against the line-maker with ten invented past workouts to call. The existing sample friends keep their invented records against the player.
- Each set of ten new calls across the board gets a scorecard after the last reveal closes. A correct call scores one regardless of points chosen. Revisiting a result does not count again. Calls and practice points stay on the page.
- Exercise volume uses the core opener and resolver. One workout supplies one card, so a reveal cannot show another card’s sets.

## Human check

Pending. A human observer still needs to watch one person make ten calls on a phone without help. The automated touch runs cover browser behavior only.
