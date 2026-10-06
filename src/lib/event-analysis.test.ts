import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzeEvent, scansByHour, weeklyTickets, type EventAnalysisInput } from "./event-analysis.ts";
import type { EventRow, OrderRow, Person, TicketRow, TierRow } from "./types.ts";

const ev = (id: string, event_date: string): EventRow =>
  ({ id, brand: "carnaval_of_screams", name: `Event ${id}`, edition: null, event_date, city: null });
const order = (id: string, person_id: string, purchased_at: string, status = "aktif", channel = "online"): OrderRow =>
  ({ id, artatix_order_id: id, person_id, event_id: "e2", purchased_at, channel, status });
const ticket = (code: string, order_id: string, tier_id: string | null, session_id: string | null = null): TicketRow =>
  ({ ticket_code: code, order_id, tier_id, session_id, merch_size: null });
const tier = (id: string, price_idr: number | null): TierRow =>
  ({ id, event_id: "e2", raw_label: id, display_name: id.toUpperCase(), price_idr, rank: null });
const person = (id: string, over: Partial<Person> = {}) =>
  ({ id, phone_e164: `+62${id}`, email: null, gender: null, age_band: null, province_code: null,
     province_name: null, event_ids: ["e2"], ...over }) as Person;

function input(over: Partial<EventAnalysisInput> = {}): EventAnalysisInput {
  return {
    event: ev("e2", "2025-11-01"),
    events: [ev("e1", "2024-10-26"), ev("e2", "2025-11-01"), ev("e3", "2026-03-01")],
    orders: [
      order("o1", "p1", "2025-08-01T10:00:00Z"),           // 92 days ahead
      order("o2", "p2", "2025-10-30T10:00:00Z", "aktif", "offline"),  // 1 day ahead
      order("o3", "p3", "2025-10-20T10:00:00Z", "batal"),  // cancelled: not a sale
    ],
    tickets: [
      ticket("t1", "o1", "gold", "s1"), ticket("t2", "o1", "gold", "s1"),
      ticket("t3", "o2", "silver", "s2"), ticket("t4", "o3", "gold"),
    ],
    tiers: [tier("gold", 300_000), tier("silver", null), tier("unsold", 100_000)],
    sessions: [{ id: "s1", name: "Day 1" }, { id: "s2", name: "Day 2" }],
    buyers: [
      person("p1", { event_ids: ["e1", "e2"], email: "a@b.c", gender: "F", age_band: "20-23", province_name: "DIY" }),
      person("p2", { event_ids: ["e2", "e3"], gender: "M" }),
    ],
    ...over,
  };
}

test("counts only active orders as sales, and reports cancellations separately", () => {
  const a = analyzeEvent(input());
  assert.equal(a.totals.orders, 2);
  assert.equal(a.totals.cancelledOrders, 1);
  assert.equal(a.totals.tickets, 3);
  assert.equal(a.totals.ticketsPerOrder, 1.5);
});

test("revenue counts priced tickets only and says how many are unpriced", () => {
  const a = analyzeEvent(input());
  assert.equal(a.totals.revenue, 600_000);
  assert.equal(a.totals.unpricedTickets, 1);
  const silver = a.tiers.find((t) => t.id === "silver");
  assert.equal(silver?.revenue, null);
});

test("breaks sales down by tier and session, leaving out tiers that sold nothing", () => {
  const a = analyzeEvent(input());
  assert.deepEqual(a.tiers.map((t) => [t.name, t.tickets, t.buyers]), [["GOLD", 2, 1], ["SILVER", 1, 1]]);
  assert.deepEqual(a.sessions, [{ label: "Day 1", count: 2 }, { label: "Day 2", count: 1 }]);
  // Equal counts fall back to alphabetical order.
  assert.deepEqual(a.channels, [{ label: "offline", count: 1 }, { label: "online", count: 1 }]);
});

test("buckets tickets by how far ahead of the event they were bought", () => {
  const a = analyzeEvent(input());
  const by = Object.fromEntries(a.lead.map((b) => [b.label, b.tickets]));
  assert.equal(by["60+ days"], 2);
  assert.equal(by["1–6 days"], 1);
  assert.equal(by["Event day or later"], 0);
});

