/**
 * Provisions the four demo accounts and resets demo data.
 *
 * Accounts are invite-only: they are created here with the service role, which is the
 * only place role and tenant can be assigned (app_metadata). Safe to run repeatedly;
 * it also restores the password, so a demo user who changed it cannot lock others out.
 *
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npm run seed:demo
 *
 * The service-role key bypasses row level security. Keep it out of Vercel and out of the
 * browser: it belongs only in this script's environment (local shell or GitHub Actions secret).
 */
import { createClient } from '@supabase/supabase-js';

// Convenience: read ./.env when present. Variables already set in the shell win.
try {
  process.loadEnvFile('.env');
} catch {
  /* no .env file: rely on the real environment */
}

const url = process.env.SUPABASE_URL?.trim();
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
const password = process.env.DEMO_PASSWORD ?? 'Demo-Notes-2026!';

if (!url || !serviceKey) {
  console.error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required');
  process.exit(1);
}

const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

const DEMO_USERS = [
  { email: 'admin@acme.test', tenant: 'acme', role: 'admin' },
  { email: 'user@acme.test', tenant: 'acme', role: 'member' },
  { email: 'admin@globex.test', tenant: 'globex', role: 'admin' },
  { email: 'user@globex.test', tenant: 'globex', role: 'member' },
] as const;

async function findUserId(email: string): Promise<string | undefined> {
  for (let page = 1; page <= 10; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const hit = data.users.find((u) => u.email?.toLowerCase() === email);
    if (hit) return hit.id;
    if (data.users.length < 200) return undefined;
  }
  return undefined;
}

async function main() {
  // Preflight: fail early and clearly if the migrations were not applied.
  const { data: tenants, error: tenantError } = await admin.from('tenants').select('id, slug');
  if (tenantError) {
    throw new Error(
      `Cannot read public.tenants (${describe(tenantError)}). Check SUPABASE_URL and that SUPABASE_SERVICE_ROLE_KEY is the real service_role / secret key, and that both migrations were run.`,
    );
  }
  const tenantId = new Map(tenants.map((t) => [t.slug, t.id as string]));
  for (const slug of new Set(DEMO_USERS.map((u) => u.tenant))) {
    if (!tenantId.has(slug)) throw new Error(`Tenant "${slug}" is missing: run the migrations in supabase/migrations first.`);
  }

  for (const u of DEMO_USERS) {
    const app_metadata = { tenant_slug: u.tenant, role: u.role };
    let id = await findUserId(u.email);
    if (id) {
      const { error } = await admin.auth.admin.updateUserById(id, { password, app_metadata, email_confirm: true });
      if (error) throw error;
    } else {
      const { data, error } = await admin.auth.admin.createUser({ email: u.email, password, app_metadata, email_confirm: true });
      if (error || !data.user) throw error ?? new Error('createUser returned no user');
      id = data.user.id;
    }
    const tid = tenantId.get(u.tenant);
    if (!tid) throw new Error(`Tenant ${u.tenant} is missing: run the migrations first`);
    const { error } = await admin
      .from('user_profiles')
      .upsert({ id, tenant_id: tid, email: u.email, role: u.role }, { onConflict: 'id' });
    if (error) throw error;
    console.log(`ok  ${u.email} -> ${u.tenant}/${u.role}`);
  }

  const { error } = await admin.rpc('reset_demo_data');
  if (error) throw error;
  console.log('ok  demo data reset (notes cleared, plans back to Free, welcome notes added)');
}

function describe(err: unknown): string {
  const e = err as { name?: string; status?: number; code?: string; message?: string };
  return [e.name, e.status, e.code, e.message].filter(Boolean).join(' | ') || String(err);
}

function hint(message: string): string {
  if (/password/i.test(message)) {
    return 'The password is rejected by your Auth password policy. Set DEMO_PASSWORD to one that meets it (letters, digits and symbols).';
  }
  if (/Database error (creating|saving) new user/i.test(message)) {
    return 'The database refused the new user (the on-signup trigger raised). Open Supabase > Logs > Postgres Logs and look for the ERROR line, or run the queries in docs/DEPLOYMENT.md > Troubleshooting.';
  }
  if (/invalid api key|jwt/i.test(message)) {
    return 'SUPABASE_SERVICE_ROLE_KEY is not the real service_role / secret key for this project.';
  }
  return '';
}

main().catch((err) => {
  const message = describe(err);
  console.error('seed failed:', message);
  const h = hint(message);
  if (h) console.error('hint:', h);
  process.exit(1);
});
