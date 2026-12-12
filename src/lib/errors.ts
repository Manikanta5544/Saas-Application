const FRIENDLY: Record<string, string> = {
  NOTE_LIMIT_REACHED: 'The Free plan is limited to 3 notes. Ask an admin to upgrade to Pro.',
  TENANT_NOTE_CAP: 'This workspace reached its fair-use note cap.',
  RATE_LIMITED: 'You are creating notes too quickly. Wait a few seconds and try again.',
  FORBIDDEN_ADMIN_ONLY: 'Only a workspace admin can do that.',
  FORBIDDEN_OTHER_TENANT: 'You can only change your own workspace.',
  ALREADY_PRO: 'This workspace is already on the Pro plan.',
  BILLING_REQUIRED: 'Pro is not self-serve for this workspace. Use "Request Pro" instead.',
  PROFILE_NOT_FOUND: 'Your account is not part of a workspace yet.',
  NO_TENANT: 'Your account is not part of a workspace yet.',
  AUTH_REQUIRED: 'Your session expired. Please sign in again.',
  EMAIL_NOT_CONFIRMED: 'Confirm your email address first. Check your inbox for the link.',
  ALREADY_IN_WORKSPACE: 'This account already belongs to a workspace.',
  NO_INVITATION: 'There is no open invitation for this email address.',
  INVALID_NAME: 'Workspace names need 2 to 60 characters.',
  INVALID_EMAIL: 'Enter a valid email address.',
  INVALID_ROLE: 'Choose Admin or Member.',
  ALREADY_MEMBER: 'That person is already in this workspace.',
  SEATS_FULL: 'This plan has no free seats. Remove someone or revoke a pending invitation.',
  INVITES_DISABLED_IN_DEMO: 'Demo workspaces cannot invite people.',
  DEMO_LOCKED: 'Demo accounts cannot be changed.',
  LAST_ADMIN: 'A workspace needs at least one admin. Make someone else an admin first.',
  LAST_ADMIN_HAS_MEMBERS: 'You are the only admin and other people are still here. Make someone else an admin first.',
  NOT_FOUND: 'That item no longer exists.',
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
