#!/usr/bin/env bash
# Idempotent worktree manager. Usage: wt.sh init | task <id> | rm <id> | status
set -euo pipefail
# Always work from the main checkout, even when called inside a worktree.
cd "$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")"
root="$(pwd -P)"
INTEG=agent/integration

add() { # <path> <branch> <base>
  local path="$root/.worktrees/$1" branch=$2 base=$3
  if git worktree list --porcelain | grep -Fqx "worktree $path"; then echo "exists  $path ($branch)"; return; fi
  if git show-ref --verify --quiet "refs/heads/$branch"; then git worktree add "$path" "$branch"
  else git worktree add --no-track -b "$branch" "$path" "$base"; fi
  echo "created $path ($branch)"
}

case "${1:-status}" in
  init)
    git show-ref --verify --quiet "refs/heads/$INTEG" || git branch "$INTEG" main
    add integration "$INTEG" "$INTEG"
    add product agent/product "$INTEG"
    ;;
  task)
    id=${2:?task id required, e.g. T-001-scaffold}
    git show-ref --verify --quiet "refs/heads/$INTEG" || { echo "run: scripts/wt.sh init" >&2; exit 1; }
    base=$INTEG
    # Start from the latest merged work when a remote exists.
    if git fetch -q origin "$INTEG" 2>/dev/null; then base=origin/$INTEG; fi
    add "$id" "task/$id" "$base"
    ;;
  rm)
    id=${2:?task id required}
    git worktree remove "$root/.worktrees/$id"   # refuses if dirty
    ;;
  status)
    git worktree list
    ;;
  *) echo "usage: wt.sh init|task <id>|rm <id>|status" >&2; exit 2 ;;
esac
