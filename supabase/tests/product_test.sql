-- Tests for workspaces, invitations, governance, visibility, billing gate and account tools.
-- Run after the shim, all migrations and rls_test.sql:
--   psql -v ON_ERROR_STOP=1 -f supabase/tests/product_test.sql
\set ON_ERROR_STOP on
\ir 01_helpers.sql

BEGIN;

-- ---- fixtures (as table owner) ---------------------------------------------
INSERT INTO auth.users (id, email, email_confirmed_at, raw_app_meta_data) VALUES
 ('00000000-0000-0000-0000-0000000000a1', 'admin@acme.test', now(), '{"tenant_slug":"acme","role":"admin"}'),
 ('00000000-0000-0000-0000-0000000000a2', 'user@acme.test',  now(), '{"tenant_slug":"acme","role":"member"}');
INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
 ('00000000-0000-0000-0000-000000000f01', 'founder@real.co',  now()),
 ('00000000-0000-0000-0000-000000000f02', 'Bob@Example.com',  now()),
 ('00000000-0000-0000-0000-000000000f03', 'stranger@evil.example', now()),
 ('00000000-0000-0000-0000-000000000f04', 'unconfirmed@example.com', NULL),
 ('00000000-0000-0000-0000-000000000f05', 'carol@example.com', now()),
 ('00000000-0000-0000-0000-000000000f06', 'dave@example.com',  now());

-- ---- 1. anonymous callers cannot reach any of the new functions -------------
SELECT t.anon();
SELECT t.throws($$SELECT public.create_workspace('x')$$, 'permission denied');
SELECT t.throws($$SELECT public.accept_invitation()$$, 'permission denied');
SELECT t.throws($$SELECT public.invite_member('a@b.co')$$, 'permission denied');
SELECT t.throws($$SELECT public.delete_my_account()$$, 'permission denied');
SELECT t.throws($$SELECT public.search_notes('')$$, 'permission denied');
SELECT t.root();

-- ---- 2. a signed-in stranger has no access, and no way in without an invitation
SELECT t.login('00000000-0000-0000-0000-000000000f03');
SELECT t.eq((SELECT count(*)::int FROM public.notes), 0, 'workspace-less user sees no notes');
SELECT t.eq((SELECT count(*)::int FROM public.tenants), 0, 'workspace-less user sees no tenants');
SELECT t.throws($$SELECT public.accept_invitation()$$, 'NO_INVITATION');
SELECT t.throws($$SELECT public.invite_member('x@y.co')$$, 'PROFILE_NOT_FOUND');
SELECT t.throws($$SELECT public.set_member_role('00000000-0000-0000-0000-0000000000a2', 'admin')$$, 'PROFILE_NOT_FOUND');
SELECT t.throws($$SELECT public.upgrade_tenant('acme')$$, 'PROFILE_NOT_FOUND');
SELECT t.root();

-- ---- 3. unconfirmed email cannot create a workspace -------------------------
SELECT t.login('00000000-0000-0000-0000-000000000f04');
SELECT t.throws($$SELECT public.create_workspace('Sneaky')$$, 'EMAIL_NOT_CONFIRMED');
SELECT t.root();

-- ---- 4. creating a workspace -------------------------------------------------
SELECT t.login('00000000-0000-0000-0000-000000000f01');
SELECT t.throws($$SELECT public.create_workspace('x')$$, 'INVALID_NAME');
SELECT t.eq((public.create_workspace('Real Co!')->>'name'), 'Real Co!', 'founder creates a workspace');
SELECT t.eq((SELECT role FROM public.user_profiles WHERE id = '00000000-0000-0000-0000-000000000f01'), 'admin', 'founder is admin');
SELECT t.eq((SELECT is_demo FROM public.tenants), false, 'new workspaces are not demo');
SELECT t.eq((SELECT subscription_plan FROM public.tenants), 'free', 'new workspaces start Free');
SELECT t.eq((SELECT slug ~ '^real-co-[0-9a-f]{6}$' FROM public.tenants), true, 'slug is derived and unique');
SELECT t.throws($$SELECT public.create_workspace('Again')$$, 'ALREADY_IN_WORKSPACE');
SELECT t.root();

