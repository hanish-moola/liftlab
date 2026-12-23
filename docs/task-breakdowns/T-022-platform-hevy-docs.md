# T-022-platform-hevy-docs: Verify the Hevy API facts

- Status: review
- Workstream: platform
- Requirement: PRD section 8
- Depends: none
- Branch: `task/T-022-platform-hevy-docs`

## Goal

Read Hevy's live docs and record what the client must do. Research only, so it can run during Phase 1.

## Files

- `docs/HEVY_API.md`

## Acceptance criteria

- [x] Every row in the PRD section 8 table is marked confirmed, changed or not found, with a link and the date read
- [x] Records the exact OAuth flow, scopes, endpoints, page limits, webhook payload and signing, and event format
- [x] States whether a workout has a creation time as well as start_time
- [x] Quotes the terms on display, social feeds and sample data that decide whether the sample crew is allowed
- [x] Any difference from the PRD is also added to `docs/OPEN_QUESTIONS.md`
- [x] No keys, tokens or account data in the file

## Verify

```bash
test -s docs/HEVY_API.md && grep -q 'https://' docs/HEVY_API.md
```

## Out of scope

Writing the client. Contacting Hevy.
