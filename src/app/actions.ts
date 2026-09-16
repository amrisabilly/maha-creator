"use server";
import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { friendlyDbError } from "@/lib/db-error";
import { chunk } from "@/lib/chunk";
import { normalizePhone } from "@/lib/artatix/phone";

export type ActionResult = { ok: true } | { ok: false; error: string };

const NO_DB =
  "No database is connected, so nothing can be saved. Apply supabase/migrations " +
  "and set NEXT_PUBLIC_SUPABASE_URL first.";

export async function setTierPrice(tierId: string, priceIdr: number | null): Promise<ActionResult> {
  const db = await createClient();
  if (!db) return { ok: false, error: NO_DB };

  const { error } = await db.from("ticket_tiers").update({ price_idr: priceIdr }).eq("id", tierId);
  if (error) return { ok: false, error: error.message };

  // The score depends on prices, so refresh it as soon as one changes.
  await db.rpc("refresh_buying_power");
  revalidatePath("/events");
  revalidatePath("/people");
  return { ok: true };
}

export type EventResult =
  | { ok: true; event: { id: string; name: string } }
  | { ok: false; error: string };

/** Brand is free text on purpose (PRD §7.1): a new category needs no code change. */
export async function createEvent(form: FormData): Promise<EventResult> {
  const db = await createClient();
  if (!db) return { ok: false, error: NO_DB };

  const name = String(form.get("name") ?? "").trim();
  const brand = String(form.get("brand") ?? "").trim();
  const event_date = String(form.get("event_date") ?? "").trim();
  if (!name) return { ok: false, error: "Give the event a name." };
  if (!brand) return { ok: false, error: "Give the event a category." };
  if (!event_date) return { ok: false, error: "Give the event a date." };

  const { data, error } = await db.from("events").insert({
    brand,
    name,
    edition: String(form.get("edition") ?? "").trim() || null,
    event_date,
    city: String(form.get("city") ?? "").trim() || null,
  }).select("id, name").single();
  if (error) {
    // events(brand, name) is unique — a friendlier message than the raw constraint error.
    if (error.code === "23505") {
      return { ok: false, error: `An event named "${name}" already exists in that category.` };
    }
    return { ok: false, error: error.message };
  }

  revalidatePath("/events");
  revalidatePath("/import");
  return { ok: true, event: data };
}

export async function updateEvent(id: string, form: FormData): Promise<EventResult> {
  const db = await createClient();
  if (!db) return { ok: false, error: NO_DB };

  const name = String(form.get("name") ?? "").trim();
  const brand = String(form.get("brand") ?? "").trim();
  const event_date = String(form.get("event_date") ?? "").trim();
  if (!name) return { ok: false, error: "Give the event a name." };
  if (!brand) return { ok: false, error: "Give the event a category." };
  if (!event_date) return { ok: false, error: "Give the event a date." };

  const { data, error } = await db.from("events").update({
    brand,
    name,
    edition: String(form.get("edition") ?? "").trim() || null,
    event_date,
    city: String(form.get("city") ?? "").trim() || null,
  }).eq("id", id).select("id, name").single();
  if (error) {
    if (error.code === "23505") {
      return { ok: false, error: `An event named "${name}" already exists in that category.` };
    }
    return { ok: false, error: error.message };
  }

  revalidatePath("/events");
  revalidatePath("/import");
  revalidatePath("/people");
  return { ok: true, event: data };
}

/**
 * Only removes an event that has nothing real attached to it. `event_sessions`
 * and `ticket_tiers` cascade automatically, but `orders` and `import_batches`
 * do not (PRD data is never silently cascaded away) — Postgres refuses the
 * delete with a foreign-key error if any exist, which is translated below
 * rather than left as raw SQL.
 */
export async function deleteEvent(id: string): Promise<ActionResult> {
  const db = await createClient();
  if (!db) return { ok: false, error: NO_DB };

  const { error } = await db.from("events").delete().eq("id", id);
  if (error) {
    if (error.code === "23503") {
      return {
        ok: false,
        error: "This event still has orders or an import history attached, so it can't be " +
               "deleted — that would orphan real ticket sales. Only an event with nothing " +
               "imported into it yet can be removed this way.",
      };
    }
    return { ok: false, error: error.message };
  }

  await db.from("audit_log").insert({
    action: "delete_event",
    detail: { event_id: id },
    row_count: 1,
  });
  revalidatePath("/events");
  revalidatePath("/import");
  return { ok: true };
}

