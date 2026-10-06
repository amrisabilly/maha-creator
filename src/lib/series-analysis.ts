// One series (a category such as Carnaval of Screams) across its editions.
// Pure, so demo fixtures and the database produce the same figures.
import { AGE_BANDS, type AgeBand, type EventRow, type Person } from "./types.ts";

export type EditionTotals = {
  event_id: string; buyers: number; tickets: number; revenue: number;
  first_sale: string | null; last_sale: string | null;
};

export type SeriesInput = {
  /** The series' editions, any order. */
  editions: EventRow[];
  totals: EditionTotals[];
  /** Everyone who bought into or holds a ticket for at least one edition. */
  people: Person[];
  /** Tiers without a price, per edition — revenue is understated where this is non-zero. */
  unpricedTickets: Record<string, number>;
};

/** Editions oldest first; an edition without a date yet goes last. */
const byDate = (a: EventRow, b: EventRow) =>
  (a.event_date ?? "9999").localeCompare(b.event_date ?? "9999") || a.name.localeCompare(b.name);

export function analyzeSeries({ editions, totals, people, unpricedTickets }: SeriesInput) {
  const ordered = [...editions].sort(byDate);
  const ids = ordered.map((e) => e.id);
  const totalOf = new Map(totals.map((t) => [t.event_id, t]));
  const attended = (p: Person) => ids.filter((id) => p.event_ids.includes(id));

  const perEdition = ordered.map((e, i) => {
    const t = totalOf.get(e.id);
    const audience = people.filter((p) => p.event_ids.includes(e.id));
    const earlier = new Set(ids.slice(0, i));
    const returning = audience.filter((p) => p.event_ids.some((id) => earlier.has(id))).length;
    return {
      id: e.id, name: e.name, date: e.event_date, endDate: e.end_date ?? null,
      buyers: t?.buyers ?? 0, tickets: t?.tickets ?? 0, revenue: t?.revenue ?? 0,
      unpricedTickets: unpricedTickets[e.id] ?? 0,
      firstSale: t?.first_sale ?? null, lastSale: t?.last_sale ?? null,
      audience: audience.length, returning, newcomers: audience.length - returning,
    };
  });

  // Of the people at one edition, how many came to the next one.
  const retention = ordered.slice(1).map((next, i) => {
    const prev = ordered[i];
    const from = people.filter((p) => p.event_ids.includes(prev.id));
    const back = from.filter((p) => p.event_ids.includes(next.id)).length;
    return { from: prev.name, to: next.name, people: from.length, cameBack: back };
  });

  // How many editions each person attended.
  const loyalty = new Map<number, number>();
  for (const p of people) {
    const n = attended(p).length;
    if (n) loyalty.set(n, (loyalty.get(n) ?? 0) + 1);
  }
  const maxEditions = Math.max(0, ...loyalty.keys());

  const ages = new Map<AgeBand, number>(AGE_BANDS.map((b) => [b, 0]));
  for (const p of people) if (p.age_band) ages.set(p.age_band, (ages.get(p.age_band) ?? 0) + 1);
  const provinces = new Map<string, number>();
  for (const p of people) {
    const k = p.province_name ?? p.province_code ?? "Unknown";
    provinces.set(k, (provinces.get(k) ?? 0) + 1);
  }
  const genders = { F: 0, M: 0, unknown: 0 };
  for (const p of people) genders[p.gender ?? "unknown"]++;

  return {
    editions: perEdition,
    totals: {
      people: people.length,
      tickets: perEdition.reduce((n, e) => n + e.tickets, 0),
      revenue: perEdition.reduce((n, e) => n + e.revenue, 0),
      unpricedTickets: perEdition.reduce((n, e) => n + e.unpricedTickets, 0),
      repeaters: people.filter((p) => attended(p).length > 1).length,
    },
    retention,
    loyalty: Array.from({ length: maxEditions }, (_, i) => ({ editions: i + 1, people: loyalty.get(i + 1) ?? 0 })),
    audience: {
      ages: AGE_BANDS.map((b) => ({ label: b, people: ages.get(b) ?? 0 })),
      noAge: people.filter((p) => !p.age_band).length,
      noRegion: people.filter((p) => !p.province_code && !p.province_name).length,
      genders,
      provinces: [...provinces].filter(([k]) => k !== "Unknown").sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 8),
      reachableWa: people.filter((p) => !!p.phone_e164).length,
      reachableEmail: people.filter((p) => !!p.email).length,
    },
  };
}

export type SeriesAnalysis = ReturnType<typeof analyzeSeries>;
