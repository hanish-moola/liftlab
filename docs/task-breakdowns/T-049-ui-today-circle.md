# T-049-ui-today-circle: Today, Circle, the energy layer and the new words

- Status: review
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
- `src/app/api/auth/connect/route.ts` and its tests (GET only)

## Acceptance criteria
- [ ] Today: your next mark first, the week against your goal, what your circle is waiting on, then practice rounds
- [ ] Circle: season standings and feed in the new look, including invite, join and sharing
- [ ] D41 words everywhere a person reads, including announcer copy, scorecard, privacy page and judge guide; the first mark shown explains itself (which number beats it)
- [ ] You can still only back yourself (More) on your own live marks
- [ ] Payout is still shown before a call is locked; no "bet" or "wager"

- [ ] From the T-047 review: GET /api/auth/connect redirects to /connect (POST unchanged, consent tests moved to the page); practice calls survive switching tabs, or the footer and privacy page say they reset; the You tab has its own page title; the time zone is filled in even before the page script is ready; /connect says Unavailable when Hevy is not configured; privacy says how to clear the appearance setting; remove FlipNumber if unused

- [ ] D42 as in docs/design/redesign/energy.png: clay block on Today, olive block on the lift page, plate rings, serif italic headlines (font bundled locally), motion off under reduced motion, contrast and 320px still pass in both themes
- [ ] A full-screen "Beaten." moment when your own mark is met, including in practice rounds: keyboard and screen-reader accessible, dismissible, shown once per result, with announcer copy that jokes about the mark and never about body or strength; a missed mark stays quiet. Show only real numbers (points and streak only if the app has them); Share reuses the existing scorecard image or is left out

- [ ] From the T-048 review: among bodyweight sets with equal reps the top set prefers more added weight or less assistance; the lift page's eyebrow reads as words (not "weight reps")

## Verify
`npm run verify && npm run e2e`

## Out of scope
Game rules, scoring, database schema, server and API changes unless a criterion needs one (then say why). New dependencies.
