import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeReq, makeRes, queryResult } from './helpers.js';

const client = { from: vi.fn(), rpc: vi.fn(), auth: { getUser: vi.fn(), signInWithPassword: vi.fn() } };
vi.mock('../api/_lib/supabase.js', () => ({ userClient: () => client, anonClient: () => client }));

process.env.SUPABASE_URL = 'https://example.supabase.co';
process.env.SUPABASE_ANON_KEY = 'anon-key-for-tests';
process.env.ALLOWED_ORIGINS = 'https://app.example.com';

const TOKEN = 'Bearer ' + 'a'.repeat(40);
const ID = '3f2a9c1e-5b7d-4e8a-9c21-7d4e5f6a8b90';

const call = async (mod: string, req = {}) => {
  const handler = (await import(mod)).default;
  const { res, out } = makeRes();
  await handler(makeReq(req), res);
  return out;
};

beforeEach(() => { vi.clearAllMocks(); });

describe('authentication', () => {
  it.each([
    ['../api/notes/index.ts'], ['../api/notes/[id].ts'], ['../api/tenants/[slug]/upgrade.ts'], ['../api/me.ts'],
  ])('%s rejects a missing token without touching the database', async (mod) => {
    const out = await call(mod, { method: mod.includes('upgrade') ? 'POST' : 'GET', query: { id: ID, slug: 'acme' } });
    expect(out.status).toBe(401);
    expect(client.from).not.toHaveBeenCalled();
    expect(client.rpc).not.toHaveBeenCalled();
  });

  it('rejects malformed bearer values', async () => {
    for (const bad of ['Bearer', 'Bearer short', 'Basic ' + 'a'.repeat(40), 'Bearer ' + 'a b'.repeat(20)]) {
      const out = await call('../api/notes/index.ts', { headers: { authorization: bad } });
      expect(out.status).toBe(401);
    }
  });
});

describe('http plumbing', () => {
  it('returns 405 with Allow for unsupported methods', async () => {
    const out = await call('../api/notes/index.ts', { method: 'PATCH', headers: { authorization: TOKEN } });
    expect(out.status).toBe(405);
    expect(out.headers.allow).toBe('GET, POST');
  });
  it('sets security headers and never caches', async () => {
    const out = await call('../api/health.ts');
    expect(out.status).toBe(200);
    expect(out.headers['cache-control']).toBe('no-store');
    expect(out.headers['x-content-type-options']).toBe('nosniff');
  });
  it('only reflects allow-listed origins', async () => {
    const ok = await call('../api/health.ts', { headers: { origin: 'https://app.example.com' } });
    expect(ok.headers['access-control-allow-origin']).toBe('https://app.example.com');
    const evil = await call('../api/health.ts', { headers: { origin: 'https://evil.example' } });
    expect(evil.headers['access-control-allow-origin']).toBeUndefined();
    const preflight = await call('../api/notes/index.ts', { method: 'OPTIONS', headers: { origin: 'https://app.example.com' } });
    expect(preflight.status).toBe(204);
  });
  it('deep health reports database failure as 503', async () => {
    client.rpc.mockResolvedValue({ error: { code: 'XX000' } });
    const out = await call('../api/health.ts', { query: { deep: '1' } });
    expect(out.status).toBe(503);
  });
});

