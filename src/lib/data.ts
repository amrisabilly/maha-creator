// The single read path for every screen.
//
// With a database configured it queries the views from
// supabase/migrations/0003_views.sql. Without one it serves the generated demo
// dataset, so the UI is reviewable before the project is provisioned.
import fixtures from "./fixtures.json" with { type: "json" };
import { createClient } from "./supabase/server.ts";
import { hasDatabase } from "./supabase/config.ts";
import type {
  EventRow, OrderRow, Person, Template, TicketRow, TierRow,
} from "./types.ts";

export const isDemo = !hasDatabase;

type Fixtures = {
  generated_at: string;
  events: EventRow[];
  tiers: (TierRow & { tier_total: number })[];
  people: Person[];
  orders: OrderRow[];
  tickets: TicketRow[];
  templates: Template[];
};

const demo = fixtures as unknown as Fixtures;

type Db = NonNullable<Awaited<ReturnType<typeof createClient>>>;

/**
 * Supabase returns at most 1000 rows per request and truncates silently, so
 * every unbounded read pages through with a stable order.
 */
export async function selectAll<T>(db: Db, table: string, orderBy: string): Promise<T[]> {
  const PAGE = 1000;
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db.from(table).select("*")
      .order(orderBy).range(from, from + PAGE - 1);
    if (error) throw error;
    out.push(...(data as T[]));
    if (data.length < PAGE) return out;
  }
}

/** person_id -> the events they bought into, for the per-event audience filters. */
function eventIdsByPerson(orders: { person_id: string; event_id: string }[]) {
  const m = new Map<string, string[]>();
  for (const o of orders) {
    const list = m.get(o.person_id) ?? [];
    if (!list.includes(o.event_id)) list.push(o.event_id);
    m.set(o.person_id, list);
  }
  return m;
}

export async function getPeople(): Promise<Person[]> {
  const db = await createClient();
  if (!db) {
    const byPerson = eventIdsByPerson(demo.orders);
    return demo.people.map((p) => ({ ...p, event_ids: byPerson.get(p.id) ?? [] }));
  }

  // people_enriched carries age/age_band/region names; the other two are joined
  // on person_id. All three are security_invoker views, so RLS still applies.
  type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const [people, segments, scores, stats, orders] = await Promise.all([
    selectAll<Row>(db, "people_enriched", "id"),
    selectAll<Row>(db, "person_segments", "person_id"),
    selectAll<Row>(db, "buying_power_banded", "person_id"),
    // Order facts — spend, order/event counts, first and last purchase. These
    // live only in person_stats: without this join every one of them is
    // undefined on a live person, while the demo fixtures supply them.
    selectAll<Row>(db, "person_stats", "person_id"),
    selectAll<Row>(db, "orders", "id"),
  ]);

  const segById = new Map(segments.map((s) => [s.person_id, s]));
  const bpById = new Map(scores.map((s) => [s.person_id, s]));
  const statsById = new Map(stats.map((s) => [s.person_id, s]));
  const eventsById = eventIdsByPerson(orders as { person_id: string; event_id: string }[]);

  return people.map((p) => {
    const s = segById.get(p.id) ?? {};
    const bp = bpById.get(p.id) ?? {};
    const st = statsById.get(p.id) ?? {};
    return {
      ...p,
      ...st,
      order_count: st.order_count ?? 0,
      event_count: st.event_count ?? 0,
      brand_count: st.brand_count ?? 0,
      total_price_idr: st.total_price_idr ?? 0,
      event_ids: eventsById.get(p.id) ?? [],
      brands: s.brands ?? [],
      score: bp.score ?? null,
      band: bp.band ?? null,
      components: {
        monetary_pct: bp.monetary_pct ?? null,
        tier_pct: bp.tier_pct ?? 0,
        frequency_pct: bp.frequency_pct ?? 0,
        recency_decay: bp.recency_decay ?? 0,
        lead_pct: bp.lead_pct ?? 0,
      },
      segments: s,
    } as Person;
  });
}

export async function getPerson(id: string) {
  const people = await getPeople();
  const person = people.find((p) => p.id === id) ?? null;
  if (!person) return null;

  const [events, tiers, orders, tickets] = await Promise.all([
    getEvents(), getTiers(), getOrders(), getTickets(),
  ]);
  const mine = orders.filter((o) => o.person_id === id)
    .sort((a, b) => Date.parse(b.purchased_at) - Date.parse(a.purchased_at));

  const history = mine.map((o) => {
    const ts = tickets.filter((t) => t.order_id === o.id);
    const tier = tiers.find((t) => t.id === ts[0]?.tier_id) ?? null;
    return {
      order: o,
      event: events.find((e) => e.id === o.event_id) ?? null,
      tier,
      quantity: ts.length,
    };
  });

  return { person, history };
}

export async function getEvents(): Promise<EventRow[]> {
  const db = await createClient();
  if (!db) return demo.events;
  const { data, error } = await db.from("events").select("*").order("event_date", { ascending: false });
  if (error) throw error;
  return data as EventRow[];
}

export async function getTiers(): Promise<TierRow[]> {
  const db = await createClient();
  if (!db) return demo.tiers;
  const { data, error } = await db.from("ticket_tiers").select("*").order("rank");
  if (error) throw error;
  return data as TierRow[];
}

export async function getOrders(): Promise<OrderRow[]> {
  const db = await createClient();
  if (!db) return demo.orders;
  return selectAll<OrderRow>(db, "orders", "id");
}

export async function getTickets(): Promise<TicketRow[]> {
  const db = await createClient();
  if (!db) return demo.tickets;
  return selectAll<TicketRow>(db, "tickets", "ticket_code");
}

export async function getTemplates(): Promise<Template[]> {
  const db = await createClient();
  if (!db) return demo.templates;
  const { data, error } = await db.from("campaign_templates").select("*");
  if (error) throw error;
  return data as Template[];
}

/**
 * Buying power is meaningless until every tier of every event with orders has a
 * price (PRD §8.3). The score UI blocks on this.
 */
export async function getPricingStatus() {
  const [tiers, orders] = await Promise.all([getTiers(), getOrders()]);
  const soldEvents = new Set(orders.map((o) => o.event_id));
  const relevant = tiers.filter((t) => soldEvents.has(t.event_id));
  const priced = relevant.filter((t) => t.price_idr != null).length;
  return {
    tiers_total: relevant.length,
    tiers_priced: priced,
    tiers_unpriced: relevant.length - priced,
    complete: relevant.length > 0 && priced === relevant.length,
  };
}
