import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseKey) {
  throw new Error('Missing Supabase environment variables (VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY)');
}

// The anon key is public by design. What protects data is row level security and the
// database functions in supabase/migrations, never the secrecy of this key.
export const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
});

export type Plan = 'free' | 'pro';
export type Role = 'admin' | 'member';

export interface Tenant {
  id: string;
  name: string;
  slug: string;
  subscription_plan: Plan;
  note_limit: number;
  is_demo: boolean;
  created_at: string;
  updated_at: string;
}

export interface UserProfile {
  id: string;
  tenant_id: string;
  email: string;
  role: Role;
  created_at: string;
  updated_at: string;
  tenant?: Tenant;
}

export interface Note {
  id: string;
  title: string;
  content: string | null;
  user_id: string;
  tenant_id: string;
  created_at: string;
  updated_at: string;
}

export interface User {
  id: string;
  email: string;
  profile?: UserProfile;
  tenant?: Tenant;
}

export const NOTE_TITLE_MAX = 200;
export const NOTE_CONTENT_MAX = 5000;
