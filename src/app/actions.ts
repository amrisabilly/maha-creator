"use server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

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
