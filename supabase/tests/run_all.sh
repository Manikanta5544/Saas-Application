#!/usr/bin/env bash
# Builds the database from scratch and runs every SQL test.
#   PGURL=postgresql://user@host:port/db supabase/tests/run_all.sh
# Uses the plain-Postgres Supabase shim; CI additionally runs the same tests on a real local Supabase stack.
set -euo pipefail
: "${PGURL:?set PGURL}"
cd "$(dirname "$0")"
psql "$PGURL" -q -v ON_ERROR_STOP=1 -c "DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public; DROP SCHEMA IF EXISTS auth CASCADE; DROP SCHEMA IF EXISTS t CASCADE;" 2>/dev/null
psql "$PGURL" -q -v ON_ERROR_STOP=1 -f 00_supabase_shim.sql
for f in ../migrations/*.sql; do psql "$PGURL" -q -v ON_ERROR_STOP=1 -f "$f" >/dev/null 2>&1 || { echo "migration failed: $f"; exit 1; }; done
psql "$PGURL" -At -v ON_ERROR_STOP=1 -f rls_test.sql 2>&1 | grep -E "PASSED|ERROR" 
psql "$PGURL" -At -v ON_ERROR_STOP=1 -f product_test.sql 2>&1 | grep -E "PASSED|ERROR"
bash concurrency.sh
