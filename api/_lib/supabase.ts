import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { config } from './http.js';

const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };

/** Client that acts as the signed-in user: PostgREST validates the JWT and row level
 *  security applies to every query. */
export function userClient(token: string): SupabaseClient {
  const { supabaseUrl, anonKey } = config();
  return createClient(supabaseUrl, anonKey, {
    ...options,
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}

export function anonClient(): SupabaseClient {
  const { supabaseUrl, anonKey } = config();
  return createClient(supabaseUrl, anonKey, options);
}
