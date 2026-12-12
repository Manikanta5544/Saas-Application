-- Shared helpers for the SQL tests (login/anon/root, throws, eq).
\set ON_ERROR_STOP on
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
