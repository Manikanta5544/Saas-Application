# Deployment (free tiers, always on)

## 1. Supabase
1. Create a project (note the URL, anon key, service-role key).
2. Apply migrations in order: `supabase link --project-ref <ref> && supabase db push`, or paste each file of `supabase/migrations/` into the SQL editor.
3. Authentication -> Providers -> Email: **disable "Allow new users to sign up"**, enable "Secure password change", minimum password length 8+.
4. Seed demo accounts from your machine (the service-role key stays local):
   `SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npm run seed:demo`

## 2. Vercel
Import the repo. Set for Production: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_DEMO_MODE=true`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `ALLOWED_ORIGINS=https://<your-app>.vercel.app`.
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