-- ---- 5. billing gate ---------------------------------------------------------
SELECT t.login('00000000-0000-0000-0000-000000000f01');
SELECT t.throws($$SELECT public.upgrade_tenant((SELECT slug FROM public.tenants))$$, 'BILLING_REQUIRED');
SELECT t.eq((public.request_upgrade()->>'requested')::boolean, true, 'admin can request Pro');
SELECT public.request_upgrade();
SELECT t.eq((SELECT count(*)::int FROM public.tenant_events WHERE event = 'upgrade_requested'), 1, 'requests are limited to one a day');
SELECT t.throws($$SELECT public.set_plan((SELECT id FROM public.tenants), 'pro')$$, 'permission denied');
SELECT t.root();
SET LOCAL ROLE service_role;
SELECT public.set_plan((SELECT id FROM public.tenants WHERE NOT is_demo), 'pro');
RESET ROLE;
SELECT t.eq((SELECT subscription_plan FROM public.tenants WHERE NOT is_demo), 'pro', 'only the service role can set a plan');
SELECT t.eq((SELECT note_limit FROM public.tenants WHERE NOT is_demo), 999999, 'Pro lifts the note limit');
SELECT public.set_plan((SELECT id FROM public.tenants WHERE NOT is_demo), 'free');

-- ---- 6. invitations ----------------------------------------------------------
-- demo workspaces cannot invite
SELECT t.login('00000000-0000-0000-0000-0000000000a1');
SELECT t.throws($$SELECT public.invite_member('someone@example.com')$$, 'INVITES_DISABLED_IN_DEMO');
SELECT t.throws($$SELECT public.set_member_role('00000000-0000-0000-0000-0000000000a2', 'admin')$$, 'DEMO_LOCKED');
SELECT t.throws($$SELECT public.remove_member('00000000-0000-0000-0000-0000000000a2')$$, 'DEMO_LOCKED');
SELECT t.throws($$SELECT public.delete_my_account()$$, 'DEMO_LOCKED');
SELECT t.root();

SELECT t.login('00000000-0000-0000-0000-000000000f01');
SELECT t.throws($$SELECT public.invite_member('not-an-email')$$, 'INVALID_EMAIL');
SELECT t.throws($$SELECT public.invite_member('a@b.co', 'owner')$$, 'INVALID_ROLE');
SELECT t.throws($$SELECT public.invite_member('founder@real.co')$$, 'ALREADY_MEMBER');
SELECT t.eq((public.invite_member('  BOB@example.COM ')->>'email'), 'bob@example.com', 'emails are normalised');
SELECT public.invite_member('bob@example.com', 'member');
SELECT t.eq((SELECT count(*)::int FROM public.tenant_invites), 1, 're-inviting refreshes instead of stacking');
SELECT public.invite_member('unconfirmed@example.com');
SELECT t.root();

-- a member of another workspace cannot see or revoke these invitations
SELECT t.login('00000000-0000-0000-0000-0000000000a1');
SELECT t.eq((SELECT count(*)::int FROM public.tenant_invites), 0, 'other workspaces cannot read invitations');
SELECT t.throws($$SELECT public.revoke_invite((SELECT id FROM public.tenant_invites LIMIT 1))$$, 'NOT_FOUND');
SELECT t.root();

-- unconfirmed email cannot accept
SELECT t.login('00000000-0000-0000-0000-000000000f04');
SELECT t.throws($$SELECT public.accept_invitation()$$, 'EMAIL_NOT_CONFIRMED');
SELECT t.root();

-- a stranger with a different email still has no invitation
SELECT t.login('00000000-0000-0000-0000-000000000f03');
SELECT t.throws($$SELECT public.accept_invitation()$$, 'NO_INVITATION');
SELECT t.root();

-- expired and revoked invitations are dead
UPDATE public.tenant_invites SET expires_at = now() - interval '1 minute' WHERE email = 'unconfirmed@example.com';
UPDATE auth.users SET email_confirmed_at = now() WHERE email = 'unconfirmed@example.com';
SELECT t.login('00000000-0000-0000-0000-000000000f04');
SELECT t.throws($$SELECT public.accept_invitation()$$, 'NO_INVITATION');
SELECT t.root();

-- Bob accepts with a differently cased account email
SELECT t.login('00000000-0000-0000-0000-000000000f02');
SELECT t.eq((public.accept_invitation()->>'name'), 'Real Co!', 'invited person joins');
SELECT t.eq((SELECT role FROM public.user_profiles WHERE id = '00000000-0000-0000-0000-000000000f02'), 'member', 'with the invited role');
SELECT t.throws($$SELECT public.accept_invitation()$$, 'ALREADY_IN_WORKSPACE');
SELECT t.eq((SELECT count(*)::int FROM public.tenant_invites), 0, 'members cannot read invitations');
SELECT t.throws($$SELECT public.invite_member('x@y.co')$$, 'FORBIDDEN_ADMIN_ONLY');
SELECT t.throws($$SELECT public.set_member_role('00000000-0000-0000-0000-000000000f01', 'member')$$, 'FORBIDDEN_ADMIN_ONLY');
SELECT t.throws($$SELECT public.remove_member('00000000-0000-0000-0000-000000000f01')$$, 'FORBIDDEN_ADMIN_ONLY');
SELECT t.eq((SELECT count(*)::int FROM public.tenant_events), 0, 'members cannot read the activity log');
SELECT t.root();

