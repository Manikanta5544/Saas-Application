-- =============================================================================
-- Security hardening
--
-- Fixes found in review of the first migration:
--   * any user could UPDATE their own profile -> self-promote to admin / change tenant
--   * notes UPDATE had no WITH CHECK -> a note could be moved into another tenant
--   * tenants UPDATE let an admin rewrite any column (slug, limits, plan)
--   * handle_new_user() put every stranger who signed up into the first tenant
--   * note limit was check-then-insert (race) and SECURITY DEFINER functions had a
--     mutable search_path
--   * no size limits, no write-rate guard, no audit trail, no demo-data reset
--
-- Model after this migration: users can only read their tenant and write note
-- title/content. Everything else (ownership, tenant, plan upgrades, limits) is
-- decided by the database, so every client (browser, REST API, scripts) is safe.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Schema additions and constraints
-- ---------------------------------------------------------------------------
ALTER TABLE public.tenants ADD COLUMN IF NOT EXISTS is_demo boolean NOT NULL DEFAULT false;
UPDATE public.tenants SET is_demo = true WHERE slug IN ('acme', 'globex');

ALTER TABLE public.tenants
  ADD CONSTRAINT tenants_slug_format CHECK (slug ~ '^[a-z0-9][a-z0-9-]{1,38}$'),
  ADD CONSTRAINT tenants_name_length CHECK (char_length(btrim(name)) BETWEEN 1 AND 100),
  ADD CONSTRAINT tenants_note_limit_positive CHECK (note_limit > 0);

ALTER TABLE public.notes
  ADD CONSTRAINT notes_title_length CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),
  ADD CONSTRAINT notes_content_length CHECK (char_length(coalesce(content, '')) <= 5000);

