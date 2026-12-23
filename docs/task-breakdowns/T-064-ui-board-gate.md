# T-064-ui-board-gate: Friend board gate

- Status: ready
- Workstream: experience
- Requirement: ROADMAP Phase 2b gate
- Depends: T-063-ui-friend-board
- Branch: `task/T-064-ui-board-gate`

## Goal

Prove the board end to end and remove what it replaced.

## Files

- `e2e/`, `playwright.config.ts`
- `src/app/replay/`, `src/components/replay/` (delete what the board does not use)
- `docs/prs/phase-2b-gate.md`

## Acceptance criteria

- [ ] At 390x844 and 1440x900: pick a friend, make 10 calls, see the scorecard, with no console errors or sideways scroll
- [ ] Keyboard only and reduced motion both complete the flow
- [ ] Planting an overflow or a console error makes the run fail
- [ ] `/replay` redirects to `/`; unused components are gone

## Verify

```bash
npm run verify && npm run e2e
```

## Out of scope

New features.
