// The database applies the complete, NIK-free plan in one transaction.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ImportPlan, ImportStats } from "./import.ts";
import { friendlyDbError } from "./db-error.ts";

export type ApplyOptions = {
  eventId: string;
  filename: string;
  sessionName: string | null;
  exportChannel: string | null;
  exportStatus: string | null;
  importedBy?: string | null;
};

export async function applyPlan(db: SupabaseClient, plan: ImportPlan, opts: ApplyOptions) {
  const { data, error } = await db.rpc("apply_import_plan", { plan, options: opts });
  if (error) throw friendlyDbError(error);
  if (!data?.batchId) throw new Error("The import did not return a completed batch");
  return data as { batchId: string; newPeople: number; matchedPeople: number; stats: ImportStats };
}
