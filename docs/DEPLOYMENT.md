# Deployment (free tiers, always on)

## 1. Supabase
1. Create a project (note the URL, anon key, service-role key).
2. Apply migrations in order: `supabase link --project-ref <ref> && supabase db push`, or paste each file of `supabase/migrations/` into the SQL editor.
3. Authentication -> Providers -> Email: **disable "Allow new users to sign up"**, enable "Secure password change", minimum password length 8+.
4. Seed demo accounts from your machine (the service-role key stays local; the script also reads a local `.env`):
   `SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npm run seed:demo`
   Demo passwords come from `src/lib/demo-accounts.json` (one per account) and must satisfy your Auth password policy; change them there, then re-run the seed.

## 2. Vercel
Import the repo. Set for Production: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_DEMO_MODE=true`, optionally `ALLOWED_ORIGINS=https://<your-app>.vercel.app`. The API falls back to the `VITE_` URL and key, so `SUPABASE_URL` / `SUPABASE_ANON_KEY` are optional.
**Do not** add the service-role key. Redeploy after setting variables (Vite inlines `VITE_*` at build time).

## 3. GitHub secrets (Settings -> Secrets -> Actions)
`APP_URL` (keep-alive), `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (daily demo reset).
Scheduled workflows pause after 60 days without repo activity; re-enable or push a commit.

## 4. Verify
`SUPABASE_URL=... SUPABASE_ANON_KEY=... node scripts/smoke-live.mjs https://<your-app>.vercel.app`

## Free-tier budget
- Supabase pauses after 7 idle days: `keepalive.yml` pings `/api/health?deep=1` every 12 h (about 60 function calls/month).
- The browser talks to Supabase directly, so Vercel function usage stays near zero; the facade is for external clients.
- Demo reset runs once a day. Writes are capped (rate guard and note cap) so a scripted visitor cannot fill the 500 MB database.
- This project uses its own Supabase project, so it does not share limits with Ethara or TensorFlow (Supabase free allows 2 active projects; the third must be paused or on a paid plan).

## Updating
Apply patches with `git am *.patch`, push, and Vercel redeploys. Run any new migration before the deploy that needs it.

## Troubleshooting seeding

`Database error creating new user` means the on-signup trigger raised. Find the real reason in Supabase > Logs > Postgres Logs
(search `ERROR`), or run in the SQL editor:

```sql
select slug from public.tenants;                               -- expect acme, globex
select tgname, tgenabled from pg_trigger
 where tgrelid = 'auth.users'::regclass and not tgisinternal;  -- expect on_auth_user_created, 'O'
select has_function_privilege('supabase_auth_admin', 'public.handle_new_user()', 'execute');
```

- `UNKNOWN_TENANT`: the first migration did not run (no tenants).
- `SIGNUP_DISABLED` / `INVALID_ROLE`: the user was created without valid `app_metadata`.
- Password errors: edit the passwords in `src/lib/demo-accounts.json` so they meet your Auth policy.
- `Invalid email or password` on the login page: the seeded password differs from the one in the deployed build. Re-run `npm run seed:demo` from the same commit that is deployed.
