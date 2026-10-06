// Totals per event type (Festival, Nightlife…). A series carries its types, and
// every edition of the series counts toward each of them — so a series that is
// both Festival and Nightlife adds to both rows, and rows don't sum to the total.
import type { EventRow, EventSetup } from "./types.ts";

type Totals = { event_id: string; tickets: number; revenue: number };

export function analyzeTypes({ setup, events, totals, peopleByType }: {
  setup: Pick<EventSetup, "categories" | "types">;
  events: EventRow[];
  totals: Totals[];
  /** Unique people per type id (the audience summary's type facet). */
  peopleByType: Record<string, number>;
}) {
  const totalOf = new Map(totals.map((t) => [t.event_id, t]));
  const typesOf = new Map(setup.categories.map((c) => [c.key, c.typeIds]));
  const sum = (evs: EventRow[], k: "tickets" | "revenue") => evs.reduce((n, e) => n + (totalOf.get(e.id)?.[k] ?? 0), 0);

  const rows = setup.types.map((t) => {
    const series = setup.categories.filter((c) => c.typeIds.includes(t.id));
    const editions = events.filter((e) => typesOf.get(e.brand)?.includes(t.id));
    return {
      id: t.id, name: t.name,
      series: series.map((c) => c.label),
      editions: editions.length,
      people: peopleByType[t.id] ?? 0,
      tickets: sum(editions, "tickets"),
      revenue: sum(editions, "revenue"),
    };
  }).sort((a, b) => b.people - a.people || a.name.localeCompare(b.name));

  // Editions whose series has no type yet: left out of every row above.
  const untyped = events.filter((e) => !(typesOf.get(e.brand)?.length));
  return {
    rows,
    untyped: {
      editions: untyped.length,
      series: [...new Set(untyped.map((e) => setup.categories.find((c) => c.key === e.brand)?.label ?? e.brand))],
      tickets: sum(untyped, "tickets"),
    },
  };
}
