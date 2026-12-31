# T-049-ui-today-circle: Today and Circle, and the new words

- Status: ready
- Workstream: ui
- Requirement: D38 to D41, docs/design/redesign
- Depends: T-048-ui-journal
- Branch: `task/T-049-ui-today-circle`

## Goal

Today answers "what is my next set", Circle reads like a club, and the words match D41.

## Files
- `src/app/**` (not `src/app/api/**`)
- `src/components/**`
- `e2e/**`, tests that assert changed markup or copy
- `docs/JUDGE_GUIDE.md`, `README.md`
- `src/core/**` (announcer or copy text only)

## Acceptance criteria
- [ ] Today: your next mark first, the week against your goal, what your circle is waiting on, then practice rounds
- [ ] Circle: season standings and feed in the new look, including invite, join and sharing
- [ ] D41 words everywhere a person reads, including announcer copy, scorecard, privacy page and judge guide; the first mark shown explains itself (which number beats it)
- [ ] You can still only back yourself (More) on your own live marks
- [ ] Payout is still shown before a call is locked; no "bet" or "wager"

## Verify
`npm run verify && npm run e2e`

## Out of scope
Game rules, scoring, database schema, server and API changes unless a criterion needs one (then say why). New dependencies.
