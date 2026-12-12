import { describe, expect, it } from 'vitest';
import { mapDbError } from '../api/_lib/errors.js';

describe('mapDbError', () => {
  it.each([
    ['NOTE_LIMIT_REACHED: free plan allows 3 notes', 403, 'NOTE_LIMIT_REACHED'],
    ['FORBIDDEN_ADMIN_ONLY: only an admin can upgrade the plan', 403, 'FORBIDDEN_ADMIN_ONLY'],
    ['FORBIDDEN_OTHER_TENANT: cannot upgrade another tenant', 403, 'FORBIDDEN_OTHER_TENANT'],
    ['ALREADY_PRO: tenant is already on the Pro plan', 409, 'ALREADY_PRO'],
    ['RATE_LIMITED: too many notes created', 429, 'RATE_LIMITED'],
  ])('maps %s', (message, status, code) => {
    const f = mapDbError({ message });
    expect(f.status).toBe(status);
    expect(f.code).toBe(code);
  });

  it('sets Retry-After for rate limits', () => {
    expect(mapDbError({ message: 'RATE_LIMITED: x' }).retryAfter).toBeGreaterThan(0);
  });

  it('maps auth, validation and permission errors', () => {
    expect(mapDbError({ message: 'JWT expired', code: 'PGRST301' }).status).toBe(401);
    expect(mapDbError({ message: 'x', status: 401 }).status).toBe(401);
    expect(mapDbError({ message: 'x', code: '23514' }).status).toBe(400);
    expect(mapDbError({ message: 'x', code: '42501' }).status).toBe(403);
    expect(mapDbError({ message: 'x', code: 'PGRST116' }).status).toBe(404);
  });

  it('never leaks unknown error text', () => {
    const f = mapDbError({ message: 'relation "secret_table" does not exist at host 10.0.0.5', code: '42P01' });
    expect(f.status).toBe(500);
    expect(JSON.stringify(f)).not.toContain('secret_table');
  });
});

describe('new governance codes', () => {
  it('maps billing to 402 and conflicts to 409', () => {
    expect(mapDbError({ message: 'BILLING_REQUIRED: x' }).status).toBe(402);
    expect(mapDbError({ message: 'LAST_ADMIN: x' }).status).toBe(409);
    expect(mapDbError({ message: 'SEATS_FULL: x' }).status).toBe(409);
  });
});
