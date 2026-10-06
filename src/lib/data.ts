// Database reads are scoped at the source; fixture data is used only in demo mode.
import fixtures from "./fixtures.json" with { type: "json" };
import { createClient } from "./supabase/server.ts";
import { hasDatabase } from "./supabase/config.ts";
import { filterPeople } from "./filter.ts";
import { latestTierByPerson } from "./campaign.ts";
import { summarizeAudience, type AudienceSummary } from "./audience.ts";
import { getEventAudience } from "./event-audience.ts";
import { readPages } from "./read-pages.ts";
import { analyzeEvent, type EventAnalysis } from "./event-analysis.ts";
import { analyzeSeries } from "./series-analysis.ts";
import { salesPace } from "./sales-pace.ts";
import { BRAND_LABEL, brandLabel, type EventRow, type EventSetup, type Filters, type OrderRow, type Person, type Template, type TicketRow, type TierRow } from "./types.ts";

export const isDemo = !hasDatabase;
type Fixtures = { events: EventRow[]; tiers: TierRow[]; people: Person[];
  orders: OrderRow[]; tickets: TicketRow[]; templates: Template[] };
const demo = fixtures as unknown as Fixtures;
type Db = NonNullable<Awaited<ReturnType<typeof createClient>>>;


export async function selectAll<T>(db: Db, table: string, orderBy: string): Promise<T[]> {
  return readPages<T>((from,to) => db.from(table).select("*").order(orderBy).range(from,to));
}

function demoPeople() {
  const tierOf = latestTierByPerson(demo.orders.filter((o)=>o.status === "aktif"),demo.tickets,demo.tiers);
  // Gate scans, as people_directory derives them: per event, did any ticket they hold get scanned?
  const eventOf = new Map(demo.orders.filter((o)=>o.status === "aktif").map((o)=>[o.id,o.event_id]));
  const scannedEvents = new Set(demo.tickets.filter((t)=>t.checked_in_at).map((t)=>eventOf.get(t.order_id)));
  const held = new Map<string, Map<string, boolean>>();
  for (const t of demo.tickets) {
    const ev = eventOf.get(t.order_id);
    if (!t.holder_person_id || !ev) continue;
    const mine = held.get(t.holder_person_id) ?? held.set(t.holder_person_id, new Map()).get(t.holder_person_id)!;
    mine.set(ev, (mine.get(ev) ?? false) || !!t.checked_in_at);
  }
  return demo.people.map((p) => {
    const mine = [...(held.get(p.id) ?? [])];
    return { ...p,
      event_ids: [...new Set(demo.orders.filter((o)=>o.person_id === p.id && o.status === "aktif").map((o)=>o.event_id))],
      latest_tier_name: tierOf.get(p.id) ?? null,
      attended_event_ids: mine.filter(([, came]) => came).map(([ev]) => ev),
      no_show_event_ids: mine.filter(([ev, came]) => !came && scannedEvents.has(ev)).map(([ev]) => ev) };
  });
}

export async function getPeople(filters: Filters = {}): Promise<Person[]> {
  const db = await createClient();
  if (!db) return filterPeople(demoPeople(), filters);
  return readPages<Person>((from,to) => db.rpc(filters.eventMatch === "all" ? "search_people_all_events" : "search_people", { filters }).order("id").range(from,to));
}

export async function getPeoplePage(filters: Filters = {}, page = 0, size = 100): Promise<Person[]> {
  if (!Number.isInteger(page) || page < 0 || !Number.isInteger(size) || size < 1 || size > 200) throw new Error("Invalid page");
  const db = await createClient();
  if (!db) return filterPeople(demoPeople(), filters).slice(page * size,(page + 1) * size);
  const { data,error } = await db.rpc(filters.eventMatch === "all" ? "search_people_all_events" : "search_people",{ filters }).order("id").range(page * size,(page + 1) * size - 1);
  if (error) throw error;
  return (data ?? []) as Person[];
}

export async function getAudienceSummary(filters: Filters = {}): Promise<AudienceSummary> {
  const db = await createClient();
  if (!db) return summarizeAudience(demoPeople(),filters,demo.events.map((e)=>e.id));
  const { data,error } = await db.rpc(filters.eventMatch === "all" ? "audience_summary_all_events" : "audience_summary",{ filters });
  if (error) throw error;
  return data as AudienceSummary;
}

