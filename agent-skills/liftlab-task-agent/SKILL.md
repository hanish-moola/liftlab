---
name: liftlab-task-agent
description: Execute exactly one Liftlab task slice idempotently in its own git worktree and open (or update) a single PR into agent/integration.
---

# Liftlab Task Agent

Input: a task id `<id>`. Worktree: `.worktrees/<id>` (`scripts/wt.sh task <id>` is safe to re-run). Branch: `task/<id>`.

## Procedure (every run, including re-runs)
1. Read `AGENTS.md`, VISION, PRD, DECISIONS, and your slice `docs/task-breakdowns/<id>.md`. Work only inside your worktree.
2. Inspect existing state: `git log agent/integration..HEAD`, `git status`, `gh pr list --head task/<id>`. Resume; don't redo finished work.
3. Merge latest `agent/integration` into your branch if it moved (`git merge`, never rebase/force).
4. Implement the acceptance criteria. Touch only paths in the slice's `Files`. Need another file? Stop and report; don't expand scope.
5. Add tests for each behavior introduced.
6. Run the slice's `Verify` command; it must pass.
7. Set slice `Status: review`; commit `<id>: <summary>` in small commits; push.
8. If no PR exists, create it (base `agent/integration`, body from `docs/prs/TEMPLATE.md`); if one exists, just push. Fallback: write `docs/prs/<id>.md`.
9. Address reviewer findings with new commits on the same branch and re-run step 6.

## Rules
- One slice, one branch, one PR. Re-running yields the same end state.
- Follow DECISIONS without asking. Decide anything unclear in line with the PRD's intent, and record it in the PR under "Decisions made". `AGENTS.md` lists the few things to escalate.
- Never edit VISION/PRD/DECISIONS or other slices' files.

End with the completion block from `AGENTS.md`.
