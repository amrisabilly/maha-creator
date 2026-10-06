import type { SupabaseClient } from "@supabase/supabase-js";

export class AccessError extends Error {
  status: number;
  constructor(message: string, status: number) { super(message); this.status = status; }
}

/** Check before reading customer data or invoking a real provider. */
export async function requireStaff(db: SupabaseClient | null) {
  if (!db) throw new AccessError("Demo mode only supports dry runs.", 409);
  const { data, error } = await db.auth.getUser();
  if (error || !data.user) throw new AccessError("Not signed in", 401);
  const role = await db.rpc("is_staff");
  if (role.error || role.data !== true) throw new AccessError("Only operators and admins can perform this action.", 403);
  return db;
}
