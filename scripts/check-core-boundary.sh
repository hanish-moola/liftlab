#!/usr/bin/env bash
# Proves the src/core lint rules catch each kind of violation.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
dir=src/core/__boundary_check__
trap 'rm -rf "$dir"; rmdir src/core 2>/dev/null || true' EXIT
mkdir -p "$dir"

lint() { npx eslint --format json "$dir/probe.ts" 2>/dev/null || true; }

expect() { # <rule> <code>
  printf '%s\n' "$2" > "$dir/probe.ts"
  if lint | grep -Fq "\"ruleId\":\"$1\""; then echo "caught  $2"
  else echo "MISSED  $2" >&2; exit 1; fi
}

for m in next/server react pg node:fs ../../config/app; do
  expect no-restricted-imports "import * as x from \"$m\"; export { x };"
done
expect no-restricted-syntax 'export const t = Date.now();'
expect no-restricted-syntax 'export const t = new Date();'
expect no-restricted-syntax 'export const r = Math.random();'
expect no-restricted-syntax 'export const m = import("react");'
expect no-restricted-globals 'export const f = fetch("/x");'
expect no-restricted-globals 'export const e = process.env.X;'

printf '%s\n' 'import { x } from "../config"; export const d = new Date(x);' > "$dir/probe.ts"
npx eslint --max-warnings 0 "$dir/probe.ts"
echo "allowed core imports and new Date(value)"
