import { test } from "node:test";
import assert from "node:assert/strict";
import { eventDateRange, normalizeCity, validateEvent, type EventInput } from "./event-input.ts";
import type { EventRow } from "./types.ts";

const TODAY = new Date("2026-10-06T00:00:00Z");
const saved: EventRow[] = [
  { id: "e1", brand: "carnaval_of_screams", name: "COS 25", edition: "2025", event_date: "2025-10-31", city: "Yogyakarta" },
];
const input = (over: Partial<EventInput> = {}): EventInput =>
  ({ brand: "carnaval_of_screams", name: "COS 26", event_date: "2026-10-30", end_date: "", city: "Yogyakarta", edition: "", ...over });

test("a complete event is accepted and normalized", () => {
  const r = validateEvent(input({ name: "  COS   26 ", city: " yogyakarta ", end_date: "2026-10-31" }), saved, TODAY);
  assert.deepEqual(r, { ok: true, value: {
    brand: "carnaval_of_screams", name: "COS 26", event_date: "2026-10-30", end_date: "2026-10-31",
    city: "Yogyakarta", edition: "2026", sales_start: null, sales_end: null,
  } });
});

test("category, name, first day and city are all required", () => {
  const r = validateEvent(input({ brand: "", name: " ", event_date: "", city: "" }), saved, TODAY);
  assert.equal(r.ok, false);
  if (!r.ok) assert.deepEqual(Object.keys(r.errors).sort(), ["brand", "city", "event_date", "name"]);
});

test("the same name in the same category is a duplicate, whatever its case", () => {
  const r = validateEvent(input({ name: "cos 25" }), saved, TODAY);
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.errors.name!, /already exists/);
  assert.equal(validateEvent(input({ name: "cos 25", brand: "get_real" }), saved, TODAY).ok, true);
});

test("dates must be real, in a plausible year, and end on or after the start", () => {
  const err = (over: Partial<EventInput>) => {
    const r = validateEvent(input(over), saved, TODAY);
    return r.ok ? null : r.errors;
  };
  assert.match(err({ event_date: "2026-02-30" })!.event_date!, /real date/);
  assert.match(err({ event_date: "2062-10-30" })!.event_date!, /year/);
  assert.match(err({ end_date: "2026-10-29" })!.end_date!, /before the first/);
  assert.match(err({ end_date: "2026-11-30" })!.end_date!, /32 days.*Ticket sales/);
  assert.equal(err({ end_date: "2026-11-01" }), null);
});

test("an end date equal to the start is stored as a one-day event", () => {
  const r = validateEvent(input({ end_date: "2026-10-30" }), saved, TODAY);
  assert.equal(r.ok && r.value.end_date, null);
});

test("a city takes the spelling already in use, otherwise title case", () => {
  assert.equal(normalizeCity("YOGYAKARTA", ["Yogyakarta"]), "Yogyakarta");
  assert.equal(normalizeCity("  kota   baru-selatan ", []), "Kota Baru-Selatan");
});

test("date ranges read naturally", () => {
  assert.equal(eventDateRange("2025-10-31"), "Fri 31 Oct 2025");
  assert.equal(eventDateRange("2025-10-31", "2025-11-01"), "Fri 31 Oct – Sat 1 Nov 2025");
  assert.equal(eventDateRange("2025-12-31", "2026-01-01"), "Wed 31 Dec 2025 – Thu 1 Jan 2026");
});

test("a ticket sales period is separate from the event's days, and must make sense", () => {
  // The screenshot case: three months of sales entered as the event's dates.
  const r = validateEvent(input({ event_date: "2025-10-31", end_date: "2025-11-01", sales_start: "2025-08-01", sales_end: "2025-10-31" }), saved, TODAY);
  assert.equal(r.ok, true);
  if (r.ok) assert.deepEqual([r.value.sales_start, r.value.sales_end], ["2025-08-01", "2025-10-31"]);
  const err = (over: Partial<EventInput>) => {
    const x = validateEvent(input(over), saved, TODAY);
    return x.ok ? null : x.errors;
  };
  assert.match(err({ sales_start: "2026-11-05" })!.sales_start!, /after the event/);
  assert.match(err({ sales_start: "2026-09-01", sales_end: "2026-08-01" })!.sales_end!, /before they open/);
});
