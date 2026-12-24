# T-017-ui-replay: Replay screen

- Status: ready
- Workstream: experience
- Requirement: PRD sections 1 and 7 (Replay)
- Depends: T-013-ui-design-system, T-014-domain-replay, T-015-ui-announcer
- Branch: `task/T-017-ui-replay`

## Goal

Ten ten-second rounds on a phone, using the `steady` sample profile. A first-time player needs no help. The reveal is the signature moment: spend the effort there.

## Files

- `src/app/replay/page.tsx`
- `src/components/replay/Replay.tsx`
- `src/components/replay/Replay.module.css`
- `src/components/replay/RoundCard.tsx`
- `src/components/replay/Reveal.tsx`
- `src/components/replay/Scorecard.tsx`
- `src/components/replay/format.ts`
- `src/components/replay/format.test.ts`
- `src/components/Button.module.css`

## Acceptance criteria

- [ ] One card at a time: date, exercise and called weight (or the session), the line, recent form, and two large buttons, Over and Under, within thumb reach
- [ ] The card says what the call means in plain words, such as "Over: 9 reps or more"
- [ ] The first card explains the game in one or two sentences; no separate tutorial
- [ ] The reveal flips to the result, says right or wrong in words (not only color), shows the sets behind it and one announcer line
- [ ] Round number and running score (you against the line-maker) are always visible
- [ ] After 10: a scorecard with the score, verdict, a scorecard announcer line, each round's result, "Another 10" (new rounds) and a link to `/ring`
- [ ] A double tap can't answer the next card or skip a reveal by accident
- [ ] Full keyboard use: focus moves to the next sensible control after each step, and results are announced to screen readers
- [ ] Reduced motion shows the result at once
- [ ] The sample data label is on screen at every step
- [ ] Works when served over plain HTTP on a local network (no secure-context-only APIs), with no hydration warnings
- [ ] The replay pool is built on the server (it takes seconds) and passed to the client, so a phone never runs the backtest
- [ ] Hover styles apply only where the device can hover, so a tap never leaves a button looking chosen (PR #18 review)
- [ ] The flip animation is checked in a production build, with and without reduced motion (PR #18 review)
- [ ] Dates use the round's time zone; numbers and units are formatted in one tested helper

## Verify

```bash
npm run verify
```

## Out of scope

Saving the scorecard image (T-019). Saving progress across reloads. Points balances (Replay is score only).
