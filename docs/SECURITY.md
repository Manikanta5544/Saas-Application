# Security design

- **Database enforces everything.** RLS on all tables; anon has no access; authenticated has column-level grants only
  (notes: insert/update `title`,`content`; no writes to profiles or tenants).
- **Server-controlled fields.** Triggers set `user_id`/`tenant_id` from the session and make ids, owner, tenant and timestamps immutable.
- **Plan limit is atomic.** The insert trigger locks the tenant row, so concurrent requests cannot exceed the Free limit (tested with parallel inserts).
- **Upgrade** is the `upgrade_tenant` RPC: admin of that tenant only, audited in `tenant_events`.
- **Invite-only accounts.** Sign-ups are disabled in the dashboard. As a second layer, a user without a profile has no tenant and therefore no access (tested). Profiles come from `app_metadata` or the operator-only seed script (service role); `user_metadata` is ignored.
- **No privileged key at runtime.** Vercel holds only the anon key. The service-role key is used by the seed script on a trusted machine or as a GitHub secret.
- **Demo limits:** rate guard, 100-note cap, daily reset, sign-up disabled.
- **HTTP hardening:** CSP, HSTS, nosniff, frame denial, `no-store` on the API, same-origin CORS unless `ALLOWED_ORIGINS` is set, generic 500s.

## Known limits
- Demo passwords are public; the daily reset restores data and passwords, but within a day a visitor can read other visitors' notes in the same demo tenant (by design for a demo).
- No email invites or password reset UI. No per-IP rate limiting beyond Supabase Auth's own.
- Pro is a flag, not real billing.
