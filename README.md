# Multi-Tenant SaaS Notes

Tenant-isolated notes with roles and a Free/Pro plan, on React + Supabase (Postgres, Auth, RLS) + Vercel.
The database enforces every rule; the UI and the REST API are thin layers on top.

## Demo accounts

Each account has its own password, shown on its card on the login page (click a card to sign in). They are defined once in `src/lib/demo-accounts.json`, which the UI, the seed script and the smoke test all read.

| Email | Tenant | Role |
|---|---|---|
| admin@acme.test | Acme | admin |
| user@acme.test | Acme | member |
| admin@globex.test | Globex | admin |
| user@globex.test | Globex | member |

Demo tenants are reset daily (notes cleared, plan back to Free). Demo restrictions: no self sign-up, no profile or
tenant edits, 20 writes/minute per user, 100 notes per tenant even on Pro.

## Rules

- Free: 3 notes per tenant. Pro: no plan limit (demo tenants: fair-use cap of 100). Only an admin can upgrade, only their own tenant.
- Members edit and delete their own notes. Admins can additionally delete any note in their tenant.
- Anyone can sign up (email confirmation required). They join a workspace only through an invitation for their confirmed email, or start their own. Admins invite people, change roles and remove members (seat limits: Free 5, Pro 25; a workspace always keeps one admin).
- Notes can be shared with the workspace or kept private to the author. Deleting a note has a 6-second undo.
- Pro is set by the operator (`set_plan`); workspace admins can request it. Demo workspaces keep a one-click upgrade.
- Settings: export your data, sign out everywhere, delete your account.

## REST API (Vercel functions)

`GET /health`, `POST /auth/login`, `GET|POST /notes`, `GET|PUT|DELETE /notes/:id`, `POST /tenants/:slug/upgrade`
(also under `/api/...`). Send `Authorization: Bearer <access_token>`. The API forwards the caller's JWT to Supabase,
so row level security applies; no service-role key exists in the Vercel runtime.

## Develop

```bash
npm ci
cp .env.example .env     # fill in the Supabase URL and anon key
npm run dev
npm run lint && npm run typecheck && npm test && npm run build
```

DB tests (need Postgres 16): `PGURL=postgresql://user@host:port/db bash supabase/tests/run_all.sh` builds the schema from scratch and runs every SQL test.
Browser tests (mocked Supabase, no secrets): `npx playwright install chromium && npm run test:e2e`.
CI runs all of it, and repeats the SQL tests on a real local Supabase stack.

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md), [docs/SECURITY.md](docs/SECURITY.md) and [docs/OPERATIONS.md](docs/OPERATIONS.md).

## Production-readiness note

This repository is a production-shaped reference application, not a substitute for a production operating process or
SLA. Before accepting real customer data, complete and record the following:

- Review every item in the [security known limits](docs/SECURITY.md#known-limits-read-before-launching-to-real-customers),
  including MFA, payments, staging isolation, email delivery, and incident/error handling.
- Apply migrations before the application code that depends on them, run the SQL and browser suites, and verify the
  live deployment with the smoke test.
- Keep the service-role key out of browser and Vercel environments. Use least-privilege credentials for GitHub Actions,
  rotate exposed credentials, and store backup passphrases outside Git.
- Perform a backup restore drill, assign on-call and incident-response ownership, and configure external uptime and
  error alerting beyond the included free-tier health checks.
- Define and document data retention, deletion, support, billing, and incident communication policies before launch.
