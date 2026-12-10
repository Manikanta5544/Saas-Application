import { describe, expect, it } from 'vitest';
import { toUserMessage } from '../src/lib/errors.js';

describe('toUserMessage', () => {
  it('turns database codes into friendly text', () => {
    expect(toUserMessage({ message: 'NOTE_LIMIT_REACHED: free plan allows 3 notes' })).toMatch(/3 notes/);
    expect(toUserMessage({ message: 'FORBIDDEN_ADMIN_ONLY: x' })).toMatch(/admin/i);
    expect(toUserMessage({ message: 'RATE_LIMITED: x' })).toMatch(/too quickly/);
  });
  it('handles session expiry and falls back without leaking internals', () => {
    expect(toUserMessage({ code: 'PGRST301', message: 'JWT expired' })).toMatch(/session expired/);
    const msg = toUserMessage({ message: 'relation "x" does not exist', code: '42P01' });
    expect(msg).not.toContain('relation');
  });
});