-- revoked invitations
SELECT t.login('00000000-0000-0000-0000-000000000f01');
SELECT public.invite_member('carol@example.com');
SELECT public.revoke_invite((SELECT id FROM public.tenant_invites WHERE email = 'carol@example.com' AND revoked_at IS NULL));
SELECT t.root();
SELECT t.login('00000000-0000-0000-0000-000000000f05');
SELECT t.throws($$SELECT public.accept_invitation()$$, 'NO_INVITATION');
SELECT t.root();

-- seats: Free allows 5 people (2 members now)
SELECT t.login('00000000-0000-0000-0000-000000000f01');
SELECT public.invite_member('s1@example.com');
SELECT public.invite_member('s2@example.com');
SELECT public.invite_member('s3@example.com');
SELECT t.throws($$SELECT public.invite_member('s4@example.com')$$, 'SEATS_FULL');
SELECT t.root();
UPDATE public.tenant_invites SET revoked_at = now() WHERE email LIKE 's_@example.com';

-- ---- 7. roles ----------------------------------------------------------------
SELECT t.login('00000000-0000-0000-0000-000000000f01');
SELECT t.throws($$SELECT public.set_member_role('00000000-0000-0000-0000-000000000f01', 'member')$$, 'LAST_ADMIN');
SELECT t.throws($$SELECT public.remove_member('00000000-0000-0000-0000-000000000f01')$$, 'LAST_ADMIN');
SELECT t.throws($$SELECT public.set_member_role('00000000-0000-0000-0000-0000000000a2', 'admin')$$, 'NOT_FOUND');
SELECT public.set_member_role('00000000-0000-0000-0000-000000000f02', 'admin');
SELECT t.eq((SELECT role FROM public.user_profiles WHERE id = '00000000-0000-0000-0000-000000000f02'), 'admin', 'admin promotes a member');
SELECT public.set_member_role('00000000-0000-0000-0000-000000000f01', 'member');
SELECT t.eq((SELECT role FROM public.user_profiles WHERE id = '00000000-0000-0000-0000-000000000f01'), 'member', 'an admin can step down when another admin exists');
SELECT t.root();
SELECT t.login('00000000-0000-0000-0000-000000000f02');
SELECT public.set_member_role('00000000-0000-0000-0000-000000000f01', 'admin');
SELECT t.eq((SELECT count(*)::int FROM public.tenant_events WHERE event = 'role_changed'), 3, 'role changes are audited');
SELECT t.root();

-- ---- 8. note visibility ------------------------------------------------------
SELECT t.login('00000000-0000-0000-0000-000000000f02');
INSERT INTO public.notes (title, content, visibility) VALUES ('Bob private', 'for me', 'private');
INSERT INTO public.notes (title, content) VALUES ('100% shared', 'team note');
SELECT t.throws($$INSERT INTO public.notes (title, visibility) VALUES ('x', 'public')$$, 'notes_visibility_values');
SELECT t.root();

SELECT t.login('00000000-0000-0000-0000-000000000f01');
SELECT t.eq((SELECT count(*)::int FROM public.notes WHERE title = 'Bob private'), 0, 'private notes are hidden from admins');
SELECT t.eq((SELECT count(*)::int FROM public.notes WHERE title = '100% shared'), 1, 'workspace notes are visible');
SELECT t.eq((SELECT count(*)::int FROM public.search_notes('private')), 0, 'search never returns private notes of others');
SELECT t.eq((SELECT title FROM public.search_notes('%')), '100% shared', 'search escapes wildcard characters');
SELECT t.eq((SELECT count(*)::int FROM public.search_notes('NOTE')), 1, 'search is case-insensitive');
SELECT t.eq((SELECT total FROM public.search_notes('')), 1::bigint, 'search reports the total');
DELETE FROM public.notes WHERE title = 'Bob private';
SELECT t.root();
SELECT t.eq((SELECT count(*)::int FROM public.notes WHERE title = 'Bob private'), 1, 'admins cannot delete private notes');
SELECT t.login('00000000-0000-0000-0000-000000000f01');
SELECT t.eq((SELECT count(*)::int FROM public.notes WHERE title = '100% shared'), 1, 'still there');
DELETE FROM public.notes WHERE title = '100% shared';
SELECT t.root();
SELECT t.eq((SELECT count(*)::int FROM public.notes WHERE title = '100% shared'), 0, 'admins can delete workspace notes');

