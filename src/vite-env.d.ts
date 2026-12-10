/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string;
  readonly VITE_SUPABASE_ANON_KEY: string;
  /** Set to "false" to hide the demo-account shortcuts. */
  readonly VITE_DEMO_MODE?: string;
  /** Shown on the login page next to the demo accounts. Must match DEMO_PASSWORD used by the seed. */
  readonly VITE_DEMO_PASSWORD?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
