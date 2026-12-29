# T-038-platform-crews: Crews, invites, friend sign-in and sharing

- Status: review
- Workstream: platform
- Requirement: PRD section 6; T-039 folded in
- Depends: none
- Branch: `task/T-038-platform-crews`

## Goal

Server side of crews behind one flag, off by default: create, invite, join without Hevy, share per market.

## Files
- `src/server/crew/**`
- `src/server/auth/**`
- `src/server/live/disconnect.ts`
- `src/server/db/**`
- `src/app/api/crew/**`
- `src/app/api/auth/**`
- `src/config/crew.ts`
- `src/config/crew.test.ts`
- `.env.example`

## Acceptance criteria
- [x] One server-side flag `CREW_ENABLED`; when off every crew route returns 404 and no route returns another user's data (RT27)
- [x] Invite-only crews of up to 10, enforced under concurrent joins; invite tokens unguessable
- [x] A friend joins by link with a display name and gets a session without a Hevy connection; solo Hevy routes still refuse them
- [x] Sharing is off by default, per crew and per market (Lift, Session, exercise volume, Week, Step-up, Rust Ring)
- [x] One filtered query returns everything a crew can see; it never exposes days away, full workouts, notes or history; turning sharing off hides items on the next request (RT28)
- [x] Disconnect removes the lifter's shared lines and results and keeps friends' points totals only; friends can delete themselves
- [x] The connect consent text stays true with the flag both on and off
- [x] Crew responses show a paused lifter only as 'paused', with no dates or reason, and never return the raw `absence` void reason; show a generic void

## Verify
`npm run verify`

## Out of scope
Calls on other people's lines, reactions, screens.
