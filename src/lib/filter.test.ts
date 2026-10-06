import { test } from "node:test";
import assert from "node:assert/strict";
import { filterPeople, reachability } from "./filter.ts";
import type { Person } from "./types.ts";

const base = {
  email: null, dob: null, province_code: "34", province_name: "DI Yogyakarta",
  regency_code: null, regency_name: null, demographics_source: "nik" as const,
  needs_review: false, order_count: 1, event_count: 1, brand_count: 1,
  first_order_at: null, last_order_at: null, last_seen_at: null,
  avg_price_idr: 1, total_price_idr: 1, median_lead_days: 17,
  score: 50, band: "moderate" as const,
  components: { monetary_pct: 0, tier_pct: 0, frequency_pct: 0, recency_decay: 0, lead_pct: 0 },
};
const seg = (over: Record<string, boolean> = {}) => ({
  first_timer: false, returner: false, loyalist: false, multi_brand: false,
  early_bird: false, last_minute: false, top_tier: false, upgrader: false,
  lapsed: false, reachable_wa: false, reachable_email: false, ...over,
}) as Person["segments"];

const people: Person[] = [
  { ...base, id: "1", full_name: "Sari Lestari", phone_e164: "+628111", gender: "F",
    age: 22, age_band: "20-23", brands: ["carnaval_of_screams"], event_ids: ["cos24"],
    wa_opt_in: true, email_opt_in: false, segments: seg({ reachable_wa: true }) },
  { ...base, id: "2", full_name: "Budi Santoso", phone_e164: "+628222", email: "budi@x.id", gender: "M",
    age: 30, age_band: "28-34", brands: ["carnaval_of_screams", "get_real"],
    event_ids: ["cos24", "cos25", "getreal4"],
    wa_opt_in: false, email_opt_in: true, segments: seg({ multi_brand: true, reachable_email: true }) },
  { ...base, id: "3", full_name: "Dewi Utami", phone_e164: "+628333", email: "dewi@x.id", gender: "F",
    age: 21, age_band: "20-23", brands: ["get_real"], event_ids: ["getreal4"],
    wa_opt_in: true, email_opt_in: true, segments: seg({ reachable_wa: true, reachable_email: true }) },
];

test("no filters returns everyone", () => {
  assert.equal(filterPeople(people, {}).length, 3);
});

test("the PRD's headline query: Carnaval but never Get Real, 20-23, female", () => {
  const got = filterPeople(people, {
    brands: ["carnaval_of_screams"],
    excludeBrands: ["get_real"],
    ageBands: ["20-23"],
    genders: ["F"],
  });
  assert.deepEqual(got.map((p) => p.id), ["1"]);
});

test("attended both brands", () => {
  const got = filterPeople(people, { brands: ["carnaval_of_screams", "get_real"], segments: ["multi_brand"] });
  assert.deepEqual(got.map((p) => p.id), ["2"]);
});

test("brand exclusion alone finds the non-overlap", () => {
  assert.deepEqual(filterPeople(people, { excludeBrands: ["carnaval_of_screams"] }).map((p) => p.id), ["3"]);
});

test("filters compose and narrow", () => {
  assert.equal(filterPeople(people, { genders: ["F"] }).length, 2);
  assert.equal(filterPeople(people, { genders: ["F"], ageBands: ["20-23"] }).length, 2);
  assert.equal(filterPeople(people, { genders: ["F"], ageBands: ["28-34"] }).length, 0);
});

test("multiple segments must all hold", () => {
  assert.equal(filterPeople(people, { segments: ["reachable_wa", "reachable_email"] }).length, 1);
});

test("reachable means having contact details for the channel, not an opt-in", () => {
  const noPhone = { ...people[1], id: "4", phone_e164: "", email: null };
  const all = [...people, noPhone];
  assert.deepEqual(filterPeople(all, { reachable: "wa" }).map((p) => p.id), ["1", "2", "3"]);
  assert.deepEqual(filterPeople(all, { reachable: "email" }).map((p) => p.id), ["2", "3"]);
  assert.deepEqual(reachability(all), { total: 4, wa: 3, email: 2 });
});

test("reachable still composes with other filters", () => {
  assert.equal(filterPeople(people, { reachable: "wa", genders: ["M"] }).length, 1);
});

test("search matches name, email and phone", () => {
  assert.equal(filterPeople(people, { q: "budi" }).length, 1);
  assert.equal(filterPeople(people, { q: "+628333" }).length, 1);
  assert.equal(filterPeople(people, { q: "nobody" }).length, 0);
});

test("reachability reports the channel gap, not the total", () => {
  assert.deepEqual(reachability(people), { total: 3, wa: 3, email: 2 });
});

test("per-event filters separate editions, which brand filters cannot", () => {
  // "Came to COS 24 but not to COS 25" — the cross-sell the brand filter can't express.
  assert.deepEqual(
    filterPeople(people, { events: ["cos24"], excludeEvents: ["cos25"] }).map((p) => p.id),
    ["1"],
  );
  assert.deepEqual(filterPeople(people, { events: ["cos25"] }).map((p) => p.id), ["2"]);
  // Anyone who bought either edition.
  assert.equal(filterPeople(people, { events: ["cos24", "getreal4"] }).length, 3);
  assert.equal(filterPeople(people, { excludeEvents: ["cos24"] }).map((p) => p.id).join(), "3");
});

test("all events requires overlap, supports future event IDs, and preserves exclusions", () => {
  const audience = [
    { ...people[0], id: "both", event_ids: ["lok", "cos", "future-event"] },
    { ...people[0], id: "lok-only", event_ids: ["lok"] },
    { ...people[0], id: "cos-only", event_ids: ["cos"] },
  ];
  const ids = (f: Parameters<typeof filterPeople>[1]) => filterPeople(audience, f).map(p => p.id);
  assert.deepEqual(ids({ events: ["lok", "cos"] }), ["both", "lok-only", "cos-only"]);
  assert.deepEqual(ids({ events: ["lok", "cos"], eventMatch: "all" }), ["both"]);
  assert.deepEqual(ids({ events: ["lok", "future-event"], eventMatch: "all" }), ["both"]);
  assert.deepEqual(ids({ events: ["lok", "cos"], eventMatch: "all", excludeEvents: ["future-event"] }), []);
  assert.equal(ids({ events: [], eventMatch: "all" }).length, 3);
});
