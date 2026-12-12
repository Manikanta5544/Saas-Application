# Deployment (free tiers, always on)

## 1. Supabase
1. Create a project (note the URL, anon key and the database password).
2. Apply migrations in order. Preferred: GitHub Actions -> **Apply migrations** (needs `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, `SUPABASE_PROJECT_REF`). Fallback: paste each file of `supabase/migrations/` into the SQL editor.
   If you already pasted earlier migrations by hand, tell the CLI they ran first: `supabase migration repair --status applied 20250913041057 20261210120000 20261211000000`, then push.
3. Authentication settings (dashboard). These are not in git, so re-check them after any project change:
   - Sign In / Providers -> Email: **Allow new users to sign up = ON**, **Confirm email = ON** (required: an invitation is matched to a *confirmed* address, and the smoke test fails if auto-confirm is on), password length 10+.
   - URL Configuration: Site URL = your Vercel URL; add it to Redirect URLs (confirmation and reset links return there).
   - Attack Protection: turn on CAPTCHA (Cloudflare Turnstile, free). Put the secret in Supabase, the site key in Vercel as `VITE_TURNSTILE_SITE_KEY`.
   - SMTP Settings: **set a custom SMTP provider**. Supabase's built-in sender allows only a few emails per hour and is meant for testing. Any free tier works (Resend, Brevo, Mailtrap). Until it is set, confirmation and reset emails will be throttled.
4. Seed demo accounts from your machine (the service-role/secret key stays local):
   `SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npm run seed:demo`
   Demo passwords come from `src/lib/demo-accounts.json`.
   Re-run the seed after applying a new migration that touches demo data.
5. Real plan changes (no payment provider): from your machine, with the secret key,
   `select public.set_plan('<tenant uuid>', 'pro');` in the SQL editor (it only runs as the service role). The workspace admin's "Request Pro" click shows up as `upgrade_requested` in the activity log.

## 2. Vercel
Import the repo. Production variables:
- `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (required)
- `VITE_DEMO_MODE=false` for a real launch; leave `true` only while the demo picker should be shown
- `VITE_TURNSTILE_SITE_KEY` (optional, with CAPTCHA enabled in Supabase), `VITE_CONTACT_EMAIL` (shown on the legal pages)
- `HEALTH_TOKEN` (optional): random string; the deep health check then requires the `x-health-token` header
- `ALLOWED_ORIGINS=https://<your-app>.vercel.app` (optional)
**Do not** add the service-role/secret key. Functions run in `bom1` (Mumbai); pick the Supabase region nearest to it when you create the project.

## 3. GitHub secrets (Settings -> Secrets -> Actions)
| Secret | Used by |
| --- | --- |
| `APP_URL`, `HEALTH_TOKEN` | keep-alive (same token as Vercel, if set) |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | daily demo reset |
| `SUPABASE_DB_URL` (session-pooler URI), `BACKUP_PASSPHRASE` | nightly backup |
| `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, `SUPABASE_PROJECT_REF` | apply migrations |
Scheduled workflows pause after 60 days without repo activity; re-enable or push a commit.

## 4. Verify
`SUPABASE_URL=... SUPABASE_ANON_KEY=... [HEALTH_TOKEN=...] node scripts/smoke-live.mjs https://<your-app>.vercel.app`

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