export async function getPerson(id: string) {
  const db = await createClient();
  let person: Person | null, orders: OrderRow[], events: EventRow[], tiers: TierRow[], tickets: TicketRow[];
  if (!db) {
    person = demoPeople().find((p)=>p.id === id) ?? null;
    orders = demo.orders.filter((o)=>o.person_id === id);
    events = demo.events; tiers = demo.tiers; tickets = demo.tickets;
  } else {
    const found = await db.from("people_directory").select("*").eq("id",id).maybeSingle();
    if (found.error) throw found.error;
    person = found.data as Person | null;
    if (!person) return null;
    orders = await readPages<OrderRow>((from,to)=>db.from("orders")
      .select("id,artatix_order_id,person_id,event_id,purchased_at,channel,status").eq("person_id",id).order("id").range(from,to));
    const eventIds = [...new Set(orders.map((o)=>o.event_id))];
    events = []; tiers = []; tickets = [];
    for (let from = 0; from < eventIds.length; from += 200) {
      const ids = eventIds.slice(from,from + 200);
      events.push(...await readPages<EventRow>((a,b)=>db.from("events").select("*").in("id",ids).order("id").range(a,b)));
      tiers.push(...await readPages<TierRow>((a,b)=>db.from("ticket_tiers").select("*").in("event_id",ids).order("id").range(a,b)));
    }
    for (let from = 0; from < orders.length; from += 200) {
      const ids = orders.slice(from,from + 200).map((o)=>o.id);
      tickets.push(...await readPages<TicketRow>((a,b)=>db.from("tickets").select("*").in("order_id",ids).order("ticket_code").range(a,b)));
    }
  }
  if (!person) return null;
  // Tickets they hold on someone else's order: companions have only these.
  const held: { event: EventRow | null; tier: TierRow | null; order: OrderRow; buyer: string | null }[] = [];
  if (db) {
    const own = new Set(orders.map((o)=>o.id));
    const rows = await readPages<{ tier_id: string | null; orders: OrderRow }>((a,b)=>db.from("tickets")
      .select("tier_id,orders!inner(id,artatix_order_id,person_id,event_id,purchased_at,channel,status)")
      .eq("holder_person_id",id).order("ticket_code").range(a,b));
    const others = rows.filter((r)=>!own.has(r.orders.id));
    if (others.length) {
      const evIds = [...new Set(others.map((r)=>r.orders.event_id))];
      const buyerIds = [...new Set(others.map((r)=>r.orders.person_id))];
      const [evs, trs, buyers] = await Promise.all([
        db.from("events").select("*").in("id",evIds),
        db.from("ticket_tiers").select("*").in("event_id",evIds),
        db.from("people").select("id,full_name").in("id",buyerIds.slice(0,200)),
      ]);
      for (const r of [evs,trs,buyers]) if (r.error) throw r.error;
      for (const r of others) held.push({ order:r.orders,
        event:(evs.data as EventRow[]).find((e)=>e.id === r.orders.event_id) ?? null,
        tier:(trs.data as TierRow[]).find((t)=>t.id === r.tier_id) ?? null,
        buyer:buyers.data?.find((b)=>b.id === r.orders.person_id)?.full_name ?? null });
    }
  }
  const mine = [...orders].sort((a,b)=>Date.parse(b.purchased_at)-Date.parse(a.purchased_at));
  const history = mine.map((o)=>{
    const ts = tickets.filter((t)=>t.order_id === o.id);
    return { order:o,event:events.find((e)=>e.id === o.event_id) ?? null,
      tier:tiers.find((t)=>t.id === ts[0]?.tier_id) ?? null,quantity:ts.length };
  });
  return { person,history,held };
}

