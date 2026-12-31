# Open Questions

Agents append here. Only for things an agent can't decide: money, outside contact, legal or privacy risk, or loosening a safety guardrail.

Format: `- [ ] (<agent/task-id>, <date>) question — blocking: yes/no — proposed default: ...`

## Needs the human

- [x] (product, 2026-12-22) Hevy crew sharing: the human said "We're good, no issue". Save Hevy's written approval before Crew goes live — blocking: Phase 4 launch, needed by January 4 — proposed default: skip real Crew without it — answered 2026-12-31: the human has Hevy's written approval; CREW_ENABLED turned on in production
- [ ] (product, 2026-12-22) Register the Hevy app. The human said Pro is no issue — blocking: Phase 3, needed by December 31 — proposed default: none
- [x] (product, 2026-12-22) Ask Hevy how many of the 10 test accounts to keep for judges — blocking: no — proposed default: keep 5 free **Answered: judges don't count (D31).**
- [ ] (product, 2026-12-22) Create the Vercel and Supabase projects — blocking: Phase 3, needed by December 31 — proposed default: free plans; confirm any cost first
- [x] (product, 2026-12-22) Final product name — blocking: no, needed by January 10 — proposed default: Called Shot — answered: Next Set (D37)
- [x] (T-022, 2026-12-22) Hevy Terms 6(d) forbids combining data across users for statistics, even aggregated, but the PRD's fairness target and Phase 3 gate pool all test accounts (and the published line-maker record may too) — blocking: Phase 3 gate — proposed default: never pool; backtest and judge each account separately **Answered: test separately (C8).**
- [x] (T-022, 2026-12-22) Hevy Labs permits testing with 10 accounts before review; Terms clause 4 requires Approval before offering OAuth to other users beyond permitted testing. Confirm judges count as testing — blocking: no — proposed default: treat judges as covered, up to 10 accounts **Answered: they can connect (D31).**
- [ ] (T-022, 2026-12-22) `/v1/workouts` has no documented order (PRD says newest first) — blocking: no — proposed default: sort by start_time ourselves
- [x] (T-022, 2026-12-22) Terms clause 2 counts data that can *link to* source data as Hevy Data, so the points totals the PRD keeps after disconnect may need deleting under clause 9 — blocking: Phase 3 (T-034 disconnect) — proposed default: delete the disconnected user's totals too unless Hevy says otherwise **Deferred: building locally, not needed yet (C10).**
- [x] (T-022, 2026-12-22) How long to keep data while a token refresh fails but revocation is unconfirmed (Hevy sets no period; clause 9) — blocking: Phase 3 — proposed default: delete after 7 days without a reconnect **Answered: 7 days (C9).**
- [ ] (T-024, 2026-12-23) With a real Hevy app, check what a wrong client secret returns; only `invalid_client` and `unauthorized_client` are treated as our config error, anything else starts the 7-day refresh clock — blocking: before real users connect — proposed default: none
