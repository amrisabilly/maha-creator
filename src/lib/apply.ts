// Writes an import plan to the database. SERVER ONLY.
//
// Re-import safety comes from the schema, not from logic here: orders are keyed
// on artatix_order_id (unique) and tickets on ticket_code (primary key), both
// inserted with ignoreDuplicates, so applying the same plan twice is a no-op.
import type { SupabaseClient } from "@supabase/supabase-js";
import { mergePerson, type ImportPlan } from "./import.ts";
import { friendlyDbError } from "./db-error.ts";

/** .in() lookups go in the URL; chunk them so a large export cannot overflow it. */
const CHUNK = 150;
function chunks<T>(xs: T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += CHUNK) out.push(xs.slice(i, i + CHUNK));
  return out;
}

async function selectIn(db: SupabaseClient, table: string, cols: string, col: string, values: string[]) {
  const rows: Record<string, unknown>[] = [];
  for (const part of chunks(values)) {
    const { data, error } = await db.from(table).select(cols).in(col, part);
    if (error) throw error;
    rows.push(...((data ?? []) as unknown as Record<string, unknown>[]));
  }
  return rows;
}

export type ApplyOptions = {
  eventId: string;
  filename: string;
  sessionName: string | null;
  exportChannel: string | null;
  exportStatus: string | null;
  importedBy?: string | null;
};

export async function applyPlan(
  db: SupabaseClient,
  plan: ImportPlan,
  opts: ApplyOptions,
) {
  try {
    return await applyPlanInner(db, plan, opts);
  } catch (e) {
    throw friendlyDbError(e);
  }
}

async function applyPlanInner(
  db: SupabaseClient,
  plan: ImportPlan,
  opts: ApplyOptions,
) {
  // ---- tiers. Never touch price_idr: it is operator-maintained (PRD §8.3).
  if (plan.tiers.length) {
    const { error } = await db.from("ticket_tiers").upsert(
      plan.tiers.map((t) => ({
        event_id: opts.eventId,
        raw_label: t.raw_label,
        display_name: t.display_name,
      })),
      { onConflict: "event_id,raw_label", ignoreDuplicates: true },
    );
    if (error) throw error;
  }

  if (plan.sessions.length) {
    const { error } = await db.from("event_sessions").upsert(
      plan.sessions.map((name) => ({ event_id: opts.eventId, name })),
      { onConflict: "event_id,name", ignoreDuplicates: true },
    );
    if (error) throw error;
  }

  const [{ data: tierRows }, { data: sessionRows }] = await Promise.all([
    db.from("ticket_tiers").select("id, raw_label").eq("event_id", opts.eventId),
    db.from("event_sessions").select("id, name").eq("event_id", opts.eventId),
  ]);
  const tierId = new Map((tierRows ?? []).map((t) => [t.raw_label, t.id]));
  const sessionId = new Map((sessionRows ?? []).map((s) => [s.name, s.id]));

  // ---- identity resolution (PRD §6): phone first, then the NIK hash.
  const phones = plan.people.map((p) => p.phone_e164);
  const hashes = plan.people.map((p) => p.nik_hash).filter((h): h is string => !!h);

  const byPhone = await selectIn(db, "people", "*", "phone_e164", phones);
  const byHash = await selectIn(db, "people", "*", "nik_hash", hashes);

  type Existing = Record<string, unknown> & { id: string; phone_e164: string; nik_hash: string | null };
  const existingByPhone = new Map<string, Existing>(
    byPhone.map((p) => [p.phone_e164 as string, p as Existing]),
  );
  const existingByHash = new Map<string, Existing>(
    byHash.filter((p) => p.nik_hash).map((p) => [p.nik_hash as string, p as Existing]),
  );

  const personId = new Map<string, string>();   // phone -> person id
  let newPeople = 0, matchedPeople = 0;

  for (const p of plan.people) {
    const found = existingByPhone.get(p.phone_e164)
      ?? (p.nik_hash ? existingByHash.get(p.nik_hash) : undefined);

    if (found) {
      matchedPeople++;
      personId.set(p.phone_e164, found.id);
      // Fill nulls only — staff corrections must survive a re-import.
      const patch = mergePerson(found, p as unknown as Record<string, unknown>);
      const { error } = await db
        .from("people")
        .update({ ...patch, last_seen_at: new Date().toISOString() })
        .eq("id", found.id);
      if (error) throw error;
    } else {
      const { data, error } = await db.from("people").insert(p).select("id").single();
      if (error) throw error;
      newPeople++;
      personId.set(p.phone_e164, data.id);
    }
  }

  // ---- batch record, written before the orders so each order can point at it.
  // `errors` holds row numbers and reasons, never a NIK.
  const { data: batch, error: batchError } = await db.from("import_batches").insert({
    filename: opts.filename,
    event_id: opts.eventId,
    session_name: opts.sessionName,
    export_channel: opts.exportChannel,
    export_status: opts.exportStatus,
    rows_total: plan.stats.rows_total,
    rows_imported: plan.stats.rows_imported,
    rows_skipped: plan.stats.rows_skipped,
    rows_failed: plan.stats.rows_failed,
    nik_decoded: plan.stats.nik_decoded,
    new_people: newPeople,
    matched_people: matchedPeople,
    errors: [...plan.errors, ...plan.demographics_failures],
    imported_by: opts.importedBy ?? null,
  }).select("id").single();
  if (batchError) throw batchError;

  // ---- orders
  if (plan.orders.length) {
    const { error } = await db.from("orders").upsert(
      plan.orders.map((o) => ({
        artatix_order_id: o.artatix_order_id,
        person_id: personId.get(o.phone_e164)!,
        event_id: opts.eventId,
        purchased_at: o.purchased_at,
        channel: o.channel,
        status: o.status,
        import_batch_id: batch.id,
      })),
      { onConflict: "artatix_order_id", ignoreDuplicates: true },
    );
    if (error) throw error;
  }

  const orderRows = await selectIn(db, "orders", "id, artatix_order_id",
    "artatix_order_id", plan.orders.map((o) => o.artatix_order_id));
  const orderId = new Map(orderRows.map((o) => [o.artatix_order_id as string, o.id as string]));

  // ---- tickets
  if (plan.tickets.length) {
    const { error } = await db.from("tickets").upsert(
      plan.tickets.map((t) => ({
        ticket_code: t.ticket_code,
        order_id: orderId.get(t.artatix_order_id)!,
        tier_id: t.tier_raw_label ? tierId.get(t.tier_raw_label) ?? null : null,
        session_id: t.session_name ? sessionId.get(t.session_name) ?? null : null,
        merch_size: t.merch_size,
      })),
      { onConflict: "ticket_code", ignoreDuplicates: true },
    );
    if (error) throw error;
  }

  await db.rpc("refresh_buying_power");

  return { batchId: batch.id, newPeople, matchedPeople, stats: plan.stats };
}
