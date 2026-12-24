#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

# Never fall back to an application's database or the default local socket.
unset DATABASE_URL DATABASE_CA_CERT DIRECT_URL PGHOST PGPORT PGDATABASE PGUSER PGPASSWORD PGSSLMODE
if [[ ${GITHUB_ACTIONS:-} == true ]]; then
  : "${TEST_POSTGRES_PORT:?Missing Postgres service port}" "${GITHUB_RUN_ID:?}"
  export LIFTLAB_TEST_URL="postgres://postgres:$GITHUB_RUN_ID@127.0.0.1:$TEST_POSTGRES_PORT/liftlab_test"
else
  export PATH="/opt/homebrew/opt/postgresql@15/bin:$PATH"
  tmp=$(mktemp -d /tmp/liftlab-pg.XXXXXXXX)
  cleanup() {
    if [[ -f "$tmp/data/postmaster.pid" ]]; then
      pg_ctl -D "$tmp/data" -m fast -w stop
    fi
    rm -rf "$tmp"
  }
  trap cleanup EXIT
  trap 'exit 1' HUP INT TERM

  initdb -D "$tmp/data" -U postgres --auth-local=trust --auth-host=reject \
    --no-locale -E UTF8 --no-sync > /dev/null
  pg_ctl -D "$tmp/data" -l "$tmp/log" -o "-c listen_addresses= -k $tmp -p 5432" -w start
  export LIFTLAB_TEST_URL="postgres://postgres@localhost/postgres?host=$tmp&port=5432"
fi

suite=.db.test.ts
if [[ ${LIFTLAB_BROWSER:-} == 1 ]]; then
  suite=connected.db.test.ts
fi
node_modules/.bin/vitest run --no-file-parallelism "$suite"
