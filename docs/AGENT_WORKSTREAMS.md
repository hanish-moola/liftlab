# Workstreams

A workstream is a lead agent that owns a slice of the file tree and spawns task agents. A slice's `Files` list is the exact boundary; the paths below are the general ownership.

## Index of planning docs

- `docs/PRD.md`, `docs/VISION.md`, `docs/DECISIONS.md` (human)
- `docs/ROADMAP.md` — phases, waves, gates, test ownership (Product agent)
- `docs/KICKOFF.md` — prompt that starts the AgentBridge orchestrator
- `docs/HEVY_API.md` — verified API facts (written by T-022)
- `docs/task-breakdowns/` — one file per task slice (Product agent)
- `docs/prs/` — local PR records (fallback when no remote)
- `docs/OPEN_QUESTIONS.md`

| Workstream | Skill | Owned paths | Task id prefix |
|---|---|---|---|
| product | liftlab-product-agent | `docs/ROADMAP.md`, `docs/task-breakdowns/`, this file | `T-` (authors only) |
| platform | liftlab-workstream-lead | root config, CI, `src/server/`, `src/config/` | `T-nnn-platform-*` |
| domain | liftlab-workstream-lead | `src/core/`, `src/sample/`, `scripts/backtest.ts`; rule code in `src/server/` when a slice lists it | `T-nnn-domain-*` |
| experience | liftlab-workstream-lead | `src/app/`, `src/components/`, announcer copy | `T-nnn-ui-*` |
| review | liftlab-reviewer | none (reads PRs; may add `docs/prs/` notes) | n/a |
| integration | liftlab-integrator | `agent/integration` merges, README, release checklist | n/a |

Overlap rule: a slice lists its `Files`; two `ready` slices may not share a file. If they must, Product agent sequences them with `Depends`.

## Task slice format

`docs/task-breakdowns/<task-id>.md` — copy [TEMPLATE.md](task-breakdowns/TEMPLATE.md).
Status: `proposed → ready → in_progress → review → accepted → done` (or `blocked`).

## Review gates

- Product acceptance: every slice-derived PR.
- Code review (tests, a11y, perf, maintainability): every code PR.
- Domain review: when the PRD marks a requirement as domain-critical.
