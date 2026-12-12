# Operations

## Backups and restore
Supabase's Free plan has no managed backups and the project pauses after a week of inactivity (the keep-alive workflow prevents that).
`backup.yml` runs nightly: `pg_dump` of the `public` and `auth` schemas, gzip, AES-256 symmetric GPG with `BACKUP_PASSPHRASE`, uploaded as a workflow artifact kept 30 days. Download from Actions -> Database backup -> run.

Restore drill (do it once now, not during an incident):
1. `gpg --decrypt backup-YYYY-MM-DD.sql.gz.gpg | gunzip > restore.sql`
2. Create a scratch database (a local `supabase start` stack is ideal) and load: `psql "$SCRATCH_URL" -f restore.sql`
3. Run `select count(*) from public.notes;` and compare with production.
Store the passphrase in a password manager, not only in GitHub; without it the backups cannot be read.

## Environments
There is production plus local. A second hosted Supabase project is not possible on the free plan alongside your other active projects. Local: `supabase start` (Docker) then `supabase db reset`; plain Postgres: `PGURL=... bash supabase/tests/run_all.sh`.

## Monitoring
- Keep-alive runs every 12 h against `/api/health?deep=1`; a failing run emails you through GitHub.
- Browser crashes and API 500s appear in Vercel -> Logs (search `client_error` and `unhandled_error`, each with a request id).
- Add an uptime monitor (UptimeRobot free) on `/api/health` for outside-in alerts.

## Free-tier terms
Vercel Hobby: personal, non-commercial use only. Supabase Free: 500 MB database, 2 active projects, pauses after 7 idle days. GitHub Actions: schedules pause after 60 days of repository inactivity. Cloudflare Turnstile and most free SMTP tiers are fine for this volume. Moving to paid plans is a configuration change, not a rewrite.

## Dependency and Action updates
Dependabot opens weekly PRs for npm and GitHub Actions. Actions are referenced by version tag; pin them to commit SHAs (Dependabot keeps SHA pins current) once you can resolve them with `gh api repos/<owner>/<repo>/git/ref/tags/<tag>`.
