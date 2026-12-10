-- Fix: provisioning through the Supabase admin API failed with
-- "Database error creating new user" (trigger raised SIGNUP_DISABLED).
--
-- GoTrue's admin createUser inserts the auth.users row first and writes app_metadata in a
-- later UPDATE, so an AFTER INSERT trigger can never see tenant_slug. A user without a
-- profile has no tenant and therefore no access to anything (every policy and the notes
-- trigger key off the profile), so the trigger no longer rejects them. Profiles are created by
-- the operator-only seed script (service role), or here when app_metadata is present at insert.
-- Dashboard setting "Allow new users to sign up" stays OFF as the first line of defence.

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_slug   text := NEW.raw_app_meta_data ->> 'tenant_slug';
  v_role   text := coalesce(NEW.raw_app_meta_data ->> 'role', 'member');
  v_tenant uuid;
BEGIN
  IF v_slug IS NULL THEN
    RETURN NEW;                    -- no profile => no tenant => no access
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

-- Trigger functions must not be callable through the REST API (Security Advisor).
REVOKE EXECUTE ON FUNCTION public.handle_new_user()     FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.notes_before_insert() FROM PUBLIC, anon, authenticated;
DO $$
BEGIN
  IF to_regprocedure('public.rls_auto_enable()') IS NOT NULL THEN
    EXECUTE 'REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated';
  END IF;
END $$;
