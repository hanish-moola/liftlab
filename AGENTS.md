# Liftlab Agent Operating Guide

Humans own **vision and PRD**. Agents own everything else: planning, code, review, integration.

## Human surface (the only files a human edits)

- [docs/VISION.md](docs/VISION.md) — why, who for, what "great" looks like
- [docs/PRD.md](docs/PRD.md) — what to build, acceptance criteria
- [docs/DECISIONS.md](docs/DECISIONS.md) — locked decisions (human may add; agents may only propose)

The human can overrule any of these. Agents have free rein on decisions that keep with the project's intent (DECISIONS C6):

- Task agents write each decision in their PR under "Decisions made" and in their chat report.
- The Product agent copies lasting ones into `DECISIONS.md`, and updates the PRD if a rule changed.
- Only the Product agent edits these files.

## Required reading (every agent, every session)

1. This file
2. `docs/VISION.md`, `docs/PRD.md`, `docs/DECISIONS.md`
3. `docs/ROADMAP.md` (current phase, waves, gates) and `docs/AGENT_WORKSTREAMS.md`
4. Your skill in `agent-skills/`

## Branch & worktree model

```
main                     human-owned; PRD/VISION live here
 └─ agent/integration    long-lived; every PR targets this branch
     ├─ agent/product    long-lived; turns PRD into task slices
     └─ task/<task-id>   one per task slice; short-lived; PR -> agent/integration
```

Worktrees live in `.worktrees/` (gitignored). `scripts/wt.sh` manages them:

```bash
scripts/wt.sh init            # create integration + product worktrees (safe to re-run)
scripts/wt.sh task T-001-foo  # create/reuse task worktree + branch (safe to re-run)
scripts/wt.sh status
scripts/wt.sh rm T-001-foo    # remove a finished task worktree
```

`integration -> main` is the only PR a human merges.

## Phases

One phase at a time. Don't start a task from a later phase until the gate in `docs/ROADMAP.md` passes, unless the roadmap says it can run early.

## Agent hierarchy

1. **Product agent** reads PRD, writes task slices in `docs/task-breakdowns/`.
2. **Workstream leads** (one per workstream in `AGENT_WORKSTREAMS.md`) take `ready` slices and spawn **task agents**, one per slice, in parallel.
3. **Task agents** do exactly one slice in its own worktree and open a PR into `agent/integration`.
4. **Reviewer agents** review PRs against the slice's acceptance criteria.
5. **Integrator** merges approved PRs, keeps `agent/integration` green, and opens `integration -> main`.

## Idempotent tasks

A task agent may be killed and re-run at any time. Re-running must converge, never duplicate:

- The task id is the identity: branch `task/<id>`, worktree `.worktrees/<id>`, slice `docs/task-breakdowns/<id>.md`.
- Start by inspecting state: slice `Status`, existing branch/commits, existing PR (`gh pr list --head task/<id>`). Resume from there.
- Never open a second PR for the same branch; push to update the existing one.
- Touch only files in the slice's `Files` list. Done-check is the slice's `Verify` command, which must pass from a clean checkout of the branch.
- Don't amend, rebase, or force-push others' branches. Your own task branch: new commits only.

## Commits & PRs

- Commit message: `<task-id>: <imperative summary>` (e.g. `T-003-auth: add session store`).
- PR: base `agent/integration`, head `task/<id>`, body from [docs/prs/TEMPLATE.md](docs/prs/TEMPLATE.md).
  `gh pr create --base agent/integration --head task/<id> --title "<id>: <summary>" --body-file <file>`
  If `gh`/remote is unavailable, save the same body to `docs/prs/<id>.md` as the canonical record.
- Run the slice's `Verify` command before every push.

## Escalate (via `docs/OPEN_QUESTIONS.md`) only when

- It would go against the intent of VISION or the PRD, or loosen a safety guardrail
- It costs money, contacts someone outside, or carries legal or personal-data risk
- Two slices need the same file and ownership can't be split


Otherwise decide, including on ambiguous game rules, document it, and continue.

## Doc hygiene

When a slice's state changes, update its `Status` in the same commit. New planning docs must be linked from the index in `AGENT_WORKSTREAMS.md`.

## Completion output (every agent)

```
Task/Workstream:
Branch / Worktree:
PR:
Changed files:
Verification:
Acceptance covered:
Decisions made:
Known gaps:
Merge risks:
```
