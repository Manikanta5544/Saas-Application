import { describe, expect, it } from 'vitest';
import { isSlug, isUuid, parseCredentials, parseNoteInput, parsePaging, ValidationError, CONTENT_MAX, TITLE_MAX } from '../api/_lib/validation.js';

describe('parseNoteInput', () => {
  it('trims the title and defaults content to empty', () => {
    expect(parseNoteInput({ title: '  hello ' })).toEqual({ title: 'hello', content: '' });
  });
  it.each([null, [], 'x', 5, {}, { title: '   ' }, { title: 5 }, { title: 'a', content: 5 }])('rejects %j', (body) => {
    expect(() => parseNoteInput(body)).toThrow(ValidationError);
  });
  it('enforces size limits', () => {
    expect(() => parseNoteInput({ title: 'x'.repeat(TITLE_MAX + 1) })).toThrow(ValidationError);
    expect(() => parseNoteInput({ title: 'ok', content: 'x'.repeat(CONTENT_MAX + 1) })).toThrow(ValidationError);
    expect(parseNoteInput({ title: 'x'.repeat(TITLE_MAX), content: 'x'.repeat(CONTENT_MAX) }).title).toHaveLength(TITLE_MAX);
  });
  it('ignores attempts to set ownership fields', () => {
    const out = parseNoteInput({ title: 't', tenant_id: 'evil', user_id: 'evil', id: 'evil' });
    expect(Object.keys(out)).toEqual(['title', 'content']);
  });
});

describe('identifiers', () => {
  it('validates uuids and slugs', () => {
    expect(isUuid('3f2a9c1e-5b7d-4e8a-9c21-7d4e5f6a8b90')).toBe(true);
    expect(isUuid("1' OR '1'='1")).toBe(false);
    expect(isSlug('acme')).toBe(true);
    expect(isSlug('Acme')).toBe(false);
    expect(isSlug('a; drop table')).toBe(false);
  });
});

describe('parseCredentials', () => {
  it('normalises email', () => {
    expect(parseCredentials({ email: ' Admin@Acme.Test ', password: 'password' }).email).toBe('admin@acme.test');
  });
  it('rejects malformed input', () => {
    expect(() => parseCredentials({ email: 'nope', password: 'x' })).toThrow(ValidationError);
    expect(() => parseCredentials({ email: 'a@b.c', password: '' })).toThrow(ValidationError);
    expect(() => parseCredentials(null)).toThrow(ValidationError);
  });
});

describe('parsePaging', () => {
  it('clamps and defaults', () => {
    expect(parsePaging({})).toEqual({ limit: 50, offset: 0 });
    expect(parsePaging({ limit: '1000', offset: '-5' })).toEqual({ limit: 100, offset: 0 });
    expect(parsePaging({ limit: '0', offset: '20' })).toEqual({ limit: 1, offset: 20 });
    expect(parsePaging({ limit: 'abc' })).toEqual({ limit: 50, offset: 0 });
  });
});

describe('note visibility', () => {
  it('accepts workspace and private, rejects anything else', () => {
    expect(parseNoteInput({ title: 't', visibility: 'private' })).toEqual({ title: 't', content: '', visibility: 'private' });
    expect(() => parseNoteInput({ title: 't', visibility: 'public' })).toThrow(ValidationError);
  });
});