export async function getEvents(): Promise<EventRow[]> {
  const db = await createClient();
  if (!db) return demo.events;
  return readPages<EventRow>((from,to)=>db.from("events").select("*").order("event_date",{ascending:false}).order("id").range(from,to));
}
export async function getTiers(): Promise<TierRow[]> {
  const db = await createClient();
  if (!db) return demo.tiers;
  return readPages<TierRow>((from,to)=>db.from("ticket_tiers").select("*").order("id").range(from,to));
}
export async function getOrders(): Promise<OrderRow[]> {
  const db = await createClient();
  if (!db) return demo.orders;
  return selectAll<OrderRow>(db,"orders","id");
}
export async function getTickets(): Promise<TicketRow[]> {
  const db = await createClient();
  if (!db) return demo.tickets;
  return selectAll<TicketRow>(db,"tickets","ticket_code");
}
export async function getTemplates(): Promise<Template[]> {
  const db = await createClient();
  if (!db) return demo.templates;
  return selectAll<Template>(db,"campaign_templates","id");
}
export async function getPricingStatus() {
  const db = await createClient();
  if (db) {
    const { data,error } = await db.from("pricing_status").select("*").single();
    if (error) throw error;
    return { ...data,complete:data.tiers_total > 0 && data.tiers_unpriced === 0 } as
      { tiers_total:number;tiers_priced:number;tiers_unpriced:number;complete:boolean };
  }
  const sold = new Set(demo.orders.map((o)=>o.event_id));
  const tiers = demo.tiers.filter((t)=>sold.has(t.event_id));
  const priced = tiers.filter((t)=>t.price_idr != null).length;
  return { tiers_total:tiers.length,tiers_priced:priced,tiers_unpriced:tiers.length-priced,
    complete:tiers.length > 0 && tiers.length === priced };
}
/** One event with everything its analysis page needs, or null if it doesn't exist. */
export async function getEventAnalysis(id: string): Promise<{ event: EventRow; analysis: EventAnalysis } | null> {
  const db = await createClient();
  const events = await getEvents();
  const event = events.find((e) => e.id === id);
  if (!event) return null;
  if (!db) {
    const buyers = filterPeople(demoPeople(), { events: [id] });
    const orders = demo.orders.filter((o) => o.event_id === id);
    const ids = new Set(orders.map((o) => o.id));
    return { event, analysis: analyzeEvent({ event, events, orders, buyers, sessions: [],
      tickets: demo.tickets.filter((t) => ids.has(t.order_id)), tiers: demo.tiers.filter((t) => t.event_id === id) }) };
  }
  const [orders, tickets, tiers, sessions, buyers] = await Promise.all([
    readPages<OrderRow>((from,to)=>db.from("orders")
      .select("id,artatix_order_id,person_id,event_id,purchased_at,channel,status").eq("event_id",id).order("id").range(from,to)),
    readPages<TicketRow>((from,to)=>db.from("tickets")
      .select("ticket_code,order_id,tier_id,session_id,merch_size,holder_person_id,checked_in_at,orders!inner(event_id)")
      .eq("orders.event_id",id).order("ticket_code").range(from,to)),
    readPages<TierRow>((from,to)=>db.from("ticket_tiers").select("*").eq("event_id",id).order("id").range(from,to)),
    readPages<{ id: string; name: string }>((from,to)=>db.from("event_sessions").select("id,name").eq("event_id",id).order("id").range(from,to)),
    getEventAudience(db, id),
  ]);
  return { event, analysis: analyzeEvent({ event, events, orders, tickets, tiers, sessions, buyers }) };
}

export async function getEventTotals() {
  const db = await createClient();
  if (db) return selectAll<{event_id:string;buyers:number;tickets:number;revenue:number;first_sale:string|null;last_sale:string|null}>(db,"event_totals","event_id");
  return demo.events.map((e)=>{
    const orders = demo.orders.filter((o)=>o.event_id === e.id && o.status === "aktif");
    const ids = new Set(orders.map((o)=>o.id));
    const tickets = demo.tickets.filter((t)=>ids.has(t.order_id));
    const times = orders.map((o)=>o.purchased_at).sort();
    return { event_id:e.id,buyers:new Set(orders.map((o)=>o.person_id)).size,tickets:tickets.length,
      first_sale:times[0]?.slice(0,10) ?? null,last_sale:times.at(-1)?.slice(0,10) ?? null,
      revenue:tickets.reduce((n,t)=>n+(demo.tiers.find((tier)=>tier.id === t.tier_id)?.price_idr ?? 0),0) };
  });
}

