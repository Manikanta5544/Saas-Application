# Security design

- **Database enforces everything.** RLS on all tables; anon has no access; authenticated has column-level grants only
  (notes: insert/update `title`,`content`; no writes to profiles or tenants).
- **Server-controlled fields.** Triggers set `user_id`/`tenant_id` from the session and make ids, owner, tenant and timestamps immutable.
- **Plan limit is atomic.** The insert trigger locks the tenant row, so concurrent requests cannot exceed the Free limit (tested with parallel inserts).
- **Upgrade** is the `upgrade_tenant` RPC: admin of that tenant only, audited in `tenant_events`.
- **Invitation-gated accounts, no runtime secret.** Anyone can create an account, but an account without a workspace sees nothing (tested). It gets a workspace only by (a) `accept_invitation()`, which requires an invitation for the caller's *confirmed* email, or (b) `create_workspace()`, which makes a new, separate workspace. Both refuse unconfirmed emails, so Supabase's "Confirm email" setting is a hard requirement (the smoke test checks it). `user_metadata` is ignored.
- **Billing gate.** Non-demo workspaces cannot self-upgrade: `upgrade_tenant` returns `BILLING_REQUIRED`; only the service role can call `set_plan`.
- **Team governance.** Invite, role change and removal are admin-only RPCs with seat limits and a last-admin guard; every change is written to the activity log.
- **Private notes.** `visibility = 'private'` hides a note from everyone but its author (admins included) via RLS; admins cannot delete it either.
- **Account tools.** `export_data()` and `delete_my_account()` act on the caller only.
- **No privileged key at runtime.** Vercel holds only the anon key. The service-role key is used by the seed script on a trusted machine or as a GitHub secret.
- **Demo limits:** rate guard, 100-note cap, daily reset, demo workspaces cannot invite or be edited.
- **HTTP hardening:** CSP, HSTS, nosniff, frame denial, `no-store` on the API, same-origin CORS unless `ALLOWED_ORIGINS` is set, generic 500s, `X-Request-Id` on every API response and in error logs. The CSP has no `unsafe-inline` for scripts or style elements (`style-src-attr` allows only inline style attributes). Deep health can require `HEALTH_TOKEN`.

## Known limits (read before launching to real customers)
- **No MFA.** Supabase supports TOTP; the UI does not use it yet.
- **No payments.** Pro is switched by the operator (`set_plan`). Integrating Stripe needs a server secret and a webhook, which this design deliberately avoids on the free tier.
- **No staging project.** The free plan allows two active projects. Test migrations on a local stack (`supabase start`, or `supabase/tests/run_all.sh` on plain Postgres) before applying them to production.
- **Invitation emails are manual.** The admin copies a link or opens a prefilled email. Automatic invitation mail would need a server-side secret.
- **Deleted notes are gone** after a 6-second undo window; there is no trash or restore.
- **Error tracking is minimal.** Browser errors are logged to Vercel logs through `/api/report`; there is no alerting service.
- **Demo passwords are public.** Within a day a visitor can read other visitors' notes in the same demo workspace (by design); the nightly reset restores the data.
- **Per-IP rate limiting** is Supabase Auth's own plus CAPTCHA; there is no custom limiter.
- **Free-tier terms.** Vercel Hobby is for non-commercial use. Charging customers or running a business on it requires the Pro plan.
- The new RPCs and the email flows were verified against Postgres 16 with a compatibility shim and a mocked browser, not against a live Supabase project; the `db-supabase` CI job and `smoke-live.mjs` close that gap.
