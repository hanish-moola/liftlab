# T-018-ui-rust-ring: Rust Ring screen

- Status: ready
- Workstream: experience
- Requirement: PRD section 4
- Depends: T-013-ui-design-system
- Branch: `task/T-018-ui-rust-ring`

## Goal

The ring, projected points and the lift most worth training next, on sample data that shows a range of rust.

## Files

- `src/app/ring/page.tsx`
- `src/components/ring/Ring.tsx`
- `src/components/ring/Ring.module.css`
- `src/components/ring/view.ts`
- `src/components/ring/view.test.ts`
- `src/sample/ring.ts`
- `src/sample/ring.test.ts`

## Acceptance criteria

- [ ] `sample/ring.ts` derives a clearly fictional history from the sample generator in which the 5 lifts have different days away, including fresh, partly rusted, and one weighted lift 28+ days away
- [ ] A polished steel ring with one segment per lift, rust creeping in as value falls; each segment's value is printed, so color is never the only signal, and the same data is available as a text list
- [ ] Projected points per lift and in total, rounded for display and labeled a projection
- [ ] "Train next": the lift with the most rust, then the most days away, excluding lifts already paid this week. Tested
- [ ] A weighted lift away 28+ days shows its restart weight, rounded down in the display unit (tested), beside the safety notice from `components/copy.ts`
- [ ] "Preview a comeback" plays a short polishing animation, labeled as a preview; none under reduced motion
- [ ] Says "Rust is a game score, not a measure of strength." Never says anyone has lost strength, or that a lift is safe
- [ ] Numbers come from `core` functions and config, never retyped
- [ ] No add, remove or swap controls in this phase (the one-swap-per-week rule arrives with real data)
- [ ] Sample data label on screen; works at 390 and 1440 px

## Verify

```bash
npm run verify
```

## Out of scope

Choosing or swapping lifts. Pause. Real data.