export async function saveTemplate(id: string | null, form: FormData): Promise<ActionResult> {
  const db = await createClient();
  if (!db) return { ok: false, error: NO_DB };

  const s = (k: string) => String(form.get(k) ?? "").trim();
  const channel = s("channel");
  if (channel !== "wa" && channel !== "email") return { ok: false, error: "Pick a channel." };
  const wa = channel === "wa";
  const row = {
    channel,
    name: s("name"),
    category: s("category") === "utility" ? "utility" : "marketing",
    meta_template_id: wa ? s("meta_template_id") || null : null,
    meta_status: wa ? s("meta_status") || "pending" : null,
    language: s("language") || "id",
    subject: wa ? null : s("subject") || null,
    body: s("body"),
  };
  if (!row.name || !row.body) return { ok: false, error: "A template needs a name and a body." };
  if (wa && !row.meta_template_id) return { ok: false, error: "Enter the template name from WhatsApp Manager." };
  if (!wa && !row.subject) return { ok: false, error: "An email template needs a subject." };

  const { error } = id
    ? await db.from("campaign_templates").update(row).eq("id", id)
    : await db.from("campaign_templates").insert(row);
  if (error) return { ok: false, error: friendlyDbError(error).message };

  revalidatePath("/settings");
  revalidatePath("/campaigns/new");
  return { ok: true };
}

export async function deleteTemplate(id: string): Promise<ActionResult> {
  const db = await createClient();
  if (!db) return { ok: false, error: NO_DB };

  const { error } = await db.from("campaign_templates").delete().eq("id", id);
  if (error) {
    if (error.code === "23503") {
      return { ok: false, error: "A past campaign used this template, so it's kept for the send history." };
    }
    return { ok: false, error: friendlyDbError(error).message };
  }
  revalidatePath("/settings");
  revalidatePath("/campaigns/new");
  return { ok: true };
}

/**
 * Someone replied STOP / unsubscribe. Consent events are append-only, so this
 * adds a withdrawal; the send route skips anyone whose latest event is one.
 */
export async function recordOptOut(contact: string, channel: "wa" | "email"): Promise<ActionResult> {
  const db = await createClient();
  if (!db) return { ok: false, error: NO_DB };

  const isEmail = contact.includes("@");
  const phone = isEmail ? null : normalizePhone(contact);
  if (!isEmail && !phone) return { ok: false, error: `"${contact}" isn't a phone number or an email.` };

  const query = db.from("people").select("id");
  const { data: people, error: findError } = isEmail
    ? await query.ilike("email", contact.replace(/[%_\\]/g, "\\$&"))
    : await query.eq("phone_e164", phone!);
  if (findError) return { ok: false, error: findError.message };
  if (!people?.length) return { ok: false, error: `No one in the database has ${contact}.` };

  const { error } = await db.from("consent_events").insert(
    people.map((p) => ({ person_id: p.id, channel, granted: false, source: "operator: unsubscribe request" })),
  );
  if (error) return { ok: false, error: friendlyDbError(error).message };

  await db.from("audit_log").insert({ action: "opt_out", detail: { channel }, row_count: people.length });
  revalidatePath("/settings");
  return { ok: true };
}

type BatchImpact = { orderIds: string[]; candidateIds: string[]; orphanedPersonIds: string[] };

/**
 * What deleting a batch would touch: its orders, and the people who'd be left
 * with nothing — buyers whose only orders are in this batch, plus people this
 * batch created whose orders never landed (an import that failed partway).
 * Read-only; used for the preview.
 */
async function computeBatchImpact(db: SupabaseClient, batchId: string): Promise<BatchImpact> {
  const { data: orders, error } = await db
    .from("orders").select("id, person_id").eq("import_batch_id", batchId);
  if (error) throw error;
  const { data: created, error: e1 } = await db
    .from("people").select("id").eq("created_batch_id", batchId);
  if (e1) throw e1;

  const orderIds = (orders ?? []).map((o) => o.id as string);
  const candidateIds = [...new Set([
    ...(orders ?? []).map((o) => o.person_id as string),
    ...(created ?? []).map((p) => p.id as string),
  ])];

  const stillHasOrdersElsewhere = new Set<string>();
  for (const part of chunk(candidateIds)) {
    const { data: rows, error: e2 } = await db
      .from("orders").select("person_id").in("person_id", part).neq("import_batch_id", batchId);
    if (e2) throw e2;
    for (const r of rows ?? []) stillHasOrdersElsewhere.add(r.person_id as string);
  }
  const orphanedPersonIds = candidateIds.filter((id) => !stillHasOrdersElsewhere.has(id));

  return { orderIds, candidateIds, orphanedPersonIds };
}

export type BatchDeleteImpact = { orders: number; peopleRemoved: number };

export async function previewDeleteImportBatch(
  batchId: string,
): Promise<{ ok: true; impact: BatchDeleteImpact } | { ok: false; error: string }> {
  const db = await createClient();
  if (!db) return { ok: false, error: NO_DB };
  try {
    const impact = await computeBatchImpact(db, batchId);
    return { ok: true, impact: { orders: impact.orderIds.length, peopleRemoved: impact.orphanedPersonIds.length } };
  } catch (e) {
    return { ok: false, error: friendlyDbError(e).message };
  }
}