-- only the author can change visibility
INSERT INTO public.notes (title, user_id, tenant_id, visibility)
SELECT 'Bob again', '00000000-0000-0000-0000-000000000f02', tenant_id, 'workspace' FROM public.user_profiles WHERE id = '00000000-0000-0000-0000-000000000f02';
SELECT t.login('00000000-0000-0000-0000-000000000f01');
UPDATE public.notes SET visibility = 'private' WHERE title = 'Bob again';
SELECT t.root();
SELECT t.eq((SELECT visibility FROM public.notes WHERE title = 'Bob again'), 'workspace', 'a teammate cannot change a note''s visibility');

-- usage counts private notes of other people too (they count toward the limit)
SELECT t.login('00000000-0000-0000-0000-000000000f01');
SELECT t.eq((public.workspace_usage()->>'notes')::int, 2, 'usage counts notes the caller cannot see');
SELECT t.eq((SELECT count(*)::int FROM public.notes), 1, 'while the caller can see only one of them');
SELECT t.eq((public.workspace_usage()->>'member_limit')::int, 5, 'usage reports the seat limit');
SELECT t.root();
SELECT t.login('00000000-0000-0000-0000-000000000f03');
SELECT t.throws($$SELECT public.workspace_usage()$$, 'PROFILE_NOT_FOUND');
SELECT t.root();

-- ---- 9. export ---------------------------------------------------------------
SELECT t.login('00000000-0000-0000-0000-000000000f02');
SELECT t.eq((public.export_data()->'notes') @> '[{"title":"Bob private"}]'::jsonb, true, 'export includes the caller''s private notes');
SELECT t.eq(public.export_data()->'members' IS NULL OR public.export_data()->'members' = 'null'::jsonb, false, 'admins get members in the export');
SELECT t.eq((SELECT count(*)::int FROM jsonb_array_elements(public.export_data()->'notes')), 2, 'export covers only this workspace');
SELECT t.root();

-- ---- 10. removing a member ---------------------------------------------------
SELECT t.login('00000000-0000-0000-0000-000000000f01');
SELECT public.remove_member('00000000-0000-0000-0000-000000000f02');
SELECT t.root();
SELECT t.eq((SELECT count(*)::int FROM public.user_profiles WHERE id = '00000000-0000-0000-0000-000000000f02'), 0, 'removed member loses the profile');
SELECT t.eq((SELECT count(*)::int FROM public.notes WHERE title = 'Bob private'), 0, 'private notes leave with them');
SELECT t.eq((SELECT count(*)::int FROM public.notes WHERE title = 'Bob again'), 1, 'shared notes stay');
SELECT t.login('00000000-0000-0000-0000-000000000f02');
SELECT t.eq((SELECT count(*)::int FROM public.notes), 0, 'removed member sees nothing');
SELECT t.eq((SELECT count(*)::int FROM public.tenants), 0, 'removed member sees no workspace');
SELECT t.root();

-- ---- 11. deleting an account -------------------------------------------------
-- last admin with other people must hand over first
SELECT public.invite_member('x@example.com') WHERE false;   -- (no-op, keeps psql happy)
INSERT INTO public.user_profiles (id, tenant_id, email, role)
SELECT '00000000-0000-0000-0000-000000000f06', tenant_id, 'dave@example.com', 'member'
  FROM public.user_profiles WHERE id = '00000000-0000-0000-0000-000000000f01';
SELECT t.login('00000000-0000-0000-0000-000000000f01');
SELECT t.throws($$SELECT public.delete_my_account()$$, 'LAST_ADMIN_HAS_MEMBERS');
SELECT t.root();
SELECT t.login('00000000-0000-0000-0000-000000000f06');
SELECT public.delete_my_account();
SELECT t.root();
SELECT t.eq((SELECT count(*)::int FROM auth.users WHERE id = '00000000-0000-0000-0000-000000000f06'), 0, 'member deletes their account');
SELECT t.login('00000000-0000-0000-0000-000000000f01');
SELECT public.delete_my_account();
SELECT t.root();
SELECT t.eq((SELECT count(*)::int FROM public.tenants WHERE NOT is_demo), 0, 'the last person leaving deletes the workspace');
SELECT t.eq((SELECT count(*)::int FROM public.notes WHERE title = 'Bob again'), 0, 'and its notes');

ROLLBACK;
\echo 'ALL PRODUCT TESTS PASSED'
