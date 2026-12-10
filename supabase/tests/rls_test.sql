-- Security regression tests. Run after the shim and all migrations:
--   psql -v ON_ERROR_STOP=1 -f supabase/tests/rls_test.sql
-- Every block either asserts what a role CAN do or that an attack is rejected.
\set ON_ERROR_STOP on
CREATE SCHEMA IF NOT EXISTS t;
GRANT USAGE ON SCHEMA t TO authenticated, anon;

CREATE OR REPLACE FUNCTION t.login(uid uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
END $$;
CREATE OR REPLACE FUNCTION t.anon() RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claims', '{}', true);
  SET LOCAL ROLE anon;
END $$;
CREATE OR REPLACE FUNCTION t.root() RETURNS void LANGUAGE plpgsql AS $$
BEGIN RESET ROLE; PERFORM set_config('request.jwt.claims', '', true); END $$;

-- Runs sql and requires it to fail with a message/sqlstate containing `expected`.
CREATE OR REPLACE FUNCTION t.throws(sql text, expected text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE failed boolean := false; msg text;
BEGIN
  BEGIN
    EXECUTE sql;
  EXCEPTION WHEN OTHERS THEN
    failed := true; msg := SQLERRM || ' [' || SQLSTATE || ']';
  END;
  IF NOT failed THEN RAISE EXCEPTION 'EXPECTED FAILURE but succeeded: %', sql; END IF;
  IF position(expected in msg) = 0 THEN
    RAISE EXCEPTION 'wrong error for [%]: wanted "%" got "%"', sql, expected, msg;
  END IF;
END $$;
CREATE OR REPLACE FUNCTION t.eq(actual anyelement, expected anyelement, label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF actual IS DISTINCT FROM expected THEN RAISE EXCEPTION 'FAIL %: expected %, got %', label, expected, actual; END IF;
  RAISE NOTICE 'ok - %', label;
END $$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA t TO authenticated, anon;

BEGIN;

-- ---- fixtures (as table owner) ---------------------------------------------
INSERT INTO auth.users (id, email, raw_app_meta_data) VALUES
 ('00000000-0000-0000-0000-0000000000a1', 'admin@acme.test',   '{"tenant_slug":"acme","role":"admin"}'),
 ('00000000-0000-0000-0000-0000000000a2', 'user@acme.test',    '{"tenant_slug":"acme","role":"member"}'),
 ('00000000-0000-0000-0000-0000000000b1', 'admin@globex.test', '{"tenant_slug":"globex","role":"admin"}'),
 ('00000000-0000-0000-0000-0000000000b2', 'user@globex.test',  '{"tenant_slug":"globex","role":"member"}');

-- ---- 1. accounts are invite-only: no profile means no tenant means no access ------
-- (GoTrue writes app_metadata after the INSERT, so the trigger tolerates a missing slug.)
INSERT INTO auth.users (id, email) VALUES ('00000000-0000-0000-0000-0000000000c1', 'stranger@evil.example');
INSERT INTO auth.users (email, raw_user_meta_data)
  VALUES ('x@evil.example', '{"tenant_slug":"acme","role":"admin"}');   -- user_metadata is attacker-controlled
SELECT t.throws($$INSERT INTO auth.users (email, raw_app_meta_data)
                  VALUES ('y@evil.example', '{"tenant_slug":"nope"}')$$, 'UNKNOWN_TENANT');
SELECT t.throws($$INSERT INTO auth.users (email, raw_app_meta_data)
                  VALUES ('y@evil.example', '{"tenant_slug":"acme","role":"root"}')$$, 'INVALID_ROLE');
SELECT t.eq((SELECT count(*)::int FROM public.user_profiles), 4, 'strangers and forged user_metadata get no profile');
SELECT t.login('00000000-0000-0000-0000-0000000000c1');
SELECT t.eq((SELECT count(*)::int FROM public.notes), 0, 'profile-less user sees no notes');
SELECT t.eq((SELECT count(*)::int FROM public.tenants), 0, 'profile-less user sees no tenants');
SELECT t.throws($$INSERT INTO public.notes (title, content) VALUES ('x', 'y')$$, 'NO_TENANT');
SELECT t.root();

-- ---- 2. tenant isolation ----------------------------------------------------
SELECT t.login('00000000-0000-0000-0000-0000000000a2');       -- acme member
INSERT INTO public.notes (title, content) VALUES ('acme secret', 'x');
SELECT t.eq((SELECT count(*)::int FROM public.notes), 1, 'member sees own tenant note');
SELECT t.eq((SELECT count(*)::int FROM public.tenants), 1, 'member sees only own tenant row');
SELECT t.eq((SELECT count(*)::int FROM public.user_profiles), 2, 'member sees only own tenant profiles');
SELECT t.root();
SELECT t.login('00000000-0000-0000-0000-0000000000b2');       -- globex member
SELECT t.eq((SELECT count(*)::int FROM public.notes), 0, 'other tenant cannot read acme notes');
SELECT t.eq((SELECT count(*)::int FROM public.tenant_events), 0, 'no events leak');
SELECT t.root();

-- ---- 3. privilege escalation attempts --------------------------------------
SELECT t.login('00000000-0000-0000-0000-0000000000a2');
SELECT t.throws($$UPDATE public.user_profiles SET role = 'admin' WHERE id = auth.uid()$$, 'permission denied');
SELECT t.throws($$UPDATE public.user_profiles SET tenant_id = (SELECT id FROM public.tenants WHERE slug='globex') WHERE id = auth.uid()$$, 'permission denied');
SELECT t.throws($$UPDATE public.tenants SET subscription_plan = 'pro', note_limit = 999999$$, 'permission denied');
SELECT t.throws($$INSERT INTO public.user_profiles (id, tenant_id, email, role) VALUES (gen_random_uuid(), public.current_tenant_id(), 'a@b.c', 'admin')$$, 'permission denied');
SELECT t.throws($$DELETE FROM public.tenants$$, 'permission denied');
SELECT t.throws($$INSERT INTO public.tenant_events (tenant_id, event) VALUES (public.current_tenant_id(), 'forged')$$, 'permission denied');
SELECT t.throws($$UPDATE public.notes SET tenant_id = (SELECT id FROM public.tenants WHERE slug='globex')$$, 'permission denied');
SELECT t.throws($$UPDATE public.notes SET user_id = '00000000-0000-0000-0000-0000000000a1'$$, 'permission denied');
SELECT t.throws($$INSERT INTO public.notes (title, user_id) VALUES ('forged owner', '00000000-0000-0000-0000-0000000000a1')$$, 'permission denied');
SELECT t.throws($$INSERT INTO public.notes (title, tenant_id) VALUES ('forged tenant', (SELECT id FROM public.tenants WHERE slug='globex'))$$, 'permission denied');
SELECT t.throws($$SELECT public.reset_demo_data()$$, 'permission denied');
SELECT t.throws($$SELECT public.upgrade_tenant('acme')$$, 'FORBIDDEN_ADMIN_ONLY');
SELECT t.root();

-- ---- 4. anonymous access ----------------------------------------------------
SELECT t.anon();
SELECT t.throws($$SELECT * FROM public.notes$$, 'permission denied');
SELECT t.throws($$SELECT * FROM public.tenants$$, 'permission denied');
SELECT t.throws($$SELECT public.upgrade_tenant('acme')$$, 'permission denied');
SELECT t.throws($$SELECT public.current_tenant_id()$$, 'permission denied');
SELECT t.eq((SELECT public.ping() IS NOT NULL), true, 'anon can call ping()');
SELECT t.root();

-- ---- 5. note ownership rules ------------------------------------------------
SELECT t.login('00000000-0000-0000-0000-0000000000a1');       -- acme admin
INSERT INTO public.notes (title, content) VALUES ('admin note', 'y');
SELECT t.eq((SELECT user_id FROM public.notes WHERE title = 'admin note'), '00000000-0000-0000-0000-0000000000a1'::uuid, 'owner set from session');
SELECT t.eq((SELECT tenant_id FROM public.notes WHERE title = 'admin note'), (SELECT id FROM public.tenants WHERE slug='acme'), 'tenant set from session');
WITH u AS (UPDATE public.notes SET title = 'hijacked' WHERE title = 'acme secret' RETURNING 1)
  SELECT t.eq((SELECT count(*)::int FROM u), 0, 'admin cannot edit a member''s note');
SELECT t.root();
SELECT t.login('00000000-0000-0000-0000-0000000000a2');       -- acme member
WITH d AS (DELETE FROM public.notes WHERE title = 'admin note' RETURNING 1)
  SELECT t.eq((SELECT count(*)::int FROM d), 0, 'member cannot delete an admin''s note');
WITH u AS (UPDATE public.notes SET title = 'edited', content = 'z' WHERE title = 'acme secret' RETURNING 1)
  SELECT t.eq((SELECT count(*)::int FROM u), 1, 'member edits own note');
SELECT t.throws($$UPDATE public.notes SET updated_at = '2000-01-01'$$, 'permission denied');   -- timestamps are server-side
SELECT t.root();
SELECT t.login('00000000-0000-0000-0000-0000000000a1');
WITH d AS (DELETE FROM public.notes WHERE title = 'edited' RETURNING 1)
  SELECT t.eq((SELECT count(*)::int FROM d), 1, 'admin can moderate (delete) any tenant note');
SELECT t.root();

-- ---- 6. size constraints ----------------------------------------------------
SELECT t.login('00000000-0000-0000-0000-0000000000a2');
SELECT t.throws($$INSERT INTO public.notes (title) VALUES ('   ')$$, 'notes_title_length');
SELECT t.throws($$INSERT INTO public.notes (title, content) VALUES ('ok', repeat('x', 5001))$$, 'notes_content_length');
SELECT t.root();

-- ---- 7. free-plan limit, then upgrade --------------------------------------
-- acme currently holds 1 note (admin note). Fill to the limit of 3.
SELECT t.login('00000000-0000-0000-0000-0000000000a2');
INSERT INTO public.notes (title) VALUES ('n2'), ('n3');
SELECT t.throws($$INSERT INTO public.notes (title) VALUES ('n4')$$, 'NOTE_LIMIT_REACHED');
SELECT t.throws($$SELECT public.upgrade_tenant('acme')$$, 'FORBIDDEN_ADMIN_ONLY');
SELECT t.root();
SELECT t.login('00000000-0000-0000-0000-0000000000a1');
SELECT t.throws($$SELECT public.upgrade_tenant('globex')$$, 'FORBIDDEN_OTHER_TENANT');
SELECT t.eq((SELECT public.upgrade_tenant('acme') ->> 'subscription_plan'), 'pro', 'admin upgrades own tenant');
SELECT t.throws($$SELECT public.upgrade_tenant('acme')$$, 'ALREADY_PRO');
SELECT t.eq((SELECT count(*)::int FROM public.tenant_events WHERE event = 'upgraded_to_pro'), 1, 'upgrade is audited');
SELECT t.root();
SELECT t.login('00000000-0000-0000-0000-0000000000a2');
INSERT INTO public.notes (title) VALUES ('after upgrade');
SELECT t.eq((SELECT count(*)::int FROM public.notes), 4, 'limit lifted immediately after upgrade');
SELECT t.eq((SELECT count(*)::int FROM public.tenant_events), 0, 'members cannot read the audit trail');
SELECT t.root();
SELECT t.login('00000000-0000-0000-0000-0000000000b1');       -- globex stays free
SELECT t.eq((SELECT subscription_plan FROM public.tenants), 'free', 'other tenant plan untouched');
SELECT t.root();

-- ---- 8. write-rate guard and demo fair-use cap ------------------------------
SELECT t.login('00000000-0000-0000-0000-0000000000a2');
INSERT INTO public.notes (title) SELECT 'burst ' || g FROM generate_series(1, 15) g;     -- 4 + 15 = 19 recent
SELECT t.throws($$INSERT INTO public.notes (title) SELECT 'burst2 ' || g FROM generate_series(1, 5) g$$, 'RATE_LIMITED');
SELECT t.root();
-- fixture rows are back-dated so they do not count towards the one-minute write-rate guard
INSERT INTO public.notes (title, user_id, tenant_id, created_at)
  SELECT 'bulk ' || g, '00000000-0000-0000-0000-0000000000a1', (SELECT id FROM public.tenants WHERE slug='acme'),
         now() - interval '1 day'
  FROM generate_series(1, 81) g;                                                          -- 19 + 81 = 100 (demo cap)
SELECT t.login('00000000-0000-0000-0000-0000000000a2');
SELECT t.throws($$INSERT INTO public.notes (title) VALUES ('over cap')$$, 'TENANT_NOTE_CAP');
SELECT t.root();

-- ---- 9. immutability even for privileged writers ---------------------------
SELECT t.throws($$UPDATE public.tenants SET slug = 'renamed' WHERE slug = 'acme'$$, 'IMMUTABLE_COLUMN');
SELECT t.throws($$UPDATE public.notes SET tenant_id = (SELECT id FROM public.tenants WHERE slug='globex') WHERE title = 'bulk 1'$$, 'IMMUTABLE_COLUMN');

-- ---- 10. demo reset ---------------------------------------------------------
SET LOCAL ROLE service_role;
SELECT public.reset_demo_data();
RESET ROLE;
SELECT t.eq((SELECT count(*)::int FROM public.notes), 4, 'reset leaves two welcome notes per demo tenant');
SELECT t.eq((SELECT count(*)::int FROM public.tenants WHERE subscription_plan = 'free' AND note_limit = 3), 2, 'reset restores the Free plan');
SELECT t.eq((SELECT count(*)::int FROM public.tenant_events), 0, 'reset clears the audit trail');
SELECT t.eq((SELECT count(*)::int FROM public.notes n JOIN public.user_profiles p ON p.id = n.user_id WHERE p.role = 'admin'), 4, 'welcome notes belong to the tenant admin');

ROLLBACK;
\echo 'ALL SECURITY TESTS PASSED'
