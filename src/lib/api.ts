import { supabase, type Invite, type Note, type Role, type Tenant, type TenantEvent, type Usage, type UserProfile, type Visibility } from './supabase';
import { toUserMessage } from './errors';

// The browser talks to Supabase directly. This is safe because every rule that matters
// (tenant isolation, ownership, limits, who may upgrade) is enforced by the database,
// see supabase/migrations. Nothing here is a security boundary.

function check<T>(data: T | null, error: unknown): T {
  if (error || data === null) throw new Error(toUserMessage(error));
  return data;
}

function checkVoid(error: unknown): void {
  if (error) throw new Error(toUserMessage(error));
}

export const PAGE_SIZE = 25;

export interface NotePage {
  notes: Note[];
  total: number;
}

export class NotesAPI {
  /** Server-side search and paging. Row level security decides which notes can match. */
  static async search(query: string, offset = 0, limit = PAGE_SIZE): Promise<NotePage> {
    const { data, error } = await supabase.rpc('search_notes', { p_query: query, p_limit: limit, p_offset: offset });
    const rows = check(data as (Note & { total: number })[] | null, error);
    return { notes: rows.map((row) => { const note: Partial<typeof row> = { ...row }; delete note.total; return note as Note; }), total: rows[0] ? Number(rows[0].total) : 0 };
  }

  // Owner and tenant are assigned by the database from the signed-in session.
  static async createNote(title: string, content: string, visibility: Visibility = 'workspace'): Promise<Note> {
    const { data, error } = await supabase.from('notes').insert({ title, content, visibility }).select().single();
    return check(data, error);
  }

  static async updateNote(id: string, title: string, content: string, visibility: Visibility): Promise<Note> {
    const { data, error } = await supabase
      .from('notes')
      .update({ title, content, visibility })
      .eq('id', id)
      .select()
      .maybeSingle();
    if (!error && data === null) throw new Error('You can only edit your own notes.');
    return check(data, error);
  }

  static async deleteNote(id: string): Promise<void> {
    const { data, error } = await supabase.from('notes').delete().eq('id', id).select('id');
    if (error) throw new Error(toUserMessage(error));
    if (!data || data.length === 0) throw new Error('You can only delete your own notes.');
  }
}

export class TenantsAPI {
  static async upgradeTenant(slug: string): Promise<Tenant> {
    const { data, error } = await supabase.rpc('upgrade_tenant', { p_slug: slug });
    return check(data as Tenant | null, error);
  }

  static async requestUpgrade(): Promise<void> {
    const { error } = await supabase.rpc('request_upgrade');
    checkVoid(error);
  }

  static async usage(): Promise<Usage> {
    const { data, error } = await supabase.rpc('workspace_usage');
    return check(data as Usage | null, error);
  }
}

export class TeamAPI {
  static async members(): Promise<UserProfile[]> {
    const { data, error } = await supabase.from('user_profiles').select('*').order('created_at', { ascending: true });
    return check(data as UserProfile[] | null, error);
  }

  static async invites(): Promise<Invite[]> {
    const { data, error } = await supabase
      .from('tenant_invites')
      .select('id, email, role, created_at, expires_at')
      .is('accepted_at', null)
      .is('revoked_at', null)
      .gt('expires_at', new Date().toISOString())
      .order('created_at', { ascending: false });
    return check(data as Invite[] | null, error);
  }

  static async invite(email: string, role: Role): Promise<void> {
    const { error } = await supabase.rpc('invite_member', { p_email: email, p_role: role });
    checkVoid(error);
  }

  static async revokeInvite(id: string): Promise<void> {
    const { error } = await supabase.rpc('revoke_invite', { p_id: id });
    checkVoid(error);
  }

  static async setRole(userId: string, role: Role): Promise<void> {
    const { error } = await supabase.rpc('set_member_role', { p_user: userId, p_role: role });
    checkVoid(error);
  }

  static async remove(userId: string): Promise<void> {
    const { error } = await supabase.rpc('remove_member', { p_user: userId });
    checkVoid(error);
  }
}

export class WorkspaceAPI {
  static async acceptInvitation(): Promise<Tenant> {
    const { data, error } = await supabase.rpc('accept_invitation');
    return check(data as Tenant | null, error);
  }

  static async create(name: string): Promise<Tenant> {
    const { data, error } = await supabase.rpc('create_workspace', { p_name: name });
    return check(data as Tenant | null, error);
  }

  static async activity(limit = 100): Promise<TenantEvent[]> {
    const { data, error } = await supabase
      .from('tenant_events')
      .select('id, actor_id, event, detail, created_at')
      .order('created_at', { ascending: false })
      .limit(limit);
    return check(data as TenantEvent[] | null, error);
  }

  static async exportData(): Promise<unknown> {
    const { data, error } = await supabase.rpc('export_data');
    return check(data, error);
  }

  static async deleteAccount(): Promise<void> {
    const { error } = await supabase.rpc('delete_my_account');
    checkVoid(error);
  }
}
