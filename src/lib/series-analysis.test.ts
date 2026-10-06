import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzeSeries } from "./series-analysis.ts";
import type { EventRow, Person } from "./types.ts";

const ev = (id: string, event_date: string | null): EventRow =>
  ({ id, brand: "cos", name: id.toUpperCase(), edition: null, event_date, city: null });
const person = (id: string, event_ids: string[], over: Partial<Person> = {}) =>
  ({ id, event_ids, phone_e164: `+62${id}`, email: null, gender: null, age_band: null,
     province_code: null, province_name: null, ...over }) as Person;

const input = () => ({
  editions: [ev("cos25", "2025-11-01"), ev("cos24", "2024-10-31")],  // out of order on purpose
  totals: [
    { event_id: "cos24", buyers: 3, tickets: 5, revenue: 500_000, first_sale: "2024-09-01", last_sale: "2024-10-31" },
    { event_id: "cos25", buyers: 2, tickets: 4, revenue: 0, first_sale: "2025-09-15", last_sale: "2025-11-01" },
  ],
  people: [
    person("a", ["cos24", "cos25"], { gender: "F", age_band: "20-23", province_name: "DIY", email: "a@x.id" }),
    person("b", ["cos24"], { gender: "M" }),
    person("c", ["cos24", "other_series_event"]),
    person("d", ["cos25"], { gender: "F" }),
  ],
  unpricedTickets: { cos25: 4 },
});

test("editions run oldest first, with new and returning people per edition", () => {
  const s = analyzeSeries(input());
  assert.deepEqual(s.editions.map((e) => [e.name, e.audience, e.newcomers, e.returning]),
    [["COS24", 3, 3, 0], ["COS25", 2, 1, 1]]);
});

test("retention counts who came back to the next edition", () => {
  assert.deepEqual(analyzeSeries(input()).retention,
    [{ from: "COS24", to: "COS25", people: 3, cameBack: 1 }]);
});

test("series totals and loyalty count each person once, only within the series", () => {
  const s = analyzeSeries(input());
  assert.equal(s.totals.people, 4);
  assert.equal(s.totals.repeaters, 1);  // c's other event is outside this series
  assert.equal(s.totals.tickets, 9);
  assert.equal(s.totals.unpricedTickets, 4);
  assert.deepEqual(s.loyalty, [{ editions: 1, people: 3 }, { editions: 2, people: 1 }]);
});

test("summarises the series audience", () => {
  const s = analyzeSeries(input());
  assert.deepEqual(s.audience.genders, { F: 2, M: 1, unknown: 1 });
  assert.equal(s.audience.noAge, 3);
  assert.deepEqual(s.audience.provinces, [["DIY", 1]]);
  assert.equal(s.audience.reachableEmail, 1);
});

test("an edition with no date yet sorts last, and an empty series is all zeros", () => {
  const s = analyzeSeries({ ...input(), editions: [ev("new", null), ...input().editions] });
  assert.equal(s.editions.at(-1)!.id, "new");
  const empty = analyzeSeries({ editions: [], totals: [], people: [], unpricedTickets: {} });
  assert.deepEqual([empty.totals.people, empty.retention.length, empty.loyalty.length], [0, 0, 0]);
});