export type DataHealth = {
  people: number;
  unpricedTiers: { eventId: string; event: string; tiers: number; tickets: number }[];
  unlinkedPeople: number;
  unlinkedFiles: string[];
  needsReview: number;
  eventsMissingCity: { eventId: string; event: string }[];
  eventsWithoutSales: { eventId: string; event: string }[];
  /** Events with orders dated after their last day — usually the sales-open date entered as the event date. */
  soldAfterEvent: { eventId: string; event: string; lastDay: string; orders: number; after: number; lastSale: string }[];
  noDemographics: number;
};

/** What currently makes a figure incomplete. Demo data is generated whole, so it only has pricing gaps. */
export async function getDataHealth(): Promise<DataHealth> {
  const db = await createClient();
  if (db) {
    const { data, error } = await db.rpc("data_health");
    if (error) throw error;
    return data as DataHealth;
  }
  const unpriced = demo.events.map((e) => {
    const tiers = demo.tiers.filter((t) => t.event_id === e.id && t.price_idr == null);
    const ids = new Set(tiers.map((t) => t.id));
    return { eventId: e.id, event: e.name, tiers: tiers.length, tickets: demo.tickets.filter((t) => t.tier_id && ids.has(t.tier_id)).length };
  }).filter((x) => x.tickets > 0);
  return { people: demo.people.length, unpricedTiers: unpriced, unlinkedPeople: 0, unlinkedFiles: [], needsReview: 0,
    eventsMissingCity: [], eventsWithoutSales: [], soldAfterEvent: [], noDemographics: demo.people.filter((p) => !p.dob).length };
}

/** Categories (series), event types and cities, with how many events use each. */
export async function getEventSetup(): Promise<EventSetup> {
  const db = await createClient();
  if (!db) {
    const count = (pred: (e: EventRow) => boolean) => demo.events.filter(pred).length;
    const keys = [...new Set([...Object.keys(BRAND_LABEL), ...demo.events.map((e) => e.brand)])];
    return {
      categories: keys.map((key) => ({ key, label: brandLabel(key), typeIds: [], events: count((e) => e.brand === key) })),
      types: [],
      cities: [...new Set(demo.events.map((e) => e.city).filter((c): c is string => !!c))].sort()
        .map((name) => ({ name, events: count((e) => e.city === name) })),
    };
  }
  const [cats, types, links, cities, events] = await Promise.all([
    db.from("event_categories").select("key,label").order("label"),
    db.from("event_types").select("id,name").order("name"),
    db.from("category_types").select("category_key,type_id"),
    db.from("event_cities").select("name").order("name"),
    db.from("events").select("brand,city"),
  ]);
  for (const r of [cats, types, links, cities, events]) if (r.error) throw r.error;
  const ev = events.data ?? [], ln = links.data ?? [];
  return {
    categories: (cats.data ?? []).map((c) => ({ key: c.key, label: c.label,
      typeIds: ln.filter((l) => l.category_key === c.key).map((l) => l.type_id),
      events: ev.filter((e) => e.brand === c.key).length })),
    types: (types.data ?? []).map((t) => ({ id: t.id, name: t.name,
      categories: ln.filter((l) => l.type_id === t.id).length })),
    cities: (cities.data ?? []).map((c) => ({ name: c.name, events: ev.filter((e) => e.city === c.name).length })),
  };
}

/** Category key → label as set in Settings, for display. */
export const categoryLabels = (setup: EventSetup) => Object.fromEntries(setup.categories.map((c) => [c.key, c.label]));

