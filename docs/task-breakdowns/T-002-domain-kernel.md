# T-002-domain-kernel: Types, config, time, units and history

- Status: review
- Workstream: domain
- Requirement: PRD sections 2, 3, 4, 9; DECISIONS D10, D11, E6, E8
- Depends: T-001-platform-scaffold
- Branch: `task/T-002-domain-kernel`

## Goal

The shared contract every other core task imports. Getting the names right here lets four tasks run in parallel next.

## Files

- `src/core/types.ts`
- `src/core/config.ts, src/core/config.test.ts`
- `src/core/time.ts, src/core/time.test.ts`
- `src/core/units.ts, src/core/units.test.ts`
- `src/core/history.ts, src/core/history.test.ts`

## Acceptance criteria

- [x] Types cover Workout, WorkoutSet, Exercise, Market, Line, NoLine (with a reason code), Call, Outcome, VoidReason, LedgerEntry, Pause, Goal and RingLift, including the DECISIONS additions
- [x] `config.ts` holds every number in PRD sections 2 to 5 and the DECISIONS defaults, plus a `RULE_VERSION`
- [x] Week helpers return Monday to Sunday bounds in a named time zone, and are tested across both daylight saving changes
- [x] RT12: Sunday 11:30 PM local time falls in the right week
- [x] Weight comparisons use the 0.1 kg tolerance; 200 lb x 1.10 equals 220 lb
- [x] History helpers give working sets, top set, sessions by template ID, volume and median, and ignore warm-ups
- [x] One helper, `before(history, openedAt)`, is the only way line code reads history
- [x] Assisted and bodyweight exercises can be identified and excluded

## Verify

```bash
npx vitest run src/core && npm run verify
```

## Out of scope

Any line, payout or rust rule.
