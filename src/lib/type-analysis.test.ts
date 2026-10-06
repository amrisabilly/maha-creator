import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzeTypes } from "./type-analysis.ts";
import type { EventRow } from "./types.ts";

const ev = (id: string, brand: string): EventRow =>
  ({ id, brand, name: id, edition: null, event_date: "2025-01-01", city: null });

const setup = {
  types: [{ id: "fest", name: "Festival", categories: 1 }, { id: "night", name: "Nightlife", categories: 2 },
          { id: "expo", name: "Exhibition", categories: 0 }],
  categories: [
    { key: "cos", label: "Carnaval of Screams", typeIds: ["fest", "night"], events: 2 },
    { key: "get_real", label: "Get Real", typeIds: ["night"], events: 1 },
    { key: "combat", label: "Combat series", typeIds: [], events: 1 },
  ],
};
const events = [ev("cos24", "cos"), ev("cos25", "cos"), ev("gr4", "get_real"), ev("mc7", "combat")];
const totals = [
  { event_id: "cos24", tickets: 10, revenue: 100 }, { event_id: "cos25", tickets: 20, revenue: 200 },
  { event_id: "gr4", tickets: 5, revenue: 50 }, { event_id: "mc7", tickets: 7, revenue: 70 },
];

test("a series counts toward each of its types, editions included", () => {
  const r = analyzeTypes({ setup, events, totals, peopleByType: { fest: 30, night: 40 } });
  assert.deepEqual(r.rows.map((x) => [x.name, x.series, x.editions, x.people, x.tickets, x.revenue]), [
    ["Nightlife", ["Carnaval of Screams", "Get Real"], 3, 40, 35, 350],
    ["Festival", ["Carnaval of Screams"], 2, 30, 30, 300],
    ["Exhibition", [], 0, 0, 0, 0],
  ]);
});

test("editions of untyped series are reported, not silently dropped", () => {
  const r = analyzeTypes({ setup, events, totals, peopleByType: {} });
  assert.deepEqual(r.untyped, { editions: 1, series: ["Combat series"], tickets: 7 });
});
