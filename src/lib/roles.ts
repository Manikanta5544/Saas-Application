import type { Role } from './supabase';

/** What each role can do. Shown in the demo picker and in the dashboard's "Your access" panel.
 *  Display only: the database policies are what enforce these rules. */
export const CAPABILITIES: { id: string; label: string; roles: Role[] }[] = [
  { id: 'read', label: 'Read every note in the workspace', roles: ['admin', 'member'] },
  { id: 'own', label: 'Create, edit and delete own notes', roles: ['admin', 'member'] },
  { id: 'delete-any', label: 'Delete anyone’s notes', roles: ['admin'] },
  { id: 'team', label: 'Invite people and change their roles', roles: ['admin'] },
  { id: 'upgrade', label: 'Upgrade the workspace plan', roles: ['admin'] },
];

export const ROLE_LABEL: Record<Role, string> = { admin: 'Admin', member: 'Member' };