-- Audit trail for plan changes (read-only for admins of the tenant).
CREATE TABLE IF NOT EXISTS public.tenant_events (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id  uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  actor_id   uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  event      text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.tenant_events ENABLE ROW LEVEL SECURITY;

-- Indexes: the composite ones serve the list query and the write-rate guard.
DROP INDEX IF EXISTS public.idx_tenants_slug;      -- duplicate of the UNIQUE constraint
DROP INDEX IF EXISTS public.idx_notes_tenant_id;   -- covered by the composite below
DROP INDEX IF EXISTS public.idx_notes_user_id;     -- covered by the composite below
CREATE INDEX IF NOT EXISTS idx_notes_tenant_created ON public.notes (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notes_user_created   ON public.notes (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tenant_events_tenant ON public.tenant_events (tenant_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- 2. Helper functions (fixed search_path; fully qualified names)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.current_tenant_id()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$ SELECT tenant_id FROM public.user_profiles WHERE id = auth.uid() $$;

CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$ SELECT role FROM public.user_profiles WHERE id = auth.uid() $$;

REVOKE ALL ON FUNCTION public.current_tenant_id() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.current_user_role() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_tenant_id() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.current_user_role() TO authenticated, service_role;

-- Liveness probe that really touches the database (used by the keep-alive job).
CREATE OR REPLACE FUNCTION public.ping()
RETURNS timestamptz LANGUAGE sql STABLE SET search_path = ''
AS $$ SELECT now() $$;
GRANT EXECUTE ON FUNCTION public.ping() TO anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. Privileges: least privilege, column level for notes
-- ---------------------------------------------------------------------------
REVOKE ALL ON public.tenants, public.user_profiles, public.notes, public.tenant_events FROM anon, authenticated;

GRANT SELECT ON public.tenants, public.user_profiles, public.tenant_events TO authenticated;
GRANT SELECT, DELETE ON public.notes TO authenticated;
GRANT INSERT (title, content) ON public.notes TO authenticated;   -- owner and tenant are set by trigger
GRANT UPDATE (title, content) ON public.notes TO authenticated;

-- ---------------------------------------------------------------------------
-- 4. Row Level Security policies (rebuilt, with WITH CHECK)
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Users can view their own tenant"           ON public.tenants;
DROP POLICY IF EXISTS "Admins can update their tenant"            ON public.tenants;
DROP POLICY IF EXISTS "Users can view profiles in their tenant"   ON public.user_profiles;
DROP POLICY IF EXISTS "Users can view their own profile"          ON public.user_profiles;
DROP POLICY IF EXISTS "Users can update their own profile"        ON public.user_profiles;
DROP POLICY IF EXISTS "Users can view notes in their tenant"      ON public.notes;
DROP POLICY IF EXISTS "Users can create notes in their tenant"    ON public.notes;
DROP POLICY IF EXISTS "Users can update their own notes"          ON public.notes;
DROP POLICY IF EXISTS "Users can delete their own notes"          ON public.notes;

CREATE POLICY tenants_select_own ON public.tenants
  FOR SELECT TO authenticated
  USING (id = (SELECT public.current_tenant_id()));
-- No client UPDATE policy: plan changes go through upgrade_tenant().

CREATE POLICY profiles_select_same_tenant ON public.user_profiles
  FOR SELECT TO authenticated
  USING (tenant_id = (SELECT public.current_tenant_id()));
-- No client write policies: roles and tenants are assigned by an administrator.

CREATE POLICY notes_select_same_tenant ON public.notes
  FOR SELECT TO authenticated
  USING (tenant_id = (SELECT public.current_tenant_id()));

CREATE POLICY notes_insert_own ON public.notes
  FOR INSERT TO authenticated
  WITH CHECK (tenant_id = (SELECT public.current_tenant_id()) AND user_id = (SELECT auth.uid()));

CREATE POLICY notes_update_own ON public.notes
  FOR UPDATE TO authenticated
  USING      (user_id = (SELECT auth.uid()) AND tenant_id = (SELECT public.current_tenant_id()))
  WITH CHECK (user_id = (SELECT auth.uid()) AND tenant_id = (SELECT public.current_tenant_id()));

-- Members delete their own notes; admins can also moderate any note in their tenant.
CREATE POLICY notes_delete_own_or_admin ON public.notes
  FOR DELETE TO authenticated
  USING (
    tenant_id = (SELECT public.current_tenant_id())
    AND (user_id = (SELECT auth.uid()) OR (SELECT public.current_user_role()) = 'admin')
  );

CREATE POLICY tenant_events_select_admin ON public.tenant_events
  FOR SELECT TO authenticated
  USING (tenant_id = (SELECT public.current_tenant_id()) AND (SELECT public.current_user_role()) = 'admin');

-- ---------------------------------------------------------------------------
-- 5. Triggers
-- ---------------------------------------------------------------------------

-- 5a. Accounts are invite-only. Role and tenant come from app_metadata, which only
--     the service role can set. raw_user_meta_data is attacker-controlled and ignored.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_slug   text := NEW.raw_app_meta_data ->> 'tenant_slug';
  v_role   text := coalesce(NEW.raw_app_meta_data ->> 'role', 'member');
  v_tenant uuid;
BEGIN
  IF v_slug IS NULL THEN
    RAISE EXCEPTION 'SIGNUP_DISABLED: accounts are provisioned by an administrator';
  END IF;
  IF v_role NOT IN ('admin', 'member') THEN
    RAISE EXCEPTION 'INVALID_ROLE';
  END IF;
  SELECT id INTO v_tenant FROM public.tenants WHERE slug = v_slug;
  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'UNKNOWN_TENANT';
  END IF;
  INSERT INTO public.user_profiles (id, tenant_id, email, role)
  VALUES (NEW.id, v_tenant, NEW.email, v_role);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 5b. Notes: ownership comes from the session, limits are enforced atomically.
CREATE OR REPLACE FUNCTION public.notes_before_insert()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_plan    text;
  v_limit   integer;
  v_demo    boolean;
  v_count   integer;
  v_cap     integer;
  v_recent  integer;
BEGIN
  IF auth.uid() IS NOT NULL THEN
    NEW.user_id   := auth.uid();
    NEW.tenant_id := public.current_tenant_id();
  END IF;
  IF NEW.user_id IS NULL OR NEW.tenant_id IS NULL THEN
    RAISE EXCEPTION 'NO_TENANT: user has no tenant' USING ERRCODE = '42501';
  END IF;

  -- Serialise inserts per tenant so the count below cannot race.
  SELECT subscription_plan, note_limit, is_demo
    INTO v_plan, v_limit, v_demo
    FROM public.tenants WHERE id = NEW.tenant_id FOR UPDATE;

  SELECT count(*) INTO v_recent FROM public.notes
   WHERE user_id = NEW.user_id AND created_at > now() - interval '1 minute';
  IF v_recent >= 20 THEN
    RAISE EXCEPTION 'RATE_LIMITED: too many notes created, retry shortly' USING ERRCODE = 'P0001';
  END IF;

  SELECT count(*) INTO v_count FROM public.notes WHERE tenant_id = NEW.tenant_id;
  IF v_plan = 'free' AND v_count >= v_limit THEN
    RAISE EXCEPTION 'NOTE_LIMIT_REACHED: free plan allows % notes, upgrade to Pro', v_limit USING ERRCODE = 'P0001';
  END IF;

  -- "Unlimited" still has a fair-use ceiling so one tenant cannot exhaust a free database.
  v_cap := CASE WHEN v_demo THEN 100 ELSE 10000 END;
  IF v_count >= v_cap THEN
    RAISE EXCEPTION 'TENANT_NOTE_CAP: fair-use cap of % notes reached', v_cap USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.notes_before_update()
RETURNS trigger LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  IF NEW.id <> OLD.id OR NEW.user_id <> OLD.user_id OR NEW.tenant_id <> OLD.tenant_id
     OR NEW.created_at <> OLD.created_at THEN
    RAISE EXCEPTION 'IMMUTABLE_COLUMN: id, owner, tenant and created_at cannot change' USING ERRCODE = '42501';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS enforce_note_limit ON public.notes;
DROP FUNCTION IF EXISTS public.check_note_limit();
DROP TRIGGER IF EXISTS notes_before_insert ON public.notes;
CREATE TRIGGER notes_before_insert BEFORE INSERT ON public.notes
  FOR EACH ROW EXECUTE FUNCTION public.notes_before_insert();
DROP TRIGGER IF EXISTS notes_before_update ON public.notes;
CREATE TRIGGER notes_before_update BEFORE UPDATE ON public.notes
  FOR EACH ROW EXECUTE FUNCTION public.notes_before_update();

-- 5c. Tenants: slug and id are immutable, timestamps are server-side.
CREATE OR REPLACE FUNCTION public.tenants_before_update()
RETURNS trigger LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  IF NEW.id <> OLD.id OR NEW.slug <> OLD.slug THEN
    RAISE EXCEPTION 'IMMUTABLE_COLUMN: id and slug cannot change' USING ERRCODE = '42501';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS tenants_before_update ON public.tenants;
CREATE TRIGGER tenants_before_update BEFORE UPDATE ON public.tenants
  FOR EACH ROW EXECUTE FUNCTION public.tenants_before_update();

-- ---------------------------------------------------------------------------
-- 6. Upgrade to Pro: the only way a client can change a tenant
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.upgrade_tenant(p_slug text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_uid     uuid := auth.uid();
  v_role    text;
  v_tenant  public.tenants%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED' USING ERRCODE = '28000';
  END IF;

  SELECT role, tenant_id INTO v_role, v_tenant.id FROM public.user_profiles WHERE id = v_uid;
  IF v_role IS NULL THEN
    RAISE EXCEPTION 'PROFILE_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;
  IF v_role <> 'admin' THEN
    RAISE EXCEPTION 'FORBIDDEN_ADMIN_ONLY: only an admin can upgrade the plan' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_tenant FROM public.tenants WHERE id = v_tenant.id FOR UPDATE;
  IF v_tenant.slug <> p_slug THEN
    RAISE EXCEPTION 'FORBIDDEN_OTHER_TENANT: cannot upgrade another tenant' USING ERRCODE = '42501';
  END IF;
  IF v_tenant.subscription_plan = 'pro' THEN
    RAISE EXCEPTION 'ALREADY_PRO: tenant is already on the Pro plan' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.tenants
     SET subscription_plan = 'pro', note_limit = 999999
   WHERE id = v_tenant.id
  RETURNING * INTO v_tenant;

  INSERT INTO public.tenant_events (tenant_id, actor_id, event)
  VALUES (v_tenant.id, v_uid, 'upgraded_to_pro');

  RETURN to_jsonb(v_tenant);
END;
$$;
REVOKE ALL ON FUNCTION public.upgrade_tenant(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upgrade_tenant(text) TO authenticated;

-- ---------------------------------------------------------------------------
-- 7. Demo reset (service role only): wipes demo data, restores the Free plan,
--    leaves two welcome notes per demo tenant. Run on a schedule.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reset_demo_data()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  DELETE FROM public.notes         WHERE tenant_id IN (SELECT id FROM public.tenants WHERE is_demo);
  DELETE FROM public.tenant_events WHERE tenant_id IN (SELECT id FROM public.tenants WHERE is_demo);
  UPDATE public.tenants SET subscription_plan = 'free', note_limit = 3 WHERE is_demo;

  INSERT INTO public.notes (title, content, user_id, tenant_id)
  SELECT n.title, n.content, p.id, p.tenant_id
    FROM (SELECT DISTINCT ON (tenant_id) id, tenant_id
            FROM public.user_profiles
           WHERE role = 'admin' AND tenant_id IN (SELECT id FROM public.tenants WHERE is_demo)
           ORDER BY tenant_id, created_at) p
   CROSS JOIN (VALUES
      ('Welcome to your workspace', 'Notes are shared inside your tenant and invisible to every other tenant.'),
      ('Try the Free plan limit',   'Free plans hold 3 notes. An admin can upgrade to Pro from the dashboard.')
   ) AS n(title, content);
END;
$$;
REVOKE ALL ON FUNCTION public.reset_demo_data() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reset_demo_data() TO service_role;
