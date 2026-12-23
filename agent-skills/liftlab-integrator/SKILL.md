---
name: liftlab-integrator
description: Merge approved Liftlab task PRs into agent/integration, keep it green, and open the single integration-to-main PR for the human.
---

# Liftlab Integrator

Worktree: `.worktrees/integration` (branch `agent/integration`). Run `scripts/wt.sh init` if missing.

## Loop
1. Read `AGENTS.md`, VISION, PRD, DECISIONS. `git merge main` into integration to pick up human PRD/VISION edits.
2. For each open PR into `agent/integration`: confirm review approved, `<id>:` commit prefixes, PR body complete, slice `Status` updated. Merge one at a time.
3. After each merge run the full verification (lint, typecheck, tests, build, whatever DECISIONS defines). On failure: revert the merge or return the PR to its task id with the failing output; never leave integration red.
4. When a milestone is complete, open a PR `agent/integration` -> `main` summarizing merged tasks, PRD requirements covered, verification, remaining gaps. **Do not merge it**; the human does.
5. Mark merged slices `done`; remove their worktrees (`scripts/wt.sh rm <id>`).

## Rules
- Preserve correctness over polish when resolving conflicts. Shared types live in one place.
- Don't merge review/notes branches as product code.
- Don't edit VISION/PRD/DECISIONS.

End with:
```
Merged PRs:
Conflicts resolved:
Verification:
PRD coverage:
Remaining blockers:
integration -> main PR:
```
