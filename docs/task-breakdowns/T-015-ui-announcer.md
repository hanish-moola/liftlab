# T-015-ui-announcer: Announcer copy

- Status: ready
- Workstream: experience
- Requirement: PRD section 7 (announcer copy)
- Depends: T-012-domain-phase1-gate
- Branch: `task/T-015-ui-announcer`

## Goal

Handwritten lines chosen by outcome. Dry and funny. No AI model at runtime, no dependencies.

## Files

- `src/components/announcer/announcer.ts`
- `src/components/announcer/lines.ts`
- `src/components/announcer/announcer.test.ts`

## Acceptance criteria

- [ ] At least 40 distinct handwritten lines
- [ ] Round lines are picked from what happened: right or wrong, the side called, and whether it was close or a blowout. Scorecard lines are picked by verdict, including 10/10 and 0/10
- [ ] Every reachable category has at least 3 lines
- [ ] The input is plain data (side, winner, line, result, and a seed or index); it imports nothing from replay
- [ ] The same input gives the same line, and ten rounds in a row in one category don't repeat until the category runs out
- [ ] Any `{line}` or `{result}` placeholder is filled; no braces reach the screen
- [ ] Jokes target the call, never anyone's body, weight or strength
- [ ] A test bans "bet", "wager", "odds are", "safe", "ready", "recovered", "weak", "fat" and "skinny" as words

## Verify

```bash
npm run verify
```

## Out of scope

UI. Crew reactions.
