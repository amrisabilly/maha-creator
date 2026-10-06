"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { friendlyDbError } from "@/lib/db-error";
import { normalizePhone } from "@/lib/artatix/phone";
import { brandKeyOf, normalizeCity, validateEvent, type EventErrors, type EventInput } from "@/lib/event-input";
import type { EventRow } from "@/lib/types";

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

/**
 * A tier's position in its event: 1 is the cheapest paid tier. Null leaves it
 * unranked (free tiers), so it doesn't count toward Top tier or Upgrader.
 */
export async function setTierRank(tierId: string, rank: number | null): Promise<ActionResult> {
  if (rank !== null && (!Number.isInteger(rank) || rank < 1 || rank > 99)) {
    return { ok: false, error: "Rank must be a whole number from 1 to 99, or empty." };
  }
  const db = await createClient();
  if (!db) return { ok: false, error: NO_DB };
  const { data, error } = await db.from("ticket_tiers").update({ rank }).eq("id", tierId).select("id");
  if (error) return { ok: false, error: error.message };
  if (!data?.length) return { ok: false, error: "Only operators and admins can change ranks." };
  await db.rpc("refresh_buying_power");
  revalidatePath("/events");
  revalidatePath("/people");
  return { ok: true };
}

/** Ranks an event's paid tiers by price per person, replacing its current ranks. */
export async function suggestTierRanks(eventId: string): Promise<ActionResult> {
  const db = await createClient();
  if (!db) return { ok: false, error: NO_DB };
  const { error } = await db.rpc("suggest_tier_ranks", { p_event: eventId });
  if (error) return { ok: false, error: friendlyDbError(error).message };
  await db.rpc("refresh_buying_power");
  revalidatePath("/events");
  revalidatePath("/people");
  return { ok: true };
}

export type EventFieldErrors = EventErrors;
export type EventSaveResult =
  | { ok: true; event: EventRow }
  | { ok: false; error: string; fields?: EventFieldErrors };

function eventInput(form: FormData): EventInput {
  const get = (k: string) => String(form.get(k) ?? "");
  return {
    // A new category arrives as a typed label; an existing one as its key.
    brand: get("brand_label").trim() || get("brand"),
    name: get("name"), event_date: get("event_date"), end_date: get("end_date"),
    city: get("city_new").trim() || get("city"), edition: get("edition"),
  };
}

/**
 * One path for create and edit: the same rules the form shows while typing
 * (lib/event-input), then any new category or city is added to its list, so
 * the event can only ever point at listed values.
 */
async function saveEvent(id: string | null, form: FormData): Promise<EventSaveResult> {
  const db = await createClient();
  if (!db) return { ok: false, error: NO_DB };
  const input = eventInput(form);
  const others = await db.from("events").select("id,brand,name,edition,event_date,end_date,city");
  if (others.error) return { ok: false, error: friendlyDbError(others.error).message };
  const checked = validateEvent(input, (others.data as EventRow[]).filter((e) => e.id !== id));
  if (!checked.ok) return { ok: false, error: "Fix the highlighted fields.", fields: checked.errors };
  const v = checked.value;

  const newLabel = String(form.get("brand_label") ?? "").trim();
  if (newLabel) {
    const added = await db.from("event_categories").upsert({ key: v.brand, label: newLabel }, { onConflict: "key", ignoreDuplicates: true });
    if (added.error) return { ok: false, error: added.error.code === "23505"
      ? `A category called "${newLabel}" already exists — pick it from the list.` : friendlyDbError(added.error).message };
  }
  const city = await db.from("event_cities").upsert({ name: v.city }, { onConflict: "name", ignoreDuplicates: true });
  if (city.error && city.error.code !== "23505") return { ok: false, error: friendlyDbError(city.error).message };

  const row = { brand: v.brand, name: v.name, edition: v.edition, event_date: v.event_date, end_date: v.end_date,
    city: v.city };
  const saved = id
    ? await db.from("events").update(row).eq("id", id).select("*").single()
    : await db.from("events").insert(row).select("*").single();
  if (saved.error) {
    if (saved.error.code === "23505") return { ok: false, error: "Fix the highlighted fields.",
      fields: { name: "An event with this name already exists in this category." } };
    return { ok: false, error: friendlyDbError(saved.error).message };
  }
  // Event types belong to the series; the form sends them only when changed.
  const rawTypes = form.get("type_ids");
  if (typeof rawTypes === "string") {
    let typeIds: string[];
    try { typeIds = JSON.parse(rawTypes); } catch { return { ok: false, error: "Invalid event types." }; }
    if (!Array.isArray(typeIds) || typeIds.some((t) => typeof t !== "string")) return { ok: false, error: "Invalid event types." };
    if (!(await isAdmin(db))) {
      return { ok: false, error: "The event was saved, but only an admin can change a series' event types." };
    }
    const cleared = await db.from("category_types").delete().eq("category_key", v.brand);
    if (cleared.error) return { ok: false, error: friendlyDbError(cleared.error).message };
    if (typeIds.length) {
      const added = await db.from("category_types").insert([...new Set(typeIds)].map((type_id) => ({ category_key: v.brand, type_id })));
      if (added.error) return { ok: false, error: friendlyDbError(added.error).message };
    }
  }
  for (const path of ["/events", "/import", "/people", "/", "/settings"]) revalidatePath(path);
  return { ok: true, event: saved.data as EventRow };
}

export async function createEvent(form: FormData) { return saveEvent(null, form); }
export async function updateEvent(id: string, form: FormData) { return saveEvent(id, form); }

// ------------------------------------------------ categories, types, cities
// Renaming and deleting change what existing events show, so they're admin
// only (RLS enforces it too). A category or city an event uses can't be
// deleted; the database refuses, and the message says why.

