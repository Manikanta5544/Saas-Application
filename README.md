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
- Users cannot change their role or tenant. Accounts are invite-only (created by an operator through `npm run seed:demo` or the Supabase dashboard).
- Not implemented: inviting users from the UI.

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

DB tests (need Postgres 16): load `supabase/tests/00_supabase_shim.sql`, the migrations, then `rls_test.sql`; `PGURL=... bash supabase/tests/concurrency.sh`.
CI runs all of it.

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) and [docs/SECURITY.md](docs/SECURITY.md).
