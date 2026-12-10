export interface Config {
  supabaseUrl: string;
  anonKey: string;
  allowedOrigins: string[];
}

/** Reads and validates configuration once per cold start. The service-role key is
 *  deliberately NOT read here: the API runs with the caller's own JWT, so row level
 *  security stays in force and a bug in this layer cannot cross tenants. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const supabaseUrl = env.SUPABASE_URL ?? env.VITE_SUPABASE_URL;
  const anonKey = env.SUPABASE_ANON_KEY ?? env.VITE_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !anonKey) {
    throw new Error('SUPABASE_URL and SUPABASE_ANON_KEY must be set');
  }
  const allowedOrigins = (env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((o) => o.trim().replace(/\/$/, ''))
    .filter(Boolean);
  return { supabaseUrl, anonKey, allowedOrigins };
}
