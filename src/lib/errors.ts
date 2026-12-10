const FRIENDLY: Record<string, string> = {
  NOTE_LIMIT_REACHED: 'The Free plan is limited to 3 notes. Ask an admin to upgrade to Pro.',
  TENANT_NOTE_CAP: 'This workspace reached its fair-use note cap.',
  RATE_LIMITED: 'You are creating notes too quickly. Wait a few seconds and try again.',
  FORBIDDEN_ADMIN_ONLY: 'Only an admin can upgrade the plan.',
  FORBIDDEN_OTHER_TENANT: 'You can only upgrade your own workspace.',
  ALREADY_PRO: 'This workspace is already on the Pro plan.',
  PROFILE_NOT_FOUND: 'Your account is not linked to a workspace. Contact an administrator.',
  NO_TENANT: 'Your account is not linked to a workspace. Contact an administrator.',
};

interface ErrorLike {
  message?: string;
  code?: string;
  status?: number;
}

/** Turns database / network errors into a sentence safe to show a user. */
export function toUserMessage(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  const e = (error ?? {}) as ErrorLike;
  const tag = /^([A-Z][A-Z_]+)\b/.exec(e.message ?? '')?.[1];
  if (tag && FRIENDLY[tag]) return FRIENDLY[tag];
  if (e.code === '23514') return 'That note is too long or the title is empty.';
  if (e.status === 401 || e.code?.startsWith('PGRST30')) return 'Your session expired. Please sign in again.';
  if (e.status === 429) return 'Too many attempts. Please wait a moment.';
  return fallback;
}
