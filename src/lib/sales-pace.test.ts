import { test } from "node:test";
import assert from "node:assert/strict";
import { salesPace } from "./sales-pace.ts";
import type { EventRow } from "./types.ts";

const ev = (id: string, event_date: string | null): EventRow =>
  ({ id, brand: "cos", name: id, edition: null, event_date, city: null });

test("editions line up by days before their own show day", () => {
  const p = salesPace([ev("cos25", "2025-10-31"), ev("cos24", "2024-10-30")], [
    { event_id: "cos24", day: "2024-09-30", tickets: 10 }, { event_id: "cos24", day: "2024-10-30", tickets: 5 },
    { event_id: "cos25", day: "2025-10-01", tickets: 4 }, { event_id: "cos25", day: "2025-10-24", tickets: 6 },
  ]);
  assert.equal(p.span, 30);
  assert.deepEqual(p.series.map((s) => s.id), ["cos24", "cos25"], "oldest first");
  const at30 = p.checkpoints.find((c) => c.daysBefore === 30)!;
  assert.deepEqual(at30.editions.map((e) => e.tickets), [10, 4]);
  const at7 = p.checkpoints.find((c) => c.daysBefore === 7)!;
  assert.deepEqual(at7.editions.map((e) => e.tickets), [10, 10]);
  assert.deepEqual(p.checkpoints.at(-1)!.editions.map((e) => e.share), [1, 1]);
  assert.equal(p.series[0].points.length, 31);
});

test("door sales after the show day count at day 0; no date falls back to the last sale", () => {
  const p = salesPace([ev("x", "2026-05-13"), ev("y", null)], [
    { event_id: "x", day: "2026-05-12", tickets: 3 }, { event_id: "x", day: "2026-05-14", tickets: 2 },
    { event_id: "y", day: "2026-01-01", tickets: 1 }, { event_id: "y", day: "2026-01-03", tickets: 1 },
  ]);
  const x = p.series.find((s) => s.id === "x")!;
  assert.equal(x.points.at(-1)!.tickets, 5);
  assert.equal(p.series.find((s) => s.id === "y")!.points.at(-3)!.tickets, 1);
});

test("an edition without sales is left out", () => {
  assert.deepEqual(salesPace([ev("empty", "2026-01-01")], []).series, []);
});
