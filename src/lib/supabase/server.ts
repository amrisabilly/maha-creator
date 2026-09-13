import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { SUPABASE_ANON_KEY, SUPABASE_URL, hasDatabase } from "./config.ts";

/** Returns null when no database is configured, so callers fall back to fixtures. */
export async function createClient() {
  if (!hasDatabase) return null;
  const store = await cookies();
  return createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          for (const { name, value, options } of list) store.set(name, value, options);
        } catch {
          // Called from a Server Component — the middleware refreshes the session.
        }
      },
    },
  });
}
