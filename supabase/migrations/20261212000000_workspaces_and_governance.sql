-- =============================================================================
-- Workspaces, invitations, team governance, note visibility, account tools
--
-- Design rules (same as the hardening migration):
--   * The database decides. Clients only call these functions or read through RLS.
--   * No secret key at runtime. Invitations are rows, not emails sent by a server:
--     an invited person signs up (Supabase confirms their email), and the database
--     links them to the workspace ONLY IF their confirmed email matches an invitation.
--   * A signed-in user without a workspace can see nothing and can only call
--     accept_invitation() or create_workspace().
--   * Every privileged function is SECURITY DEFINER with an empty search_path and
--     every table reference is schema-qualified.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Schema
-- ---------------------------------------------------------------------------
ALTER TABLE public.notes
  ADD COLUMN IF NOT EXISTS visibility text NOT NULL DEFAULT 'workspace'
  CONSTRAINT notes_visibility_values CHECK (visibility IN ('workspace', 'private'));

ALTER TABLE public.tenant_events ADD COLUMN IF NOT EXISTS detail jsonb;

CREATE TABLE IF NOT EXISTS public.tenant_invites (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  email       text NOT NULL CONSTRAINT tenant_invites_email_format CHECK (email = lower(email) AND email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' AND char_length(email) <= 254),
  role        text NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member')),
  invited_by  uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL DEFAULT now() + interval '7 days',
  accepted_at timestamptz,
  revoked_at  timestamptz
);
ALTER TABLE public.tenant_invites ENABLE ROW LEVEL SECURITY;
-- One live invitation per person per workspace.
CREATE UNIQUE INDEX IF NOT EXISTS uq_tenant_invites_live
  ON public.tenant_invites (tenant_id, email) WHERE accepted_at IS NULL AND revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_tenant_invites_email ON public.tenant_invites (email) WHERE accepted_at IS NULL AND revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_notes_tenant_visibility ON public.notes (tenant_id, visibility, created_at DESC);

-- Seats per plan. Display and enforcement use the same function.
CREATE OR REPLACE FUNCTION public.plan_member_limit(p_plan text)
RETURNS integer LANGUAGE sql IMMUTABLE SET search_path = ''
AS $$ SELECT CASE p_plan WHEN 'pro' THEN 25 ELSE 5 END $$;
GRANT EXECUTE ON FUNCTION public.plan_member_limit(text) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Privileges and policies
-- ---------------------------------------------------------------------------
GRANT SELECT ON public.tenant_invites TO authenticated;
GRANT INSERT (title, content, visibility) ON public.notes TO authenticated;
GRANT UPDATE (title, content, visibility) ON public.notes TO authenticated;

CREATE POLICY tenant_invites_select_admin ON public.tenant_invites
  FOR SELECT TO authenticated
  USING (tenant_id = (SELECT public.current_tenant_id()) AND (SELECT public.current_user_role()) = 'admin');

-- Private notes are visible to their author only (admins included).
DROP POLICY IF EXISTS notes_select_same_tenant ON public.notes;
CREATE POLICY notes_select_same_tenant ON public.notes
  FOR SELECT TO authenticated
  USING (tenant_id = (SELECT public.current_tenant_id())
         AND (visibility = 'workspace' OR user_id = (SELECT auth.uid())));

DROP POLICY IF EXISTS notes_delete_own_or_admin ON public.notes;
CREATE POLICY notes_delete_own_or_admin ON public.notes
  FOR DELETE TO authenticated
  USING (
    tenant_id = (SELECT public.current_tenant_id())
    AND (user_id = (SELECT auth.uid())
         OR ((SELECT public.current_user_role()) = 'admin' AND visibility = 'workspace'))
  );

-- ---------------------------------------------------------------------------
-- 3. Internal helpers (not callable through the API)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._log_event(p_tenant uuid, p_actor uuid, p_event text, p_detail jsonb DEFAULT NULL)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$ INSERT INTO public.tenant_events (tenant_id, actor_id, event, detail) VALUES (p_tenant, p_actor, p_event, p_detail) $$;

-- The caller's email, only if Supabase has confirmed that they own the mailbox.
CREATE OR REPLACE FUNCTION public._confirmed_email()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$ SELECT lower(email) FROM auth.users WHERE id = auth.uid() AND email_confirmed_at IS NOT NULL $$;

-- Loads and checks the calling admin; returns their tenant row locked for update.
CREATE OR REPLACE FUNCTION public._admin_tenant_locked()
RETURNS public.tenants LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_uid    uuid := auth.uid();
  v_role   text;
  v_tid    uuid;
  v_tenant public.tenants;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED' USING ERRCODE = '28000'; END IF;
  SELECT p.role, p.tenant_id INTO v_role, v_tid FROM public.user_profiles p WHERE p.id = v_uid;
  IF v_role IS NULL THEN RAISE EXCEPTION 'PROFILE_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
  IF v_role <> 'admin' THEN
    RAISE EXCEPTION 'FORBIDDEN_ADMIN_ONLY: only an admin can do this' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_tenant FROM public.tenants WHERE id = v_tid FOR UPDATE;
  RETURN v_tenant;
END;
$$;
REVOKE ALL ON FUNCTION public._log_event(uuid, uuid, text, jsonb), public._confirmed_email(), public._admin_tenant_locked()
  FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Invitations
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.invite_member(p_email text, p_role text DEFAULT 'member')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_tenant public.tenants := public._admin_tenant_locked();
  v_email  text := lower(btrim(coalesce(p_email, '')));
  v_seats  integer;
  v_invite public.tenant_invites;
BEGIN
  IF v_tenant.is_demo THEN
    RAISE EXCEPTION 'INVITES_DISABLED_IN_DEMO: demo workspaces cannot invite people' USING ERRCODE = 'P0001';
  END IF;
  IF p_role NOT IN ('admin', 'member') THEN RAISE EXCEPTION 'INVALID_ROLE' USING ERRCODE = '22023'; END IF;
  IF v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' OR char_length(v_email) > 254 THEN
    RAISE EXCEPTION 'INVALID_EMAIL: enter a valid email address' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM public.user_profiles WHERE tenant_id = v_tenant.id AND lower(email) = v_email) THEN
    RAISE EXCEPTION 'ALREADY_MEMBER: that person is already in this workspace' USING ERRCODE = 'P0001';
  END IF;

  SELECT (SELECT count(*) FROM public.user_profiles WHERE tenant_id = v_tenant.id)
       + (SELECT count(*) FROM public.tenant_invites
           WHERE tenant_id = v_tenant.id AND accepted_at IS NULL AND revoked_at IS NULL
             AND expires_at > now() AND email <> v_email)
    INTO v_seats;
  IF v_seats >= public.plan_member_limit(v_tenant.subscription_plan) THEN
    RAISE EXCEPTION 'SEATS_FULL: this plan allows % people', public.plan_member_limit(v_tenant.subscription_plan)
      USING ERRCODE = 'P0001';
  END IF;

  -- Re-inviting refreshes the live invitation instead of stacking another.
  UPDATE public.tenant_invites
     SET role = p_role, expires_at = now() + interval '7 days', invited_by = auth.uid()
   WHERE tenant_id = v_tenant.id AND email = v_email AND accepted_at IS NULL AND revoked_at IS NULL
  RETURNING * INTO v_invite;
  IF NOT FOUND THEN
    INSERT INTO public.tenant_invites (tenant_id, email, role, invited_by)
    VALUES (v_tenant.id, v_email, p_role, auth.uid()) RETURNING * INTO v_invite;
  END IF;

  PERFORM public._log_event(v_tenant.id, auth.uid(), 'member_invited', jsonb_build_object('email', v_email, 'role', p_role));
  RETURN to_jsonb(v_invite);
