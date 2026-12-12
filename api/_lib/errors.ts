export interface ApiFailure {
  status: number;
  code: string;
  message: string;
  retryAfter?: number;
}

interface DbError {
  message?: string;
  code?: string;
  status?: number;
}

// Codes raised by the database (see supabase/migrations/*_security_hardening.sql).
const KNOWN: Record<string, { status: number; retryAfter?: number }> = {
  NOTE_LIMIT_REACHED: { status: 403 },
  TENANT_NOTE_CAP: { status: 403 },
  RATE_LIMITED: { status: 429, retryAfter: 15 },
  FORBIDDEN_ADMIN_ONLY: { status: 403 },
  FORBIDDEN_OTHER_TENANT: { status: 403 },
  ALREADY_PRO: { status: 409 },
  PROFILE_NOT_FOUND: { status: 404 },
  AUTH_REQUIRED: { status: 401 },
  NO_TENANT: { status: 403 },
  BILLING_REQUIRED: { status: 402 },
  EMAIL_NOT_CONFIRMED: { status: 403 },
  NO_INVITATION: { status: 404 },
  NOT_FOUND: { status: 404 },
  ALREADY_IN_WORKSPACE: { status: 409 },
  ALREADY_MEMBER: { status: 409 },
  SEATS_FULL: { status: 409 },
  LAST_ADMIN: { status: 409 },
  LAST_ADMIN_HAS_MEMBERS: { status: 409 },
  DEMO_LOCKED: { status: 403 },
  INVITES_DISABLED_IN_DEMO: { status: 403 },
  INVALID_NAME: { status: 400 },
  INVALID_EMAIL: { status: 400 },
  INVALID_ROLE: { status: 400 },
};

/** Translates a Supabase/PostgREST/Postgres error into a safe HTTP failure.
 *  Unknown errors never leak their text to the client. */
export function mapDbError(error: DbError): ApiFailure {
  const message = error.message ?? '';
  const tag = /^([A-Z][A-Z_]+)\b/.exec(message)?.[1];
  if (tag && KNOWN[tag]) {
    const text = message.replace(/^[A-Z_]+:?\s*/, '').trim();
    return { status: KNOWN[tag].status, code: tag, message: text || tag, retryAfter: KNOWN[tag].retryAfter };
  }
  if (error.status === 401 || error.code?.startsWith('PGRST30')) {
    return { status: 401, code: 'INVALID_TOKEN', message: 'Invalid or expired authentication token' };
  }
  if (error.code === 'PGRST116') return { status: 404, code: 'NOT_FOUND', message: 'Not found' };
  if (error.code === '23514') return { status: 400, code: 'VALIDATION_FAILED', message: 'Input violates a size or format rule' };
  if (error.code === '42501') return { status: 403, code: 'FORBIDDEN', message: 'Not allowed' };
  return { status: 500, code: 'INTERNAL', message: 'Internal server error' };
}
