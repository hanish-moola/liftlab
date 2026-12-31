# T-016-ui-landing: Landing screen

- Status: ready
- Workstream: experience
- Requirement: PRD section 7 (landing)
- Depends: T-013-ui-design-system
- Branch: `task/T-016-ui-landing`

## Goal

One sentence, Connect Hevy, Try with sample data.

## Files

- `src/app/page.tsx`
- `src/app/page.module.css`

## Acceptance criteria

- [ ] App name from `APP_NAME`, one sentence saying what it does, and "play points only"
- [ ] The main action is "Try with sample data" and goes to `/replay`
- [ ] "Connect Hevy" is visibly and accessibly unavailable, saying it isn't built yet
- [ ] A secondary link goes to `/ring`
- [ ] The safety notice from `components/copy.ts` is shown
- [ ] Fits 390 px with the main action reachable without scrolling; also works at 1440 px

## Verify

```bash
npm run verify
```

## Out of scope

OAuth. The Replay and ring screens.
