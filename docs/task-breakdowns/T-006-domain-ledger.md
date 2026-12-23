# T-006-domain-ledger: Points ledger

- Status: review
- Workstream: domain
- Requirement: PRD section 5 (Points, Balances); DECISIONS D6, D7
- Depends: T-002-domain-kernel
- Branch: `task/T-006-domain-ledger`

## Goal

Balances built only from ledger entries, with keys that make repeat writes harmless.

## Files

- `src/core/settle/ledger.ts, src/core/settle/ledger.test.ts`

## Acceptance criteria

- [x] Functions return new entries and never change a stored balance
- [x] Every entry has a stable idempotency key; applying the same entries twice changes nothing (RT7, core half)
- [x] Stakes other than 10, 50 or 100, or above the available balance, are refused
- [x] Even payouts return 2x, odds payouts return the line's stored multiplier, refunds return the stake, and point amounts are whole numbers
- [x] Monday top-up brings a balance to 100 and counts points in open calls
- [x] Solo and crew balances are separate, and a new crew season starts at 1,000
- [x] RT29: a randomized test shows the ledger sum always equals the reported balance
- [x] Compacting a history to one `carried_forward` entry keeps the balance

## Verify

```bash
npx vitest run src/core/settle/ledger.test.ts && npm run verify
```

## Out of scope

Deciding who won. Storage.
