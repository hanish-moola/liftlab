# T-005-domain-rust: Rust value, bank and projection

- Status: review
- Workstream: domain
- Requirement: PRD section 4; DECISIONS D3
- Depends: T-002-domain-kernel
- Branch: `task/T-005-domain-rust`

## Goal

All Rust Ring maths as pure functions.

## Files

- `src/core/rust/value.ts, src/core/rust/value.test.ts`
- `src/core/rust/bank.ts, src/core/rust/bank.test.ts`
- `src/core/rust/projection.ts, src/core/rust/projection.test.ts`

## Acceptance criteria

- [x] RT18: value at 20, 21, 49 and 200 days
- [x] RT17 (bank half): the first session back pays the first half of the bank once
- [x] RT19: checked for every absence from 0 to 400 days
- [x] RT20: a second session 15 to 20 days later pays 10; at 21 days normal rust applies
- [x] RT21: the same lift twice in one week pays once, and the bank waits for a later week
- [x] RT22 (rust half): a 30-day pause adds no rust
- [x] A session needs 2+ working sets of 5+ reps to earn, and earns nothing during a pause
- [x] A new lift starts at 10; a swapped-in lift starts at its true days; a second swap in one week is refused
- [x] The projection matches the PRD formula and is never used to pay a session

## Verify

```bash
npx vitest run src/core/rust && npm run verify
```

## Out of scope

Ledger writes. The ring's visuals.
