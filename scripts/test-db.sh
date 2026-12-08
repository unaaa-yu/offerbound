#!/usr/bin/env bash
# Local dev/test databases on the machine's Postgres 16 (Debian pg_ctlcluster layout).
# CI uses a postgres service container instead and only needs the migrate step.
set -euo pipefail

PG_VERSION="${PG_VERSION:-16}"
PG_PASSWORD="${PG_PASSWORD:-postgres}"
BASE_URL="postgres://postgres:${PG_PASSWORD}@localhost:5432"

if command -v pg_ctlcluster >/dev/null; then
  if ! pg_lsclusters -h | awk -v v="$PG_VERSION" '$1==v && $2=="main" && $4=="online"' | grep -q .; then
    pg_ctlcluster "$PG_VERSION" main start
  fi
  run_psql() { su postgres -c "psql -v ON_ERROR_STOP=1 -qAt $*"; }
  run_psql "-c \"ALTER USER postgres PASSWORD '${PG_PASSWORD}'\""
  for db in offerbound_dev offerbound_test offerbound_e2e; do
    if [ "$(run_psql "-c \"SELECT 1 FROM pg_database WHERE datname = '${db}'\"")" != "1" ]; then
      run_psql "-c \"CREATE DATABASE ${db}\""
    fi
  done
fi

cd "$(dirname "$0")/.."
for db in offerbound_dev offerbound_test offerbound_e2e; do
  DIRECT_URL= DATABASE_URL="${BASE_URL}/${db}" pnpm exec drizzle-kit migrate
done

echo
echo "DATABASE_URL=${BASE_URL}/offerbound_dev"
echo "TEST_DATABASE_URL=${BASE_URL}/offerbound_test"
echo "E2E_DATABASE_URL=${BASE_URL}/offerbound_e2e"
