export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

/**
 * Until the Supabase project exists the app runs on the generated demo dataset.
 * Every screen shows a banner saying so, so nobody mistakes it for real data.
 */
export const hasDatabase = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
