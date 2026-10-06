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
    city: "Yogyakarta", edition: "2026",
  } });
});

test("category, name and city are required", () => {
  const r = validateEvent(input({ brand: "", name: " ", city: "" }), saved, TODAY);
  assert.equal(r.ok, false);
  if (!r.ok) assert.deepEqual(Object.keys(r.errors).sort(), ["brand", "city", "name"]);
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
  assert.match(err({ end_date: "2026-11-30" })!.end_date!, /32 days.*imported orders/);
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

test("dates are optional: left empty, the import fills them from the data", () => {
  const r = validateEvent(input({ event_date: "", end_date: "" }), saved, TODAY);
  assert.equal(r.ok, true);
  if (r.ok) assert.deepEqual([r.value.event_date, r.value.end_date, r.value.edition], [null, null, null]);
  const lastOnly = validateEvent(input({ event_date: "", end_date: "2026-10-31" }), saved, TODAY);
  assert.equal(lastOnly.ok, false);
});
