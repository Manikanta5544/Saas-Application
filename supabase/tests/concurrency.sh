#!/usr/bin/env bash
# Proves the Free-plan limit is atomic: N parallel sessions race to insert into a
# tenant with room for 3 notes; exactly 3 may succeed. (The original check-then-insert
# trigger let several through.)
# Usage: PGURL=postgresql://user@host:port/db supabase/tests/concurrency.sh
set -euo pipefail
: "${PGURL:?set PGURL}"
psql "$PGURL" -q -v ON_ERROR_STOP=1 <<'SQL'
DELETE FROM auth.users WHERE email LIKE 'race%@acme.test';
INSERT INTO auth.users (id, email, raw_app_meta_data)
  SELECT ('00000000-0000-0000-0000-0000000001' || lpad(g::text, 2, '0'))::uuid, 'race' || g || '@acme.test',
         '{"tenant_slug":"acme","role":"member"}'::jsonb FROM generate_series(1, 8) g;
DELETE FROM public.notes WHERE tenant_id = (SELECT id FROM public.tenants WHERE slug = 'acme');
UPDATE public.tenants SET subscription_plan = 'free', note_limit = 3 WHERE slug = 'acme';
SQL
for g in 1 2 3 4 5 6 7 8; do
  uid="00000000-0000-0000-0000-0000000001$(printf '%02d' "$g")"
  ( psql "$PGURL" -q -v ON_ERROR_STOP=1 -c "BEGIN; SELECT set_config('request.jwt.claims', '{\"sub\":\"$uid\"}', true); SET LOCAL ROLE authenticated; INSERT INTO public.notes (title) VALUES ('race $g'); COMMIT;" >/dev/null 2>&1 || true ) &
done
wait
count=$(psql "$PGURL" -Atq -c "SELECT count(*) FROM public.notes WHERE tenant_id = (SELECT id FROM public.tenants WHERE slug='acme')")
psql "$PGURL" -q -c "DELETE FROM public.notes WHERE tenant_id = (SELECT id FROM public.tenants WHERE slug='acme'); DELETE FROM auth.users WHERE email LIKE 'race%@acme.test';"
if [ "$count" != "3" ]; then echo "FAIL: expected exactly 3 notes under a limit of 3, got $count"; exit 1; fi
echo "ok - 8 concurrent inserts, limit 3 -> exactly $count stored"
