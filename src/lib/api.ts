import { supabase, type Note, type Tenant } from './supabase';
import { toUserMessage } from './errors';

// The browser talks to Supabase directly. This is safe because every rule that matters
// (tenant isolation, ownership, limits, who may upgrade) is enforced by the database,
// see supabase/migrations. Nothing here is a security boundary.

function check<T>(data: T | null, error: unknown): T {
  if (error || data === null) throw new Error(toUserMessage(error));
  return data;
}

export class NotesAPI {
  static async getNotes(): Promise<Note[]> {
    const { data, error } = await supabase
      .from('notes')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200);
    return check(data, error);
  }

  // Owner and tenant are assigned by the database from the signed-in session.
  static async createNote(title: string, content: string): Promise<Note> {
    const { data, error } = await supabase.from('notes').insert({ title, content }).select().single();
    return check(data, error);
  }

  static async updateNote(id: string, title: string, content: string): Promise<Note> {
    const { data, error } = await supabase
      .from('notes')
      .update({ title, content })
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
}
