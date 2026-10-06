import type { SupabaseClient } from "@supabase/supabase-js";
import { readPages } from "./read-pages.ts";
import type { Person } from "./types.ts";

/** Analysis needs demographics and event membership, not scoring or segments. */
export type EventAudiencePerson = Pick<Person,
  "id" | "phone_e164" | "email" | "age_band" | "gender" | "province_code" | "province_name"
> & { event_ids: string[] };
export type EventMembership = { person_id: string; event_id: string };

/** Include buyers and ticket holders, deduplicating people and their events. */
export function eventAudienceMemberships(eventId: string, memberships: EventMembership[]) {
  const eventsByPerson = new Map<string, Set<string>>();
  for (const row of memberships) {
    let events = eventsByPerson.get(row.person_id);
    if (!events) eventsByPerson.set(row.person_id, events = new Set());
    events.add(row.event_id);
  }
  return new Map([...eventsByPerson].filter(([, events]) => events.has(eventId)));
}

/** Read only the facts used by analysis, avoiding the expensive CRM directory RPC.
 * Membership across events is needed for returning/overlap counts. Demographics
 * are fetched only for this event's people, in URL-safe batches with bounded concurrency.
 */
export async function getEventAudience(db: SupabaseClient, eventId: string): Promise<EventAudiencePerson[]> {
  const [orders, holders] = await Promise.all([
    readPages<EventMembership>((from, to) => db.from("orders")
      .select("person_id,event_id").eq("status", "aktif").order("id").range(from, to)),
    readPages<{ holder_person_id: string; orders: { event_id: string } }>((from, to) => db.from("tickets")
      .select("holder_person_id,orders!inner(event_id)").not("holder_person_id", "is", null)
      .eq("orders.status", "aktif").order("ticket_code").range(from, to)),
  ]);
  const memberships = eventAudienceMemberships(eventId, [
    ...orders, ...holders.map((t) => ({ person_id: t.holder_person_id, event_id: t.orders.event_id })),
  ]);
  const ids = [...memberships.keys()];
  const people: EventAudiencePerson[] = [];
  for (let from = 0; from < ids.length; from += 400) {
    const batches = [];
    for (let offset = from; offset < Math.min(from + 400, ids.length); offset += 100) {
      batches.push(db.from("people_enriched")
        .select("id,phone_e164,email,age_band,gender,province_code,province_name")
        .in("id", ids.slice(offset, offset + 100)).order("id").limit(100));
    }
    for (const result of await Promise.all(batches)) {
      if (result.error) throw result.error;
      for (const p of result.data ?? []) people.push({
        ...p, event_ids: [...memberships.get(p.id)!],
      } as EventAudiencePerson);
    }
  }
  return people;
}

