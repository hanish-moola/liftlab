# T-014-domain-replay: Replay rounds and score

- Status: ready
- Workstream: domain
- Requirement: PRD sections 1, 2 and 5
- Depends: T-012-domain-phase1-gate
- Branch: `task/T-014-domain-replay`

## Goal

A pure module that turns one lifter's history into 10 fair rounds and scores the player against the line-maker. Reuse `backtest()` for lines and outcomes; don't write a second line engine.

## Files

- `src/core/replay/replay.ts`
- `src/core/replay/replay.test.ts`
- `src/core/config.ts`

## Acceptance criteria

- [ ] Rounds come only from settled (never void) Lift and Session lines
- [ ] At most one round per workout, so one reveal can't give away another
- [ ] Each round has what a card needs, in the lifter's unit: market, start date and time zone, exercise title and called weight (Lift), line, winning number, and recent form from the 3 sessions before the line opened
- [ ] Each round has what a reveal needs: winner, result value, and the sets behind it (exercise, weight, reps)
- [ ] Apart from the round's own start date, card data never includes anything from on or after the line opened (RT1). A test changes the round's own workout and later ones and checks the card is unchanged
- [ ] Selection takes a seed (no `Math.random`), is deterministic, never picks by outcome, and mixes exercises and markets: no more than 4 of one exercise and no more than 6 of one market when enough others exist
- [ ] It accepts round ids already seen, so "another 10" gives new rounds while any remain
- [ ] With fewer than 10 eligible rounds it returns what exists, and says how many
- [ ] Scoring: each right call is a point for the player, each wrong one a point for the line-maker; the verdict is won, lost or draw. It touches no ledger (C4)
- [ ] With the `steady` sample profile (in a test) there are at least 30 eligible rounds, both markets appear, and both sides win somewhere
- [ ] New numbers (round count, mix cap, recent form length) live in `config.ts`

## Verify

```bash
npx vitest run src/core && npm run verify
```

## Out of scope

Step-up and Week rounds (odds markets). UI. Saving progress.
