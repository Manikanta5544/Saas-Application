export const TITLE_MAX = 200;
export const CONTENT_MAX = 5000;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,38}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+$/;

export class ValidationError extends Error {}

export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID_RE.test(v);
export const isSlug = (v: unknown): v is string => typeof v === 'string' && SLUG_RE.test(v);

export function parseNoteInput(body: unknown): { title: string; content: string; visibility?: 'workspace' | 'private' } {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new ValidationError('Request body must be a JSON object');
  }
  const { title, content, visibility } = body as Record<string, unknown>;
  if (visibility !== undefined && visibility !== 'workspace' && visibility !== 'private') {
    throw new ValidationError('Visibility must be workspace or private');
  }
  if (typeof title !== 'string' || title.trim().length === 0) {
    throw new ValidationError('Title is required');
  }
  if (title.trim().length > TITLE_MAX) {
    throw new ValidationError(`Title must be at most ${TITLE_MAX} characters`);
  }
  if (content !== undefined && content !== null && typeof content !== 'string') {
    throw new ValidationError('Content must be a string');
  }
  const text = (content as string | undefined | null) ?? '';
  if (text.length > CONTENT_MAX) {
    throw new ValidationError(`Content must be at most ${CONTENT_MAX} characters`);
  }
  return visibility === undefined ? { title: title.trim(), content: text } : { title: title.trim(), content: text, visibility };
}

export function parseCredentials(body: unknown): { email: string; password: string } {
  if (typeof body !== 'object' || body === null) throw new ValidationError('Email and password are required');
  const { email: rawEmail, password } = body as Record<string, unknown>;
  const email = typeof rawEmail === 'string' ? rawEmail.trim() : rawEmail;
  if (typeof email !== 'string' || typeof password !== 'string' || !EMAIL_RE.test(email)
      || email.length > 254 || password.length === 0 || password.length > 128) {
    throw new ValidationError('A valid email and password are required');
  }
  return { email: email.toLowerCase(), password };
}

export function parsePaging(query: Record<string, string | string[] | undefined>): { limit: number; offset: number } {
  const num = (v: string | string[] | undefined, fallback: number) => {
    const n = Number(Array.isArray(v) ? v[0] : v);
    return Number.isInteger(n) && n >= 0 ? n : fallback;
  };
  return { limit: Math.min(Math.max(num(query.limit, 50), 1), 100), offset: num(query.offset, 0) };
}
