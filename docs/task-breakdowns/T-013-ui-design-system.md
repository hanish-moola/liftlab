# T-013-ui-design-system: Scoreboard design system

- Status: ready
- Workstream: experience
- Requirement: PRD section 7 (design direction)
- Depends: T-012-domain-phase1-gate
- Branch: `task/T-013-ui-design-system`

## Goal

The stadium-scoreboard look every Phase 2 screen is built from. Plain CSS and CSS modules, no new packages, no web-font downloads.

## Files

- `src/app/globals.css`
- `src/app/layout.tsx`
- `src/components/AppShell.tsx`
- `src/components/AppShell.module.css`
- `src/components/Button.tsx`
- `src/components/Button.module.css`
- `src/components/FlipNumber.tsx`
- `src/components/FlipNumber.module.css`
- `src/components/SampleBadge.tsx`
- `src/components/copy.ts`
- `src/components/tokens.test.ts`

## Acceptance criteria

- [ ] Color, spacing and type tokens are CSS variables in `globals.css`: old stadium scoreboard, chalk, strong numerals. Nothing that looks like a sportsbook or casino
- [ ] `tokens.test.ts` reads `globals.css` and proves every text/background token pair used has at least 4.5:1 contrast
- [ ] `FlipNumber` shows a number or short string as flip digits, flips when the value changes, is read by screen readers as one value, and doesn't move under `prefers-reduced-motion`
- [ ] `Button` is a native button (or link) with a visible focus style and a target at least 48 px tall
- [ ] `AppShell` gives a mobile-first layout for 390 px that also works at 1440 px, with room for one-thumb controls at the bottom, and links home
- [ ] `SampleBadge` says the data is sample data, in words, not only color
- [ ] `copy.ts` exports the PRD section 3 safety notice, word for word, using `APP_NAME`
- [ ] The layout sets a mobile viewport and allows zoom

## Verify

```bash
npm run verify
```

## Out of scope

Screens (T-016 to T-018).
