// One event, analysed from its own orders and buyers. Pure, so the demo
// fixtures and the database produce the same figures.
import type { EventAudiencePerson } from "./event-audience.ts";
import { AGE_BANDS, type AgeBand, type EventRow, type OrderRow, type TicketRow, type TierRow } from "./types.ts";

export type EventAnalysisInput = {
  event: EventRow;
  /** Every event, to name and date the ones this audience also bought into. */
  events: EventRow[];
  /** This event's orders, cancelled ones included. */
  orders: OrderRow[];
  tickets: TicketRow[];
  tiers: TierRow[];
  sessions: { id: string; name: string }[];
  /** This event's audience: people with an active order, plus companions holding one of its tickets. */
  buyers: EventAudiencePerson[];
};

/** How far ahead of the event a ticket was bought. Ordered earliest first. */
export const LEAD_BUCKETS = [
  ["60+ days", 60], ["30–59 days", 30], ["14–29 days", 14], ["7–13 days", 7], ["1–6 days", 1], ["Event day or later", -Infinity],
] as const;

const DAY = 86_400_000;

export function analyzeEvent(input: EventAnalysisInput) {
  const { event, events, tiers, sessions, buyers } = input;
  const active = input.orders.filter((o) => o.status === "aktif");
  const activeIds = new Set(active.map((o) => o.id));
  const tickets = input.tickets.filter((t) => activeIds.has(t.order_id));
  const orderOf = new Map(active.map((o) => [o.id, o]));
  const tierOf = new Map(tiers.map((t) => [t.id, t]));

  // ---- revenue: only priced tiers count, and the gap is reported, not hidden
  let revenue = 0;
  let unpricedTickets = 0;
  for (const t of tickets) {
    const price = t.tier_id ? tierOf.get(t.tier_id)?.price_idr : null;
    if (price == null) unpricedTickets++;
    else revenue += price;
  }

  const byTier = tiers.map((tier) => {
    const mine = tickets.filter((t) => t.tier_id === tier.id);
    const people = new Set(mine.map((t) => orderOf.get(t.order_id)?.person_id));
    const sold = mine.map((t) => orderOf.get(t.order_id)?.purchased_at).filter((d): d is string => !!d).sort();
    const tierRevenue = tier.price_idr == null ? null : tier.price_idr * mine.length;
    return {
      id: tier.id, name: tier.display_name, rawLabel: tier.raw_label, price: tier.price_idr, rank: tier.rank,
      tickets: mine.length, buyers: people.size,
      revenue: tierRevenue,
      /** Share of the event's priced revenue. */
      revenueShare: tierRevenue == null || !revenue ? null : tierRevenue / revenue,
      free: tier.price_idr === 0,
      // How long it was on sale, read from its first and last sale.
      firstSale: sold[0]?.slice(0, 10) ?? null,
      lastSale: sold.at(-1)?.slice(0, 10) ?? null,
      daysOnSale: sold.length ? Math.floor((Date.parse(sold.at(-1)!) - Date.parse(sold[0])) / DAY) + 1 : 0,
      scanned: mine.filter((t) => t.checked_in_at).length,
    };
  }).filter((t) => t.tickets > 0).sort((a, b) => b.tickets - a.tickets || a.name.localeCompare(b.name));

  const sessionName = new Map(sessions.map((s) => [s.id, s.name]));
  const bySession = countBy(tickets, (t) => (t.session_id && sessionName.get(t.session_id)) || null);

  // ---- when people bought
  // An event with no date yet is measured against its last sale, which is
  // what its first import sets the date to.
  const lastSale = active.reduce((m, o) => (o.purchased_at > m ? o.purchased_at : m), "");
  const eventDay = event.event_date ? Date.parse(`${event.event_date}T00:00:00Z`)
    : lastSale ? Date.parse(`${lastSale.slice(0, 10)}T00:00:00Z`) : 0;
  const lead = LEAD_BUCKETS.map(([label]) => ({ label, tickets: 0 }));
  for (const t of tickets) {
    const o = orderOf.get(t.order_id);
    if (!o) continue;
    const days = Math.floor((eventDay - Date.parse(o.purchased_at)) / DAY);
    lead[LEAD_BUCKETS.findIndex(([, min]) => days >= min)].tickets++;
  }

  const weekly = weeklyTickets(tickets.map((t) => orderOf.get(t.order_id)?.purchased_at).filter((d): d is string => !!d));

  // ---- who came
  const earlier = new Set(events.filter((e) => e.id !== event.id && e.event_date && event.event_date
    && e.event_date < event.event_date).map((e) => e.id));
  const returning = buyers.filter((p) => p.event_ids.some((id) => earlier.has(id))).length;
  const overlap = events
    .filter((e) => e.id !== event.id)
    .map((e) => ({ id: e.id, name: e.name, date: e.event_date, buyers: buyers.filter((p) => p.event_ids.includes(e.id)).length }))
    .filter((e) => e.buyers > 0)
    .sort((a, b) => b.buyers - a.buyers);

  // ---- who was scanned at the gate (only when this event scanned tickets)
  const scannedTickets = tickets.filter((t) => t.checked_in_at);
  const holders = new Set(tickets.map((t) => t.holder_person_id).filter((id): id is string => !!id));
  const holdersScanned = new Set(scannedTickets.map((t) => t.holder_person_id).filter((id): id is string => !!id));
  const attendance = scannedTickets.length ? {
    scanned: scannedTickets.length,
    rate: scannedTickets.length / tickets.length,
    byHour: scansByHour(scannedTickets.map((t) => t.checked_in_at!)),
    byTier: byTier.filter((t) => !t.free).map((t) => ({ label: t.name, tickets: t.tickets, scanned: t.scanned }))
      .sort((a, b) => a.scanned / a.tickets - b.scanned / b.tickets),
    byChannel: [...countBy(tickets, (t) => orderOf.get(t.order_id)?.channel ?? null)].map(({ label, count }) => ({
      label, tickets: count,
      scanned: scannedTickets.filter((t) => (orderOf.get(t.order_id)?.channel ?? "Unknown") === label).length,
    })),
    free: { tickets: byTier.filter((t) => t.free).reduce((n, t) => n + t.tickets, 0),
            scanned: byTier.filter((t) => t.free).reduce((n, t) => n + t.scanned, 0) },
  } : null;

  const ages = new Map<AgeBand, number>(AGE_BANDS.map((b) => [b, 0]));
  for (const p of buyers) if (p.age_band) ages.set(p.age_band, (ages.get(p.age_band) ?? 0) + 1);

  return {
    totals: {
      // Placed an order; the audience below also counts companions on group orders.
      buyers: new Set(active.map((o) => o.person_id)).size,
      audience: buyers.length,
      orders: active.length,
      cancelledOrders: input.orders.length - active.length,
      tickets: tickets.length,
      revenue,
      unpricedTickets,
      freeTickets: byTier.filter((t) => t.free).reduce((n, t) => n + t.tickets, 0),
      ticketsPerOrder: active.length ? tickets.length / active.length : 0,
      // The ticket sales period, read from the orders themselves.
      firstSale: active.reduce((m, o) => (!m || o.purchased_at < m ? o.purchased_at : m), "").slice(0, 10) || null,
      lastSale: lastSale.slice(0, 10) || null,
    },
    tiers: byTier,
    attendance,
    sessions: bySession,
    lead,
    weekly,
    channels: countBy(active, (o) => o.channel ?? null),
    audience: {
      newBuyers: buyers.length - returning,
      returning,
      overlap,
      ages: AGE_BANDS.map((b) => ({ label: b, people: ages.get(b) ?? 0 })),
      noAge: buyers.filter((p) => !p.age_band).length,
      genders: countBy(buyers, (p) => p.gender),
      provinces: countBy(buyers, (p) => p.province_name ?? p.province_code).filter((r) => r.label !== "Unknown").slice(0, 8),
      noRegion: buyers.filter((p) => !p.province_code && !p.province_name).length,
      // Ticket holders with a scanned ticket, and those whose tickets weren't scanned.
      attended: attendance ? holdersScanned.size : 0,
      notScanned: attendance ? holders.size - holdersScanned.size : 0,
      reachableWa: buyers.filter((p) => !!p.phone_e164).length,
      reachableEmail: buyers.filter((p) => !!p.email).length,
    },
  };
}

