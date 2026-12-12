#!/usr/bin/env node
/**
 * Black-box checks against a deployed instance, using only the public REST API and the
 * public anon key (everything a stranger has). Exits 1 on any failure.
 *
 *   node scripts/smoke-live.mjs https://your-app.vercel.app
 *   SUPABASE_URL=... SUPABASE_ANON_KEY=... node scripts/smoke-live.mjs <app-url>   # adds direct-attack checks
 *
 * It writes only to the demo tenants (notes it creates are removed again) and leaves
 * the plan as it found it.
 */
const base = (process.argv[2] ?? process.env.APP_URL ?? '').replace(/\/$/, '');
if (!base) { console.error('usage: smoke-live.mjs <app-url>'); process.exit(2); }
const SB = (process.env.SUPABASE_URL ?? '').replace(/\/$/, '');
const KEY = process.env.SUPABASE_ANON_KEY ?? '';
import { readFileSync } from 'node:fs';
const ACCOUNTS = JSON.parse(readFileSync(new URL('../src/lib/demo-accounts.json', import.meta.url), 'utf8'));
const passwordOf = (email) => ACCOUNTS.find((a) => a.email === email)?.password;

let failed = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? '[PASS]' : '[FAIL]'} ${name}${!ok && detail ? '  - ' + detail : ''}`);
  if (!ok) failed++;
};
const api = async (path, { method = 'GET', token, body, headers = {} } = {}) => {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let json = null;
  try { json = await res.json(); } catch { /* empty body */ }
  return { status: res.status, json, headers: res.headers };
};
const login = async (email) => {
  const r = await api('/api/auth/login', { method: 'POST', body: { email, password: passwordOf(email) } });
  return r.status === 200 ? r.json : null;
};

// --- availability ----------------------------------------------------------
const t0 = Date.now();
const health = await api('/health');
check('GET /health', health.status === 200 && health.json?.status === 'ok', JSON.stringify(health.json));
check(`first response in ${Date.now() - t0} ms`, Date.now() - t0 < 8000);
const deep = await api('/api/health?deep=1', { headers: process.env.HEALTH_TOKEN ? { 'x-health-token': process.env.HEALTH_TOKEN } : {} });
check('deep health reaches the database', deep.status === 200 && deep.json?.db === 'ok', String(deep.status));
check('API responses are not cacheable', health.headers.get('cache-control') === 'no-store');
check('nosniff header', health.headers.get('x-content-type-options') === 'nosniff');

// --- authentication --------------------------------------------------------
const admin = await login('admin@acme.test');
const member = await login('user@acme.test');
const gAdmin = await login('admin@globex.test');
check('demo logins work', !!(admin && member && gAdmin));
if (!admin || !member || !gAdmin) { console.log('\ncannot continue without demo logins'); process.exit(1); }
check('login reports role and tenant', admin.user.role === 'admin' && admin.user.tenant?.slug === 'acme');
const bad = await api('/api/auth/login', { method: 'POST', body: { email: 'admin@acme.test', password: 'wrong-password' } });
const ghost = await api('/api/auth/login', { method: 'POST', body: { email: 'nobody@acme.test', password: 'wrong-password' } });
check('unknown user and wrong password look identical', bad.status === 401 && ghost.status === 401 && JSON.stringify(bad.json) === JSON.stringify(ghost.json));
check('no token -> 401', (await api('/api/notes')).status === 401);
check('garbage token -> 401', (await api('/api/notes', { token: 'x'.repeat(60) })).status === 401);

// --- tenant isolation ------------------------------------------------------
// A Free workspace holds 3 notes and the seed leaves 2, so this section creates exactly one.
const acmeSeed = await api('/api/notes', { token: member.access_token });
const adminNote = acmeSeed.json?.find?.((n) => n.user_id === admin.user.id); // seeded, owned by the admin
check('member sees the admin\'s seeded note', !!adminNote);

const forged = await api('/api/notes', { method: 'POST', token: member.access_token, body: { title: 'smoke note', content: 'x', tenant_id: gAdmin.user.tenant.id, user_id: admin.user.id } });
check('forged tenant/owner in body is ignored', forged.status === 201 && forged.json?.tenant_id === member.user.tenant.id && forged.json?.user_id === member.user.id, `${forged.status} ${JSON.stringify(forged.json)}`);
const noteId = forged.json?.id;
const globexList = await api('/api/notes', { token: gAdmin.access_token });
check('other tenant does not see it', globexList.status === 200 && !globexList.json.some((n) => n.id === noteId));
check('other tenant cannot read it by id (404)', (await api(`/api/notes/${noteId}`, { token: gAdmin.access_token })).status === 404);
check('other tenant cannot edit it (404)', (await api(`/api/notes/${noteId}`, { method: 'PUT', token: gAdmin.access_token, body: { title: 'pwn' } })).status === 404);
check('other tenant cannot delete it (404)', (await api(`/api/notes/${noteId}`, { method: 'DELETE', token: gAdmin.access_token })).status === 404);
check('member cannot edit an admin note (404)', (await api(`/api/notes/${adminNote?.id}`, { method: 'PUT', token: member.access_token, body: { title: 'pwn' } })).status === 404);
check('member cannot delete an admin note (404)', (await api(`/api/notes/${adminNote?.id}`, { method: 'DELETE', token: member.access_token })).status === 404);
check('invalid input -> 400', (await api('/api/notes', { method: 'POST', token: admin.access_token, body: { title: '' } })).status === 400);
check('oversized content -> 400', (await api('/api/notes', { method: 'POST', token: admin.access_token, body: { title: 't', content: 'x'.repeat(6000) } })).status === 400);

// --- plan and roles --------------------------------------------------------
if (acmeSeed.json?.length === 2) {
  const over = await api('/api/notes', { method: 'POST', token: admin.access_token, body: { title: 'one too many', content: 'x' } });
  check('Free plan limit is enforced (403)', over.status === 403 && over.json?.code === 'NOTE_LIMIT_REACHED', `${over.status} ${JSON.stringify(over.json)}`);
} else {
  console.log('[SKIP] plan limit check (Acme was not in its freshly seeded state: run npm run seed:demo)');
}
const memberUpgrade = await api('/api/tenants/acme/upgrade', { method: 'POST', token: member.access_token });
check('member cannot upgrade (403)', memberUpgrade.status === 403, JSON.stringify(memberUpgrade.json));
const crossUpgrade = await api('/api/tenants/globex/upgrade', { method: 'POST', token: admin.access_token });
check('admin cannot upgrade another tenant (403)', crossUpgrade.status === 403, JSON.stringify(crossUpgrade.json));
check('owner deletes own note', (await api(`/api/notes/${noteId}`, { method: 'DELETE', token: member.access_token })).status === 200);

// --- attacks a stranger can attempt directly against Supabase -------------
if (SB && KEY) {
  const sb = (path, { method = 'GET', token, body, headers = {} } = {}) =>
    fetch(SB + path, { method, headers: { apikey: KEY, 'Content-Type': 'application/json', Authorization: `Bearer ${token ?? KEY}`, ...headers }, body: body && JSON.stringify(body) });
  // Sign-ups are open by design (invite-gated). The one dangerous setting is auto-confirm:
  // with it on, anyone could claim an invited address without owning the inbox.
  const settings = await (await sb('/auth/v1/settings')).json();
  check('email confirmation is required (mailer_autoconfirm is off)', settings.mailer_autoconfirm === false, String(settings.mailer_autoconfirm));
  const setPlan = await sb('/rest/v1/rpc/set_plan', { method: 'POST', token: admin.access_token, body: { p_tenant: admin.user.tenant.id, p_plan: 'pro' } });
  check('set_plan is not callable by users', setPlan.status >= 400, String(setPlan.status));
  const invite = await sb('/rest/v1/rpc/invite_member', { method: 'POST', token: member.access_token, body: { p_email: 'x@example.com', p_role: 'admin' } });
  check('a member cannot invite anyone', invite.status >= 400, String(invite.status));
  const events = await sb('/rest/v1/tenant_events?select=id', { token: member.access_token });
  check('a member cannot read the activity log', events.status >= 400 || (await events.json()).length === 0, String(events.status));
  const anonRead = await sb('/rest/v1/notes?select=id');
  check('anonymous cannot read notes', anonRead.status === 401 || anonRead.status === 403 || (await anonRead.json()).length === 0, String(anonRead.status));
  const promote = await sb(`/rest/v1/user_profiles?id=eq.${member.user.id}`, { method: 'PATCH', token: member.access_token, body: { role: 'admin' }, headers: { Prefer: 'return=representation' } });
  check('member cannot promote themselves', promote.status >= 400, String(promote.status));
  const plan = await sb('/rest/v1/tenants?slug=eq.acme', { method: 'PATCH', token: admin.access_token, body: { subscription_plan: 'pro', note_limit: 999999 }, headers: { Prefer: 'return=representation' } });
  check('admin cannot edit the tenant row directly', plan.status >= 400, String(plan.status));
  const reset = await sb('/rest/v1/rpc/reset_demo_data', { method: 'POST', token: admin.access_token, body: {} });
  check('reset_demo_data is not callable by users', reset.status >= 400, String(reset.status));
} else {
  console.log('[SKIP] direct Supabase attack checks (set SUPABASE_URL and SUPABASE_ANON_KEY)');
}

console.log(failed ? `\n${failed} check(s) FAILED` : '\nall checks passed');
process.exit(failed ? 1 : 0);
