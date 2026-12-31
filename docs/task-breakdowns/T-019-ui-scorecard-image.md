# T-019-ui-scorecard-image: Save the scorecard as an image

- Status: ready
- Workstream: experience
- Requirement: PRD section 7 (Replay)
- Depends: T-017-ui-replay
- Branch: `task/T-019-ui-scorecard-image`

## Goal

Save the scorecard as an image, with a preview first. Draw on a native canvas; no new packages.

## Files

- `src/components/replay/Scorecard.tsx`
- `src/components/replay/Replay.module.css`
- `src/components/replay/scorecardImage.ts`
- `src/components/replay/scorecardImage.test.ts`

## Acceptance criteria

- [ ] A button on the scorecard shows a preview of the image before anything is saved
- [ ] The preview offers Save (download) and Close; where the browser can share files it may also offer Share. Nothing is uploaded
- [ ] The image shows the app name, score, verdict, a right/wrong mark per round that doesn't rely on color, the announcer line, and "Sample data"
- [ ] Long text wraps and never overflows the image
- [ ] The preview is keyboard usable, closes with Escape, returns focus, and has alt text
- [ ] Works over plain HTTP on a local network; a failure says so instead of doing nothing

## Verify

```bash
npm run verify
```

## Out of scope

Social posting, links, accounts.
