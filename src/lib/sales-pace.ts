// How fast each edition of a series sold, lined up by days before its show,
// so "where were we 30 days out last year?" has an answer. Pure.
import type { EventRow } from "./types.ts";

export type DailyTickets = { event_id: string; day: string; tickets: number };

export const PACE_CHECKPOINTS = [90, 60, 30, 14, 7, 0] as const;

const DAY = 86_400_000;
const dayNumber = (iso: string) => Math.floor(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / DAY);

/**
 * Cumulative tickets by days before the show. The show day is the event date,
 * or its last sale when it has none. Sales on or after the show day count at
 * day 0 (door sales). The chart starts at the earliest first sale across the
 * editions, capped at a year.
 */
export function salesPace(editions: EventRow[], daily: DailyTickets[]) {
  const lines = editions.map((e) => {
    const mine = daily.filter((d) => d.event_id === e.id);
    const lastSale = mine.reduce((m, d) => (d.day > m ? d.day : m), "");
    const show = e.event_date ?? (lastSale || null);
    if (!show || !mine.length) return null;
    const before = new Map<number, number>();
    for (const d of mine) {
      const days = Math.max(0, dayNumber(show) - dayNumber(d.day));
      before.set(days, (before.get(days) ?? 0) + d.tickets);
    }
    return { id: e.id, name: e.name, show, before, total: mine.reduce((n, d) => n + d.tickets, 0),
      firstLead: Math.max(...before.keys()) };
  }).filter((l): l is NonNullable<typeof l> => !!l)
    .sort((a, b) => a.show.localeCompare(b.show));

  const span = Math.min(365, Math.max(0, ...lines.map((l) => l.firstLead)));
  const soldBy = (l: (typeof lines)[number], d: number) => {
    let n = 0;
    for (const [days, tickets] of l.before) if (days >= d) n += tickets;
    return n;
  };

  return {
    span,
    series: lines.map((l) => ({
      id: l.id, name: l.name, total: l.total,
      // One point per day, from `span` days before the show to the show day.
      points: Array.from({ length: span + 1 }, (_, i) => ({ daysBefore: span - i, tickets: soldBy(l, span - i) })),
    })),
    checkpoints: PACE_CHECKPOINTS.filter((d) => d <= Math.max(span, 0)).map((d) => ({
      daysBefore: d,
      editions: lines.map((l) => ({ id: l.id, tickets: soldBy(l, d), share: l.total ? soldBy(l, d) / l.total : 0 })),
    })),
  };
}

export type SalesPace = ReturnType<typeof salesPace>;