async function adminDb() {
  const db = await createClient();
  if (!db) return { db: null, error: NO_DB } as const;
  if (!(await isAdmin(db))) return { db: null, error: adminOnly("change event categories, types or cities") } as const;
  return { db, error: null } as const;
}

function setupDone(): ActionResult {
  for (const path of ["/settings", "/events", "/people", "/import", "/"]) revalidatePath(path);
  return { ok: true };
}

const inUse = (what: string) => `Events still use this ${what}. Move them to another ${what} first.`;

export async function addCategory(label: string): Promise<ActionResult> {
  const { db, error } = await adminDb();
  if (!db) return { ok: false, error };
  const name = label.trim().replace(/\s+/g, " ");
  const key = brandKeyOf(name);
  if (!key) return { ok: false, error: "Give the category a name." };
  const r = await db.from("event_categories").insert({ key, label: name });
  if (r.error) return { ok: false, error: r.error.code === "23505" ? `"${name}" already exists.` : friendlyDbError(r.error).message };
  return setupDone();
}

export async function renameCategory(key: string, label: string): Promise<ActionResult> {
  const { db, error } = await adminDb();
  if (!db) return { ok: false, error };
  const name = label.trim().replace(/\s+/g, " ");
  if (!name) return { ok: false, error: "A category needs a name." };
  const r = await db.from("event_categories").update({ label: name }).eq("key", key).select("key");
  if (r.error) return { ok: false, error: r.error.code === "23505" ? `"${name}" already exists.` : friendlyDbError(r.error).message };
  if (!r.data?.length) return { ok: false, error: "That category no longer exists." };
  return setupDone();
}

export async function deleteCategory(key: string): Promise<ActionResult> {
  const { db, error } = await adminDb();
  if (!db) return { ok: false, error };
  const r = await db.from("event_categories").delete().eq("key", key).select("key");
  if (r.error) return { ok: false, error: r.error.code === "23503" ? inUse("category") : friendlyDbError(r.error).message };
  if (!r.data?.length) return { ok: false, error: "That category no longer exists." };
  return setupDone();
}

/** Replaces a category's event types with exactly `typeIds`. */
export async function setCategoryTypes(key: string, typeIds: string[]): Promise<ActionResult> {
  const { db, error } = await adminDb();
  if (!db) return { ok: false, error };
  const cleared = await db.from("category_types").delete().eq("category_key", key);
  if (cleared.error) return { ok: false, error: friendlyDbError(cleared.error).message };
  if (typeIds.length) {
    const r = await db.from("category_types").insert(typeIds.map((type_id) => ({ category_key: key, type_id })));
    if (r.error) return { ok: false, error: friendlyDbError(r.error).message };
  }
  return setupDone();
}

export async function addType(name: string): Promise<ActionResult> {
  const { db, error } = await adminDb();
  if (!db) return { ok: false, error };
  const n = name.trim().replace(/\s+/g, " ");
  if (!n) return { ok: false, error: "Give the type a name." };
  const r = await db.from("event_types").insert({ name: n });
  if (r.error) return { ok: false, error: r.error.code === "23505" ? `"${n}" already exists.` : friendlyDbError(r.error).message };
  return setupDone();
}

export async function renameType(id: string, name: string): Promise<ActionResult> {
  const { db, error } = await adminDb();
  if (!db) return { ok: false, error };
  const n = name.trim().replace(/\s+/g, " ");
  if (!n) return { ok: false, error: "A type needs a name." };
  const r = await db.from("event_types").update({ name: n }).eq("id", id).select("id");
  if (r.error) return { ok: false, error: r.error.code === "23505" ? `"${n}" already exists.` : friendlyDbError(r.error).message };
  if (!r.data?.length) return { ok: false, error: "That type no longer exists." };
  return setupDone();
}

/** Removes the type from every series that carries it; series and events stay. */
export async function deleteType(id: string): Promise<ActionResult> {
  const { db, error } = await adminDb();
  if (!db) return { ok: false, error };
  const r = await db.from("event_types").delete().eq("id", id).select("id");
  if (r.error) return { ok: false, error: friendlyDbError(r.error).message };
  if (!r.data?.length) return { ok: false, error: "That type no longer exists." };
  return setupDone();
}

export async function addCity(name: string): Promise<ActionResult> {
  const { db, error } = await adminDb();
  if (!db) return { ok: false, error };
  const n = normalizeCity(name, []);
  if (!n) return { ok: false, error: "Give the city a name." };
  const r = await db.from("event_cities").insert({ name: n });
  if (r.error) return { ok: false, error: r.error.code === "23505" ? `"${n}" already exists.` : friendlyDbError(r.error).message };
  return setupDone();
}

/** Renaming a city renames it on every event that uses it (on update cascade). */
export async function renameCity(from: string, to: string): Promise<ActionResult> {
  const { db, error } = await adminDb();
  if (!db) return { ok: false, error };
  const n = normalizeCity(to, []);
  if (!n) return { ok: false, error: "A city needs a name." };
  const r = await db.from("event_cities").update({ name: n }).eq("name", from).select("name");
  if (r.error) return { ok: false, error: r.error.code === "23505" ? `"${n}" already exists.` : friendlyDbError(r.error).message };
  if (!r.data?.length) return { ok: false, error: "That city no longer exists." };
  return setupDone();
}

export async function deleteCity(name: string): Promise<ActionResult> {
  const { db, error } = await adminDb();
  if (!db) return { ok: false, error };
  const r = await db.from("event_cities").delete().eq("name", name).select("name");
  if (r.error) return { ok: false, error: r.error.code === "23503" ? inUse("city") : friendlyDbError(r.error).message };
  if (!r.data?.length) return { ok: false, error: "That city no longer exists." };
  return setupDone();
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