/**
 * Undoes one import: removes the orders it created (tickets cascade with
 * them), then any of its people who have no order left anywhere. A buyer who
 * also appears in another batch, or bought into another event, is untouched.
 * `ticket_tiers` and `event_sessions` are left alone: shared per-event
 * configuration that may already carry a manually-entered price.
 *
 * Who is "left with nothing" is decided *after* this batch's orders are gone,
 * not before — so deleting several overlapping batches back to back still
 * removes the people they shared.
 */
export async function deleteImportBatch(batchId: string): Promise<ActionResult> {
  const db = await createClient();
  if (!db) return { ok: false, error: NO_DB };

  const { data: batch } = await db
    .from("import_batches").select("filename").eq("id", batchId).maybeSingle();
  if (!batch) return { ok: false, error: "That import batch no longer exists." };

  let ordersRemoved = 0;
  let peopleRemoved = 0;
  try {
    const { orderIds, candidateIds } = await computeBatchImpact(db, batchId);

    if (orderIds.length) {
      const { error } = await db.from("orders").delete().eq("import_batch_id", batchId);
      if (error) throw error;
      ordersRemoved = orderIds.length;
    }

    const stillHasOrders = new Set<string>();
    for (const part of chunk(candidateIds)) {
      const { data: rows, error } = await db.from("orders").select("person_id").in("person_id", part);
      if (error) throw error;
      for (const r of rows ?? []) stillHasOrders.add(r.person_id as string);
    }
    const orphaned = candidateIds.filter((id) => !stillHasOrders.has(id));
    for (const part of chunk(orphaned)) {
      const { error } = await db.from("people").delete().in("id", part);
      if (error) throw error;
    }
    peopleRemoved = orphaned.length;

    const { error: batchError } = await db.from("import_batches").delete().eq("id", batchId);
    if (batchError) throw batchError;

    await db.from("audit_log").insert({
      action: "delete_import_batch",
      detail: {
        batch_id: batchId,
        filename: batch.filename,
        orders_removed: ordersRemoved,
        people_removed: peopleRemoved,
      },
      row_count: ordersRemoved + peopleRemoved,
    });

    await db.rpc("refresh_buying_power");
  } catch (e) {
    return { ok: false, error: friendlyDbError(e).message };
  }

  revalidatePath("/settings");
  revalidatePath("/people");
  revalidatePath("/events");
  revalidatePath("/");
  return { ok: true };
}

export type PersonLookup =
  | { ok: true; id: string; name: string; orders: number; lastOrder: string | null }
  | { ok: false; error: string };

/**
 * Who is behind this number? Erasure and opt-out both take a hand-typed phone,
 * and a single wrong digit belongs to a real, unrelated person — so the name is
 * shown and confirmed before anything destructive is offered.
 */
export async function findPersonByPhone(raw: string): Promise<PersonLookup> {
  const db = await createClient();
  if (!db) return { ok: false, error: NO_DB };

  const phone = normalizePhone(raw);
  if (!phone) return { ok: false, error: `"${raw}" isn't a valid phone number.` };

  const { data: person, error } = await db
    .from("people").select("id, full_name").eq("phone_e164", phone).maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (!person) return { ok: false, error: `No one in the database has the number ${phone}.` };

  const { data: orders } = await db
    .from("orders").select("purchased_at").eq("person_id", person.id)
    .order("purchased_at", { ascending: false });

  return {
    ok: true,
    id: person.id,
    name: person.full_name,
    orders: orders?.length ?? 0,
    lastOrder: orders?.[0]?.purchased_at ?? null,
  };
}

/**
 * UU PDP erasure (PRD §11). Deletes the person and cascades to their orders and
 * tickets, leaving the aggregate counts in import_batches untouched.
 */
export async function deletePersonByPhone(phone: string): Promise<ActionResult> {
  const db = await createClient();
  if (!db) return { ok: false, error: NO_DB };

  const { data: person, error: findError } = await db
    .from("people").select("id").eq("phone_e164", phone).maybeSingle();
  if (findError) return { ok: false, error: findError.message };
  if (!person) return { ok: false, error: `No one in the database has the number ${phone}.` };

  const { error } = await db.from("people").delete().eq("id", person.id);
  if (error) return { ok: false, error: error.message };

  await db.from("audit_log").insert({
    action: "delete_person",
    detail: { phone_e164: phone, reason: "data subject erasure request" },
    row_count: 1,
  });
  await db.rpc("refresh_buying_power");
  revalidatePath("/people");
  return { ok: true };
}