/** One series (category) across its editions, or null if no such series exists. */
export async function getSeriesAnalysis(key: string) {
  const [events, setup, totals, health] = await Promise.all([getEvents(), getEventSetup(), getEventTotals(), getDataHealth()]);
  const editions = events.filter((e) => e.brand === key);
  const category = setup.categories.find((c) => c.key === key);
  if (!category && !editions.length) return null;
  const [people, daily, sizes] = await Promise.all([
    editions.length ? getPeople({ events: editions.map((e) => e.id) }) : Promise.resolve([] as Person[]),
    getDailySales(editions.map((e) => e.id)), getSeriesAudienceSizes(),
  ]);
  const typeName = new Map(setup.types.map((t) => [t.id, t.name]));
  // For each other series: our people who never went there, and theirs who never came here.
  const crossPromo = Object.entries(sizes).filter(([brand, n]) => brand !== key && n > 0).map(([brand, theirs]) => {
    const shared = people.filter((p) => p.brands.includes(brand)).length;
    return { brand, label: setup.categories.find((c) => c.key === brand)?.label ?? brandLabel(brand),
      shared, oursNotTheirs: people.length - shared, theirsNotOurs: Math.max(0, theirs - shared) };
  }).sort((a, b) => b.theirsNotOurs + b.oursNotTheirs - (a.theirsNotOurs + a.oursNotTheirs));
  return {
    pace: salesPace(editions, daily),
    crossPromo,
    key,
    label: category?.label ?? brandLabel(key),
    types: (category?.typeIds ?? []).map((id) => typeName.get(id)).filter((n): n is string => !!n),
    analysis: analyzeSeries({
      editions, totals, people,
      unpricedTickets: Object.fromEntries(health.unpricedTiers.map((u) => [u.eventId, u.tickets])),
    }),
  };
}

/** Campaigns that actually went out (not dry runs), newest first — for the "received campaign" filter. */
export async function getSentCampaigns(): Promise<{ id: string; name: string; sent_at: string | null }[]> {
  const db = await createClient();
  if (!db) return [];
  const { data, error } = await db.from("campaigns").select("id,name,sent_at")
    .eq("dry_run", false).not("sent_at", "is", null).order("sent_at", { ascending: false }).limit(50);
  if (error) throw error;
  return data ?? [];
}

export type DailySales = { event_id: string; day: string; tickets: number; revenue: number };

/** Tickets sold per day (Jakarta time) for these events. */
export async function getDailySales(eventIds: string[]): Promise<DailySales[]> {
  if (!eventIds.length) return [];
  const db = await createClient();
  if (!db) {
    const out = new Map<string, DailySales>();
    for (const o of demo.orders.filter((o) => o.status === "aktif" && eventIds.includes(o.event_id))) {
      const day = new Date(Date.parse(o.purchased_at) + 7 * 3_600_000).toISOString().slice(0, 10);
      const key = `${o.event_id}|${day}`;
      const tickets = demo.tickets.filter((t) => t.order_id === o.id);
      const row = out.get(key) ?? { event_id: o.event_id, day, tickets: 0, revenue: 0 };
      row.tickets += tickets.length;
      row.revenue += tickets.reduce((n, t) => n + (demo.tiers.find((x) => x.id === t.tier_id)?.price_idr ?? 0), 0);
      out.set(key, row);
    }
    return [...out.values()];
  }
  return readPages<DailySales>((from, to) => db.from("event_daily_sales").select("*")
    .in("event_id", eventIds).order("event_id").order("day").range(from, to));
}

/** People per series (buyers and ticket holders, each counted once). */
export async function getSeriesAudienceSizes(): Promise<Record<string, number>> {
  const db = await createClient();
  if (!db) {
    const out: Record<string, number> = {};
    for (const p of demoPeople()) for (const b of new Set(p.brands)) out[b] = (out[b] ?? 0) + 1;
    return out;
  }
  const { data, error } = await db.from("series_audience").select("brand,people");
  if (error) throw error;
  return Object.fromEntries((data ?? []).map((r) => [r.brand, r.people]));
}

export type CampaignResult = { campaign_id: string; reached: number; converted: number; orders: number; tickets: number; revenue: number };

/** Who bought within `windowDays` after each campaign reached them. */
export async function getCampaignResults(windowDays = 14): Promise<Map<string, CampaignResult>> {
  const db = await createClient();
  if (!db) return new Map();
  const { data, error } = await db.rpc("campaign_results", { window_days: windowDays });
  if (error) throw error;
  return new Map(((data ?? []) as CampaignResult[]).map((r) => [r.campaign_id, { ...r, revenue: Number(r.revenue) }]));
}