END;
$$;

CREATE OR REPLACE FUNCTION public.revoke_invite(p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_tenant public.tenants := public._admin_tenant_locked();
  v_email  text;
BEGIN
  UPDATE public.tenant_invites SET revoked_at = now()
   WHERE id = p_id AND tenant_id = v_tenant.id AND accepted_at IS NULL AND revoked_at IS NULL
  RETURNING email INTO v_email;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: invitation not found' USING ERRCODE = 'P0002'; END IF;
  PERFORM public._log_event(v_tenant.id, auth.uid(), 'invite_revoked', jsonb_build_object('email', v_email));
END;
$$;

-- Joins the caller to the workspace that invited their CONFIRMED email.
CREATE OR REPLACE FUNCTION public.accept_invitation()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_uid    uuid := auth.uid();
  v_email  text;
  v_invite public.tenant_invites;
  v_tenant public.tenants;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED' USING ERRCODE = '28000'; END IF;
  IF EXISTS (SELECT 1 FROM public.user_profiles WHERE id = v_uid) THEN
    RAISE EXCEPTION 'ALREADY_IN_WORKSPACE: this account already belongs to a workspace' USING ERRCODE = 'P0001';
  END IF;
  v_email := public._confirmed_email();
  IF v_email IS NULL THEN
    RAISE EXCEPTION 'EMAIL_NOT_CONFIRMED: confirm your email address first' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_invite FROM public.tenant_invites
   WHERE email = v_email AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > now()
   ORDER BY created_at DESC LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NO_INVITATION: no open invitation for this email' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_tenant FROM public.tenants WHERE id = v_invite.tenant_id FOR UPDATE;
  IF (SELECT count(*) FROM public.user_profiles WHERE tenant_id = v_tenant.id)
       >= public.plan_member_limit(v_tenant.subscription_plan) THEN
    RAISE EXCEPTION 'SEATS_FULL: this workspace has no free seats' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.user_profiles (id, tenant_id, email, role) VALUES (v_uid, v_tenant.id, v_email, v_invite.role);
  UPDATE public.tenant_invites SET accepted_at = now() WHERE id = v_invite.id;
  PERFORM public._log_event(v_tenant.id, v_uid, 'member_joined', jsonb_build_object('email', v_email, 'role', v_invite.role));
  RETURN to_jsonb(v_tenant);
END;
$$;

-- ---------------------------------------------------------------------------
-- 5. Creating a workspace (self-serve sign-up)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_workspace(p_name text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_uid    uuid := auth.uid();
  v_email  text;
  v_name   text := btrim(coalesce(p_name, ''));
  v_base   text;
  v_tenant public.tenants;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED' USING ERRCODE = '28000'; END IF;
  IF EXISTS (SELECT 1 FROM public.user_profiles WHERE id = v_uid) THEN
    RAISE EXCEPTION 'ALREADY_IN_WORKSPACE: this account already belongs to a workspace' USING ERRCODE = 'P0001';
  END IF;
  v_email := public._confirmed_email();
  IF v_email IS NULL THEN
    RAISE EXCEPTION 'EMAIL_NOT_CONFIRMED: confirm your email address first' USING ERRCODE = '42501';
  END IF;
  IF char_length(v_name) NOT BETWEEN 2 AND 60 THEN
    RAISE EXCEPTION 'INVALID_NAME: workspace names need 2 to 60 characters' USING ERRCODE = '22023';
  END IF;

  v_base := left(trim(both '-' from regexp_replace(lower(v_name), '[^a-z0-9]+', '-', 'g')), 28);
  IF v_base = '' THEN v_base := 'workspace'; END IF;

  INSERT INTO public.tenants (name, slug, subscription_plan, note_limit, is_demo)
  VALUES (v_name, v_base || '-' || substr(md5(gen_random_uuid()::text), 1, 6), 'free', 3, false)
  RETURNING * INTO v_tenant;
  INSERT INTO public.user_profiles (id, tenant_id, email, role) VALUES (v_uid, v_tenant.id, v_email, 'admin');
  PERFORM public._log_event(v_tenant.id, v_uid, 'workspace_created', jsonb_build_object('name', v_name));
  RETURN to_jsonb(v_tenant);
END;
$$;

-- ---------------------------------------------------------------------------
-- 6. Team governance
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_member_role(p_user uuid, p_role text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_tenant public.tenants := public._admin_tenant_locked();
  v_target public.user_profiles;
BEGIN
  IF v_tenant.is_demo THEN RAISE EXCEPTION 'DEMO_LOCKED: demo accounts cannot be changed' USING ERRCODE = 'P0001'; END IF;
  IF p_role NOT IN ('admin', 'member') THEN RAISE EXCEPTION 'INVALID_ROLE' USING ERRCODE = '22023'; END IF;
  SELECT * INTO v_target FROM public.user_profiles WHERE id = p_user AND tenant_id = v_tenant.id;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: no such member' USING ERRCODE = 'P0002'; END IF;
  IF v_target.role = p_role THEN RETURN; END IF;
  IF v_target.role = 'admin' AND p_role = 'member'
     AND (SELECT count(*) FROM public.user_profiles WHERE tenant_id = v_tenant.id AND role = 'admin') <= 1 THEN
    RAISE EXCEPTION 'LAST_ADMIN: a workspace needs at least one admin' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.user_profiles SET role = p_role, updated_at = now() WHERE id = p_user;
  PERFORM public._log_event(v_tenant.id, auth.uid(), 'role_changed',
    jsonb_build_object('email', v_target.email, 'from', v_target.role, 'to', p_role));
END;
$$;

CREATE OR REPLACE FUNCTION public.remove_member(p_user uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_tenant public.tenants := public._admin_tenant_locked();
  v_target public.user_profiles;
BEGIN
  IF v_tenant.is_demo THEN RAISE EXCEPTION 'DEMO_LOCKED: demo accounts cannot be changed' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO v_target FROM public.user_profiles WHERE id = p_user AND tenant_id = v_tenant.id;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: no such member' USING ERRCODE = 'P0002'; END IF;
  IF v_target.role = 'admin'
     AND (SELECT count(*) FROM public.user_profiles WHERE tenant_id = v_tenant.id AND role = 'admin') <= 1 THEN
    RAISE EXCEPTION 'LAST_ADMIN: a workspace needs at least one admin' USING ERRCODE = 'P0001';
  END IF;
  -- Private notes leave with their author; shared notes stay with the workspace.
  DELETE FROM public.notes WHERE user_id = p_user AND tenant_id = v_tenant.id AND visibility = 'private';
  DELETE FROM public.user_profiles WHERE id = p_user;
  PERFORM public._log_event(v_tenant.id, auth.uid(), 'member_removed', jsonb_build_object('email', v_target.email));
END;
$$;

-- ---------------------------------------------------------------------------
-- 7. Billing gate
--    Real workspaces cannot grant themselves Pro. Only the service role (an
--    operator, or a payment webhook later) can change a plan via set_plan().
--    Demo workspaces keep the one-click upgrade so the product can be explored.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.upgrade_tenant(p_slug text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_tenant public.tenants := public._admin_tenant_locked();
BEGIN
  IF v_tenant.slug <> p_slug THEN
    RAISE EXCEPTION 'FORBIDDEN_OTHER_TENANT: cannot upgrade another tenant' USING ERRCODE = '42501';
  END IF;
  IF v_tenant.subscription_plan = 'pro' THEN
    RAISE EXCEPTION 'ALREADY_PRO: tenant is already on the Pro plan' USING ERRCODE = 'P0001';
  END IF;
  IF NOT v_tenant.is_demo THEN
    RAISE EXCEPTION 'BILLING_REQUIRED: Pro is not self-serve for this workspace, request it instead' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.tenants SET subscription_plan = 'pro', note_limit = 999999 WHERE id = v_tenant.id RETURNING * INTO v_tenant;
  PERFORM public._log_event(v_tenant.id, auth.uid(), 'upgraded_to_pro');
  RETURN to_jsonb(v_tenant);
END;
$$;

-- Records that an admin wants Pro (at most one request a day). The operator reads
-- these from tenant_events and applies set_plan().
CREATE OR REPLACE FUNCTION public.request_upgrade()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_tenant public.tenants := public._admin_tenant_locked();
BEGIN
  IF v_tenant.is_demo THEN RAISE EXCEPTION 'DEMO_LOCKED: use the upgrade button in the demo' USING ERRCODE = 'P0001'; END IF;
  IF v_tenant.subscription_plan = 'pro' THEN RAISE EXCEPTION 'ALREADY_PRO' USING ERRCODE = 'P0001'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.tenant_events
                  WHERE tenant_id = v_tenant.id AND event = 'upgrade_requested' AND created_at > now() - interval '1 day') THEN
    PERFORM public._log_event(v_tenant.id, auth.uid(), 'upgrade_requested');
  END IF;
  RETURN jsonb_build_object('requested', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.set_plan(p_tenant uuid, p_plan text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF p_plan NOT IN ('free', 'pro') THEN RAISE EXCEPTION 'INVALID_PLAN' USING ERRCODE = '22023'; END IF;
  UPDATE public.tenants
     SET subscription_plan = p_plan, note_limit = CASE p_plan WHEN 'pro' THEN 999999 ELSE 3 END
   WHERE id = p_tenant;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
  PERFORM public._log_event(p_tenant, NULL, 'plan_set', jsonb_build_object('plan', p_plan));
END;
$$;

-- ---------------------------------------------------------------------------
-- 8. Search, export, account deletion
-- ---------------------------------------------------------------------------
-- SECURITY INVOKER on purpose: row level security decides which notes can match.
CREATE OR REPLACE FUNCTION public.search_notes(p_query text DEFAULT '', p_limit integer DEFAULT 25, p_offset integer DEFAULT 0)
RETURNS TABLE (id uuid, title text, content text, user_id uuid, tenant_id uuid, visibility text,
               created_at timestamptz, updated_at timestamptz, total bigint)
LANGUAGE sql STABLE SET search_path = ''
AS $$
  SELECT n.id, n.title, n.content, n.user_id, n.tenant_id, n.visibility, n.created_at, n.updated_at,
         count(*) OVER () AS total
    FROM public.notes n
   WHERE btrim(coalesce(p_query, '')) = ''
      OR n.title ILIKE '%' || replace(replace(replace(btrim(p_query), '\', '\\'), '%', '\%'), '_', '\_') || '%'
      OR coalesce(n.content, '') ILIKE '%' || replace(replace(replace(btrim(p_query), '\', '\\'), '%', '\%'), '_', '\_') || '%'
   ORDER BY n.created_at DESC, n.id
   LIMIT least(greatest(coalesce(p_limit, 25), 1), 100)
  OFFSET greatest(coalesce(p_offset, 0), 0)
$$;

-- Everything the caller may see, as one JSON document (invoker rights + RLS).
CREATE OR REPLACE FUNCTION public.export_data()
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = ''
AS $$
DECLARE
  v_me public.user_profiles;
BEGIN
  SELECT * INTO v_me FROM public.user_profiles WHERE id = auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'PROFILE_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
  RETURN jsonb_build_object(
    'exported_at', now(),
    'user', jsonb_build_object('id', v_me.id, 'email', v_me.email, 'role', v_me.role),
    'workspace', (SELECT jsonb_build_object('name', t.name, 'slug', t.slug, 'plan', t.subscription_plan) FROM public.tenants t WHERE t.id = v_me.tenant_id),
    'notes', coalesce((SELECT jsonb_agg(jsonb_build_object('title', n.title, 'content', n.content, 'visibility', n.visibility,
                                                          'mine', n.user_id = v_me.id, 'created_at', n.created_at)
                                         ORDER BY n.created_at DESC) FROM public.notes n), '[]'::jsonb),
    'members', CASE WHEN v_me.role = 'admin' THEN coalesce((SELECT jsonb_agg(jsonb_build_object('email', p.email, 'role', p.role, 'joined', p.created_at)) FROM public.user_profiles p), '[]'::jsonb) END,
    'activity', CASE WHEN v_me.role = 'admin' THEN coalesce((SELECT jsonb_agg(jsonb_build_object('event', e.event, 'detail', e.detail, 'at', e.created_at) ORDER BY e.created_at DESC) FROM public.tenant_events e), '[]'::jsonb) END
  );
END;
$$;

-- Deletes the caller's account and everything they own. A workspace needs an admin,
-- so the last admin of a workspace that still has other people must hand over first.
CREATE OR REPLACE FUNCTION public.delete_my_account()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_uid    uuid := auth.uid();
  v_me     public.user_profiles;
  v_tenant public.tenants;
  v_people integer;
  v_admins integer;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED' USING ERRCODE = '28000'; END IF;
  SELECT * INTO v_me FROM public.user_profiles WHERE id = v_uid;
  IF FOUND THEN
    SELECT * INTO v_tenant FROM public.tenants WHERE id = v_me.tenant_id FOR UPDATE;
    IF v_tenant.is_demo THEN RAISE EXCEPTION 'DEMO_LOCKED: demo accounts cannot be deleted' USING ERRCODE = 'P0001'; END IF;
    SELECT count(*), count(*) FILTER (WHERE role = 'admin') INTO v_people, v_admins
      FROM public.user_profiles WHERE tenant_id = v_tenant.id;
    IF v_me.role = 'admin' AND v_admins <= 1 AND v_people > 1 THEN
      RAISE EXCEPTION 'LAST_ADMIN_HAS_MEMBERS: make someone else an admin first, or remove the other members' USING ERRCODE = 'P0001';
    END IF;
    IF v_people = 1 THEN
      DELETE FROM public.tenants WHERE id = v_tenant.id;           -- cascades notes, invites, events, profile
    ELSE
      DELETE FROM public.notes WHERE user_id = v_uid AND visibility = 'private';
      PERFORM public._log_event(v_tenant.id, v_uid, 'member_left', jsonb_build_object('email', v_me.email));
    END IF;
  END IF;
  DELETE FROM auth.users WHERE id = v_uid;                          -- cascades remaining profile and notes
END;
$$;

-- True usage for the plan meter and seat counts. Private notes of other people are not
-- visible to the caller but still count toward the limit, so this cannot be a plain SELECT.
CREATE OR REPLACE FUNCTION public.workspace_usage()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_tid  uuid := public.current_tenant_id();
  v_plan text;
BEGIN
  IF v_tid IS NULL THEN RAISE EXCEPTION 'PROFILE_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
  SELECT subscription_plan INTO v_plan FROM public.tenants WHERE id = v_tid;
  RETURN jsonb_build_object(
    'notes',          (SELECT count(*) FROM public.notes WHERE tenant_id = v_tid),
    'members',        (SELECT count(*) FROM public.user_profiles WHERE tenant_id = v_tid),
    'member_limit',   public.plan_member_limit(v_plan),
    'pending_invites',(SELECT count(*) FROM public.tenant_invites
                        WHERE tenant_id = v_tid AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > now()
                          AND public.current_user_role() = 'admin')
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- 9. Who may call what
-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION
  public.invite_member(text, text), public.revoke_invite(uuid), public.accept_invitation(),
  public.create_workspace(text), public.set_member_role(uuid, text), public.remove_member(uuid),
  public.upgrade_tenant(text), public.request_upgrade(), public.set_plan(uuid, text),
  public.search_notes(text, integer, integer), public.export_data(), public.delete_my_account(),
  public.workspace_usage()
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION
  public.invite_member(text, text), public.revoke_invite(uuid), public.accept_invitation(),
  public.create_workspace(text), public.set_member_role(uuid, text), public.remove_member(uuid),
  public.upgrade_tenant(text), public.request_upgrade(),
  public.search_notes(text, integer, integer), public.export_data(), public.delete_my_account(),
  public.workspace_usage()
  TO authenticated;
REVOKE EXECUTE ON FUNCTION public.set_plan(uuid, text) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.set_plan(uuid, text) TO service_role;

-- Demo reset also clears invitations.
CREATE OR REPLACE FUNCTION public.reset_demo_data()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  DELETE FROM public.notes          WHERE tenant_id IN (SELECT id FROM public.tenants WHERE is_demo);
  DELETE FROM public.tenant_events  WHERE tenant_id IN (SELECT id FROM public.tenants WHERE is_demo);
  DELETE FROM public.tenant_invites WHERE tenant_id IN (SELECT id FROM public.tenants WHERE is_demo);
  UPDATE public.tenants SET subscription_plan = 'free', note_limit = 3 WHERE is_demo;

  INSERT INTO public.notes (title, content, user_id, tenant_id)
  SELECT n.title, n.content, p.id, p.tenant_id
    FROM (SELECT DISTINCT ON (tenant_id) id, tenant_id
            FROM public.user_profiles
           WHERE role = 'admin' AND tenant_id IN (SELECT id FROM public.tenants WHERE is_demo)
           ORDER BY tenant_id, created_at) p
   CROSS JOIN (VALUES
      ('Welcome to your workspace', 'Notes are shared inside your workspace and invisible to every other workspace.'),
      ('Try the Free plan limit',   'Free plans hold 3 notes. An admin can upgrade to Pro from the dashboard.')
   ) AS n(title, content);
END;
$$;
REVOKE ALL ON FUNCTION public.reset_demo_data() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reset_demo_data() TO service_role;
