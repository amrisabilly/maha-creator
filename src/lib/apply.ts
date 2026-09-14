// Writes an import plan to the database. SERVER ONLY.
//
// Re-import safety comes from the schema, not from logic here: orders are keyed
// on artatix_order_id (unique) and tickets on ticket_code (primary key), both
// inserted with ignoreDuplicates, so applying the same plan twice is a no-op.
import type { SupabaseClient } from "@supabase/supabase-js";
import { personPatch, type ExistingPerson, type ImportPlan } from "./import.ts";
import { friendlyDbError } from "./db-error.ts";
import { chunk } from "./chunk.ts";

async function selectIn(db: SupabaseClient, table: string, cols: string, col: string, values: string[]) {
  const rows: Record<string, unknown>[] = [];
  for (const part of chunk(values)) {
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

/**
 * The batch row is written first, marked 'importing', and every person this
 * import creates is stamped with it. If anything fails, what this batch created
 * is removed again — so a failed import never leaves people behind that no
 * batch owns. (Contact details already refreshed on existing people are not
 * rolled back; they were correct data either way.) If even the cleanup fails,
 * the batch stays visible as 'failed' and "Delete batch" finishes the job.
 */
export async function applyPlan(
  db: SupabaseClient,
  plan: ImportPlan,
  opts: ApplyOptions,
) {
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
    errors: [...plan.errors, ...plan.demographics_failures],
    imported_by: opts.importedBy ?? null,
    status: "importing",
  }).select("id").single();
  if (batchError) throw friendlyDbError(batchError);

  try {
    const result = await applyPlanInner(db, plan, opts, batch.id);
    const { error } = await db.from("import_batches").update({
      status: "complete",
      new_people: result.newPeople,
      matched_people: result.matchedPeople,
    }).eq("id", batch.id);
    if (error) throw error;
    return result;
  } catch (e) {
    await undoBatch(db, batch.id);
    throw friendlyDbError(e);
  }
}

async function undoBatch(db: SupabaseClient, batchId: string) {
  try {
    const orders = await db.from("orders").delete().eq("import_batch_id", batchId);
    if (orders.error) throw orders.error;
    const people = await db.from("people").delete().eq("created_batch_id", batchId);
    if (people.error) throw people.error;
    const gone = await db.from("import_batches").delete().eq("id", batchId);
    if (gone.error) throw gone.error;
  } catch {
    await db.from("import_batches").update({ status: "failed" }).eq("id", batchId);
  }
}

async function applyPlanInner(
  db: SupabaseClient,
  plan: ImportPlan,
  opts: ApplyOptions,
  batchId: string,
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

  // ---- identity resolution (PRD §6, amended): the NIK first, then the phone.
  // Duplicates merge instead of colliding, and a newer purchase refreshes the
  // person's contact details.
  const phones = plan.people.map((p) => p.phone_e164);
  const hashes = plan.people.map((p) => p.nik_hash).filter((h): h is string => !!h);

  // Live maps, updated after every write — so two rows in the same file with
  // one NIK (or one phone) resolve to one person instead of inserting twice.
  const byPhone = new Map<string, ExistingPerson>();
  const byHash = new Map<string, ExistingPerson>();
  for (const row of [
    ...await selectIn(db, "people", "*", "phone_e164", phones),
    ...await selectIn(db, "people", "*", "nik_hash", hashes),
  ]) {
    const person = row as unknown as ExistingPerson;
    byPhone.set(person.phone_e164, person);
    if (person.nik_hash) byHash.set(person.nik_hash, person);
  }

  // Most recent purchase per person already on file, and per row in this file:
  // contact details only move forward in purchase time, not import order.
  const time = (iso: string | null | undefined) => (iso ? Date.parse(iso) : 0) || 0;
  const latestOnFile = new Map<string, number>();
  for (const row of await selectIn(db, "orders", "person_id, purchased_at", "person_id",
    [...new Set([...byPhone.values()].map((p) => p.id))])) {
    const id = row.person_id as string;
    latestOnFile.set(id, Math.max(latestOnFile.get(id) ?? 0, time(row.purchased_at as string)));
  }
  const latestInFile = new Map<string, number>();
  for (const o of plan.orders) {
    latestInFile.set(o.phone_e164, Math.max(latestInFile.get(o.phone_e164) ?? 0, time(o.purchased_at)));
  }

  const personId = new Map<string, string>();   // phone in this file -> person id
  let newPeople = 0, matchedPeople = 0;
  const now = new Date().toISOString();

  // Oldest purchase first, so when several rows update one person the newest wins.
  const ordered = [...plan.people].sort(
    (a, b) => (latestInFile.get(a.phone_e164) ?? 0) - (latestInFile.get(b.phone_e164) ?? 0),
  );

  for (const p of ordered) {
    const rowAt = latestInFile.get(p.phone_e164) ?? 0;
    const byNik = p.nik_hash ? byHash.get(p.nik_hash) : undefined;
    const byTel = byPhone.get(p.phone_e164);
    const target = byNik ?? byTel;

    if (!target) {
      const { data, error } = await db.from("people")
        .insert({ ...p, created_batch_id: batchId }).select("*").single();
      if (error) throw error;
      const created = data as unknown as ExistingPerson;
      byPhone.set(created.phone_e164, created);
      if (created.nik_hash) byHash.set(created.nik_hash, created);
      latestOnFile.set(created.id, rowAt);
      personId.set(p.phone_e164, created.id);
      newPeople++;
      continue;
    }

    matchedPeople++;
    personId.set(p.phone_e164, target.id);

    const holder = byPhone.get(p.phone_e164);
    const patch = personPatch(target, p, {
      isNewer: rowAt >= (latestOnFile.get(target.id) ?? 0),
      phoneTaken: !!holder && holder.id !== target.id,
      conflict: !byNik && !!p.nik_hash && !!target.nik_hash && target.nik_hash !== p.nik_hash,
    });

    const { error } = await db.from("people")
      .update({ ...patch, last_seen_at: now })
      .eq("id", target.id);
    if (error) throw error;

    // Keep the live maps in step with what was just written. The old phone stays
    // mapped too, so a later row still carrying it lands on the same person.
    Object.assign(target, patch);
    byPhone.set(target.phone_e164, target);
    if (target.nik_hash) byHash.set(target.nik_hash, target);
    latestOnFile.set(target.id, Math.max(latestOnFile.get(target.id) ?? 0, rowAt));
  }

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
        import_batch_id: batchId,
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

  return { batchId, newPeople, matchedPeople, stats: plan.stats };
}
