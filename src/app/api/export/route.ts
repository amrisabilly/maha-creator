import { createClient } from "@/lib/supabase/server";
import { getPeople, isDemo } from "@/lib/data";
import { parseFilters } from "@/lib/campaign-request";
import type { Filters } from "@/lib/types";

export const runtime = "nodejs";

const COLUMNS = [
  "full_name", "phone_e164", "email", "age", "age_band", "gender",
  "province_name", "regency_name", "brands", "event_count", "order_count",
  "score", "band", "total_price_idr", "first_order_at", "last_order_at",
] as const;

function csvCell(v: unknown): string {
  if (v == null) return "";
  const s = Array.isArray(v) ? v.join(" | ") : String(v);
  // Neutralise spreadsheet formula injection on =, +, -, @ leading characters.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  let filter: Filters = {};
  try { filter = parseFilters(JSON.parse(url.searchParams.get("filter") ?? "{}")); }
  catch { return new Response("Invalid audience filter", { status: 400 }); }

  const db = await createClient();

  // Export is admin-only and audited (PRD §11). With no database there is no
  // role to check and the data is synthetic, so the demo export is left open.
  if (db) {
    const { data: auth } = await db.auth.getUser();
    if (!auth.user) return new Response("Not signed in", { status: 401 });

    const { data: profile } = await db
      .from("profiles").select("role").eq("id", auth.user.id).maybeSingle();
    if (profile?.role !== "admin") {
      return new Response("Exporting is restricted to admins.", { status: 403 });
    }
  }

  const rows = await getPeople(filter);

  if (db) {
    const { error } = await db.from("audit_log").insert({
      action: "export_csv",
      detail: { filter },
      row_count: rows.length,
    });
    if (error) return new Response("The export could not be audited. Please retry.", { status: 500 });
  }

  const csv = [
    COLUMNS.join(","),
    ...rows.map((p) => COLUMNS.map((c) => csvCell((p as unknown as Record<string, unknown>)[c])).join(",")),
  ].join("\n");

  const stamp = new Date().toISOString().slice(0, 10);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="maha-people-${isDemo ? "demo-" : ""}${stamp}.csv"`,
    },
  });
}
