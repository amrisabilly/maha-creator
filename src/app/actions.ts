"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { friendlyDbError } from "@/lib/db-error";
import { normalizePhone } from "@/lib/artatix/phone";

export type ActionResult = { ok: true } | { ok: false; error: string };

const NO_DB =
  "No database is connected, so nothing can be saved. Apply supabase/migrations " +
  "and set NEXT_PUBLIC_SUPABASE_URL first.";

const adminOnly = (what: string) =>
  `Only an admin can ${what}. Ask an admin to do it, or to promote your account.`;

/**
 * RLS lets only admins delete, and a delete that RLS filters out doesn't fail —
 * it removes zero rows and returns no error. Without this check an operator
 * would see "Deleted", the audit log would record it, and nothing would be gone.
 */
async function isAdmin(db: SupabaseClient) {
  const { data } = await db.rpc("app_role");
  return data === "admin";
}

/** Ends the session and returns to the login page. */
export async function signOut() {
  const db = await createClient();
  if (db) await db.auth.signOut();
  redirect("/login");
}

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
/**
 * Category key from the form: an existing key as picked, or a new category's
 * name turned into one ("Get Real" → "get_real") so spacing and case can't
 * split a brand in two.
 */
function brandKey(form: FormData) {
  const label = String(form.get("brand_label") ?? "").trim();
  const raw = label || String(form.get("brand") ?? "").trim();
  return raw.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
}

export async function createEvent(form: FormData): Promise<EventResult> {
  const db = await createClient();
  if (!db) return { ok: false, error: NO_DB };

  const name = String(form.get("name") ?? "").trim();
  const brand = brandKey(form);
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
  const brand = brandKey(form);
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

export type EventDeleteImpact = {
  orders: number; tickets: number; imports: number; peopleRemoved: number; peopleKept: number;
};

/** What deleting an event takes with it, counted before anyone confirms. */
export async function previewDeleteEvent(
  id: string,
): Promise<{ ok: true; impact: EventDeleteImpact } | { ok: false; error: string }> {
  const db = await createClient();
  if (!db) return { ok: false, error: NO_DB };
  if (!(await isAdmin(db))) return { ok: false, error: adminOnly("delete an event") };
  const { data, error } = await db.rpc("preview_event_delete", { event_id: id });
  if (error) return { ok: false, error: friendlyDbError(error).message };
  return { ok: true, impact: data as EventDeleteImpact };
}

/**
 * Removes the event with its orders, tickets, imports, tiers and sessions, and
 * buyers left with no other purchase — one transaction, audited, scores
 * refreshed. Buyers of other events keep their record.
 */
export async function deleteEvent(id: string): Promise<ActionResult> {
  const db = await createClient();
  if (!db) return { ok: false, error: NO_DB };
  if (!(await isAdmin(db))) return { ok: false, error: adminOnly("delete an event") };
  const { error } = await db.rpc("delete_event_atomic", { event_id: id });
  if (error) return { ok: false, error: friendlyDbError(error).message };
  for (const path of ["/events", "/import", "/people", "/settings", "/"]) revalidatePath(path);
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
  if (!(await isAdmin(db))) return { ok: false, error: adminOnly("delete a template") };

  const { data: gone, error } = await db.from("campaign_templates").delete().eq("id", id).select("id");
  if (!error && !gone?.length) return { ok: false, error: "That template no longer exists." };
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

export type BatchDeleteImpact = { orders: number; peopleRemoved: number };

export async function previewDeleteImportBatch(
  batchId: string,
): Promise<{ ok: true; impact: BatchDeleteImpact } | { ok: false; error: string }> {
  const db = await createClient();
  if (!db) return { ok: false, error: NO_DB };
  if (!(await isAdmin(db))) return { ok: false, error: adminOnly("delete an import") };
  const { data, error } = await db.rpc("preview_import_batch_delete", { batch_id: batchId });
  if (error) return { ok: false, error: friendlyDbError(error).message };
  return { ok: true, impact: data as BatchDeleteImpact };
}

/** All deletion, orphan checks, audit and score refresh commit together. */
export async function deleteImportBatch(batchId: string): Promise<ActionResult> {
  const db = await createClient();
  if (!db) return { ok: false, error: NO_DB };
  if (!(await isAdmin(db))) return { ok: false, error: adminOnly("delete an import") };
  const { error } = await db.rpc("delete_import_batch_atomic", { batch_id: batchId });
  if (error) return { ok: false, error: friendlyDbError(error).message };
  for (const path of ["/settings", "/people", "/events", "/"]) revalidatePath(path);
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
  if (!(await isAdmin(db))) return { ok: false, error: adminOnly("carry out an erasure request") };

  const { data: person, error: findError } = await db
    .from("people").select("id").eq("phone_e164", phone).maybeSingle();
  if (findError) return { ok: false, error: findError.message };
  if (!person) return { ok: false, error: `No one in the database has the number ${phone}.` };

  // An erasure that silently didn't happen is worse than one that visibly failed.
  const { data: gone, error } = await db.from("people").delete().eq("id", person.id).select("id");
  if (error) return { ok: false, error: error.message };
  if (!gone?.length) {
    return { ok: false, error: "The person was not deleted. Nothing was changed — try again, or check your role." };
  }

  await db.from("audit_log").insert({
    action: "delete_person",
    detail: { phone_e164: phone, reason: "data subject erasure request" },
    row_count: 1,
  });
  await db.rpc("refresh_buying_power");
  revalidatePath("/people");
  return { ok: true };
}