test("a buyer is returning only if they bought an earlier event, not a later one", () => {
  const a = analyzeEvent(input());
  assert.equal(a.audience.returning, 1);  // p1 came to e1 (2024)
  assert.equal(a.audience.newBuyers, 1);  // p2's other event is in the future
  assert.deepEqual(a.audience.overlap.map((e) => [e.id, e.buyers]), [["e1", 1], ["e3", 1]]);
});

test("summarises demographics and reachability of the buyers", () => {
  const a = analyzeEvent(input());
  assert.equal(a.audience.reachableWa, 2);
  assert.equal(a.audience.reachableEmail, 1);
  assert.equal(a.audience.noAge, 1);
  assert.equal(a.audience.ages.find((b) => b.label === "20-23")?.people, 1);
  assert.deepEqual(a.audience.provinces, [{ label: "DIY", count: 1 }]);
  assert.equal(a.audience.noRegion, 1, "people without a region are counted, not listed as a region");
});

test("an event with no sales analyses to zeros, not errors", () => {
  const a = analyzeEvent(input({ orders: [], tickets: [], buyers: [] }));
  assert.equal(a.totals.tickets, 0);
  assert.equal(a.totals.ticketsPerOrder, 0);
  assert.deepEqual(a.weekly, []);
  assert.deepEqual(a.tiers, []);
});

test("weekly sales start on Monday and keep empty weeks", () => {
  // Wed 1 Oct and Thu 16 Oct 2025: three weeks, the middle one empty.
  assert.deepEqual(weeklyTickets(["2025-10-01T09:00:00Z", "2025-10-16T09:00:00Z", "2025-10-02T09:00:00Z"]), [
    { week: "2025-09-29", tickets: 2 },
    { week: "2025-10-06", tickets: 0 },
    { week: "2025-10-13", tickets: 1 },
  ]);
});

test("buyers count who ordered; the audience also counts companions holding a ticket", () => {
  const companion = person("p9", { event_ids: ["e2"] });  // holds a ticket on p1's order, ordered nothing
  const a = analyzeEvent(input({ buyers: [...input().buyers, companion] }));
  assert.equal(a.totals.buyers, 2);
  assert.equal(a.totals.audience, 3);
});

test("tier performance: share of revenue, sale window, and free tiers", () => {
  const a = analyzeEvent(input({ tiers: [tier("gold", 300_000), tier("silver", 0)] }));
  const gold = a.tiers.find((t) => t.id === "gold")!;
  assert.equal(gold.revenueShare, 1);
  assert.deepEqual([gold.firstSale, gold.lastSale, gold.daysOnSale], ["2025-08-01", "2025-08-01", 1]);
  assert.equal(a.tiers.find((t) => t.id === "silver")!.free, true);
  assert.equal(a.totals.freeTickets, 1);
});

test("an event without gate scans has no attendance section", () => {
  assert.equal(analyzeEvent(input()).attendance, null);
});

test("gate scans: rate, holders scanned in, and rates by tier and channel", () => {
  const scanned = (t: ReturnType<typeof ticket>, holder: string, at: string | null) => ({ ...t, holder_person_id: holder, checked_in_at: at });
  const a = analyzeEvent(input({
    tickets: [
      scanned(ticket("t1", "o1", "gold"), "p1", "2025-11-01T12:10:00Z"),
      scanned(ticket("t2", "o1", "gold"), "p4", null),
      scanned(ticket("t3", "o2", "silver"), "p2", "2025-11-01T13:40:00Z"),
    ],
  }));
  assert.ok(a.attendance);
  assert.equal(a.attendance.scanned, 2);
  assert.deepEqual(a.attendance.byHour, [{ label: "19:00", tickets: 1 }, { label: "20:00", tickets: 1 }]);
  assert.deepEqual(a.attendance.byTier.map((t) => [t.label, t.scanned, t.tickets]), [["GOLD", 1, 2], ["SILVER", 1, 1]]);
  assert.deepEqual(a.attendance.byChannel.map((c) => [c.label, c.scanned, c.tickets]), [["online", 1, 2], ["offline", 1, 1]]);
  assert.deepEqual([a.audience.attended, a.audience.notScanned], [2, 1]);
});

test("scans over several days name the day", () => {
  assert.deepEqual(scansByHour(["2025-10-31T13:00:00Z", "2025-11-01T13:30:00Z"]).map((h) => h.label),
    ["Fri 31 20:00", "Sat 1 20:00"]);
});