export type EventAnalysis = ReturnType<typeof analyzeEvent>;

/** Counts per key, largest first; a null key is reported last as "Unknown". */
function countBy<T>(rows: T[], key: (row: T) => string | null): { label: string; count: number }[] {
  const counts = new Map<string | null, number>();
  for (const r of rows) counts.set(key(r), (counts.get(key(r)) ?? 0) + 1);
  return [...counts]
    .sort(([a, x], [b, y]) => (a === null ? 1 : b === null ? -1 : y - x || a.localeCompare(b)))
    .map(([label, count]) => ({ label: label ?? "Unknown", count }));
}

/** Tickets per week (weeks start Monday, UTC), with empty weeks kept so gaps show. */
export function weeklyTickets(purchasedAt: string[]): { week: string; tickets: number }[] {
  if (!purchasedAt.length) return [];
  const monday = (iso: string) => {
    const d = new Date(iso);
    const day = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
    return day - ((new Date(day).getUTCDay() + 6) % 7) * DAY;
  };
  const counts = new Map<number, number>();
  for (const iso of purchasedAt) counts.set(monday(iso), (counts.get(monday(iso)) ?? 0) + 1);
  const first = Math.min(...counts.keys());
  const last = Math.max(...counts.keys());
  const out: { week: string; tickets: number }[] = [];
  for (let w = first; w <= last; w += 7 * DAY) {
    out.push({ week: new Date(w).toISOString().slice(0, 10), tickets: counts.get(w) ?? 0 });
  }
  return out;
}

/**
 * Gate scans per hour, Jakarta time (UTC+7). A multi-day event names the day
 * too, so Friday 20:00 and Saturday 20:00 don't merge.
 */
export function scansByHour(checkedInAt: string[]): { label: string; tickets: number }[] {
  const local = checkedInAt.map((iso) => new Date(Date.parse(iso) + 7 * 3_600_000));
  const days = new Set(local.map((d) => d.toISOString().slice(0, 10)));
  const counts = new Map<number, number>();
  for (const d of local) {
    const hour = Math.floor(d.getTime() / 3_600_000);
    counts.set(hour, (counts.get(hour) ?? 0) + 1);
  }
  const fmt = (hour: number) => {
    const d = new Date(hour * 3_600_000);
    const hh = `${String(d.getUTCHours()).padStart(2, "0")}:00`;
    return days.size > 1 ? `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getUTCDay()]} ${d.getUTCDate()} ${hh}` : hh;
  };
  return [...counts].sort(([a], [b]) => a - b).map(([hour, tickets]) => ({ label: fmt(hour), tickets }));
}
