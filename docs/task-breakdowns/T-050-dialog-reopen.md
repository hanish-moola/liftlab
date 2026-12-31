# T-050-dialog-reopen: reopening a sheet right after closing it must work

- Status: review
- Phase: 5

A native dialog restores focus at once, but its close event (and so React's state) arrives later. Reopening in that gap is cancelled by the late event. e2e/crew-sample.spec.ts:11 failed 8 of 20 runs this way.

## Files

- `src/app/board/Sheet.tsx`, `src/components/**`, `src/app/**` dialogs, `e2e/**`

## Acceptance criteria

- [ ] Closing any dialog (Escape, close button, backdrop, action button) and reopening it immediately shows it, fixed once in shared code rather than per button
- [ ] The crew-sample test passes 20 of 20 repeats

## Verify

`npm run verify && npm run e2e`