describe('notes', () => {
  it('creates a note and ignores ownership fields in the body', async () => {
    const insert = vi.fn().mockReturnValue(queryResult({ data: { id: ID, title: 't' }, error: null }));
    client.from.mockReturnValue({ insert });
    const out = await call('../api/notes/index.ts', {
      method: 'POST', headers: { authorization: TOKEN },
      body: { title: 't', content: 'c', tenant_id: 'evil', user_id: 'evil' },
    });
    expect(out.status).toBe(201);
    expect(insert).toHaveBeenCalledWith({ title: 't', content: 'c' });
  });
  it('rejects invalid bodies with 400', async () => {
    const out = await call('../api/notes/index.ts', { method: 'POST', headers: { authorization: TOKEN }, body: { title: '' } });
    expect(out.status).toBe(400);
  });
  it('rejects unparseable JSON with 400', async () => {
    const out = await call('../api/notes/index.ts', { method: 'POST', headers: { authorization: TOKEN }, body: '{oops' });
    expect(out.status).toBe(400);
  });
  it('maps the free-plan limit to 403 NOTE_LIMIT_REACHED', async () => {
    client.from.mockReturnValue({ insert: () => queryResult({ data: null, error: { message: 'NOTE_LIMIT_REACHED: free plan allows 3 notes', code: 'P0001' } }) });
    const out = await call('../api/notes/index.ts', { method: 'POST', headers: { authorization: TOKEN }, body: { title: 't' } });
    expect(out.status).toBe(403);
    expect(out.body).toMatchObject({ code: 'NOTE_LIMIT_REACHED' });
  });
  it('returns 404 for a note row security hides', async () => {
    client.from.mockReturnValue({ select: () => queryResult({ data: null, error: null }) });
    const out = await call('../api/notes/[id].ts', { headers: { authorization: TOKEN }, query: { id: ID } });
    expect(out.status).toBe(404);
  });
  it('returns 404 for a malformed id without querying', async () => {
    const out = await call('../api/notes/[id].ts', { headers: { authorization: TOKEN }, query: { id: "1' OR 1=1" } });
    expect(out.status).toBe(404);
    expect(client.from).not.toHaveBeenCalled();
  });
  it('update of a note that is not yours is a 404', async () => {
    client.from.mockReturnValue({ update: () => queryResult({ data: null, error: null }) });
    const out = await call('../api/notes/[id].ts', { method: 'PUT', headers: { authorization: TOKEN }, query: { id: ID }, body: { title: 'x' } });
    expect(out.status).toBe(404);
  });
  it('delete with no matching row is a 404, with a row is 200', async () => {
    client.from.mockReturnValue({ delete: () => queryResult({ data: [], error: null }) });
    expect((await call('../api/notes/[id].ts', { method: 'DELETE', headers: { authorization: TOKEN }, query: { id: ID } })).status).toBe(404);
    client.from.mockReturnValue({ delete: () => queryResult({ data: [{ id: ID }], error: null }) });
    expect((await call('../api/notes/[id].ts', { method: 'DELETE', headers: { authorization: TOKEN }, query: { id: ID } })).status).toBe(200);
  });
});

describe('upgrade', () => {
  const upgrade = (slug: string) => call('../api/tenants/[slug]/upgrade.ts', { method: 'POST', headers: { authorization: TOKEN }, query: { slug } });
  it('rejects a bad slug before calling the database', async () => {
    expect((await upgrade('Bad Slug!')).status).toBe(400);
    expect(client.rpc).not.toHaveBeenCalled();
  });
  it('maps admin-only and other-tenant failures to 403', async () => {
    client.rpc.mockResolvedValue({ data: null, error: { message: 'FORBIDDEN_ADMIN_ONLY: only an admin can upgrade the plan' } });
    expect((await upgrade('acme')).status).toBe(403);
    client.rpc.mockResolvedValue({ data: null, error: { message: 'FORBIDDEN_OTHER_TENANT: cannot upgrade another tenant' } });
    expect((await upgrade('globex')).status).toBe(403);
  });
  it('returns the upgraded tenant', async () => {
    client.rpc.mockResolvedValue({ data: { slug: 'acme', subscription_plan: 'pro' }, error: null });
    const out = await upgrade('acme');
    expect(out.status).toBe(200);
    expect(client.rpc).toHaveBeenCalledWith('upgrade_tenant', { p_slug: 'acme' });
  });
});

describe('login', () => {
  const login = (body: unknown) => call('../api/auth/login.ts', { method: 'POST', body });
  it('gives one generic answer for any credential failure', async () => {
    client.auth.signInWithPassword.mockResolvedValue({ data: {}, error: { status: 400, message: 'Invalid login credentials' } });
    const out = await login({ email: 'ghost@acme.test', password: 'whatever' });
    expect(out.status).toBe(401);
    expect(out.body).toEqual({ error: 'Invalid email or password', code: 'INVALID_CREDENTIALS' });
  });
  it('passes provider throttling through as 429', async () => {
    client.auth.signInWithPassword.mockResolvedValue({ data: {}, error: { status: 429, message: 'rate limit' } });
    expect((await login({ email: 'a@acme.test', password: 'x' })).status).toBe(429);
  });
  it('validates input before calling the provider', async () => {
    expect((await login({ email: 'not-an-email', password: 'x' })).status).toBe(400);
    expect(client.auth.signInWithPassword).not.toHaveBeenCalled();
  });
});
