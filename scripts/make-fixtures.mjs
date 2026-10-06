// Generates src/lib/fixtures.json — the demo dataset the UI renders before a
// database exists.
//
// It is fully SYNTHETIC. The real Artatix export is never read here: names,
// phones, emails and NIKs are invented, and only the *shape* observed in the
// sample is reproduced (age 19-27 skew, ~60/40 female, Yogyakarta/Central Java
// concentration, 7 tiers, ~17-day median lead time).
//
// ponytail: the age/segment/score maths below mirrors supabase/migrations/
// 0003_views.sql. It is demo-only — delete this script and the fixtures import
// in src/lib/data.ts once the database is live, rather than maintaining both.
import fs from "node:fs";

// deterministic RNG so rebuilds don't churn the file
let seed = 20260912;
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const int = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));

const FIRST = ["Adit","Raffasya","Bagas","Citra","Dimas","Eka","Fajar","Gita","Hana","Indra",
  "Joko","Kirana","Lintang","Maya","Naufal","Okta","Putri","Rizky","Sari","Tegar","Umi","Vina",
  "Wahyu","Yusuf","Zahra","Alya","Bima","Dewi","Erlangga","Fitri","Galih","Hesti","Ilham"];
const LAST = ["Pratama","Wijaya","Santoso","Nugroho","Hidayat","Saputra","Anggraini","Kusuma",
  "Maulana","Ramadhan","Puspita","Setiawan","Halim","Utami","Firdaus","Lestari","Permana"];

const PROVINCES = [["34","DI Yogyakarta",34],["33","Jawa Tengah",26],["35","Jawa Timur",10],
  ["32","Jawa Barat",8],["31","DKI Jakarta",6],["12","Sumatera Utara",3],["14","Riau",2],
  ["15","Jambi",2],["18","Lampung",2],["51","Bali",2],["81","Maluku",1],["92","Papua Barat Daya",1],
  ["73","Sulawesi Selatan",2],["64","Kalimantan Timur",1]];
const PROV_BAG = PROVINCES.flatMap(([c, n, w]) => Array(w).fill([c, n]));

const EVENTS = [
  { id: "e1", brand: "carnaval_of_screams", name: "Carnaval of Screams 2024", edition: "2024", event_date: "2024-10-26", city: "Yogyakarta",
    tiers: [["The Moon",150000],["The Star",250000],["The Sun",400000]] },
  { id: "e2", brand: "carnaval_of_screams", name: "Carnaval of Screams 2025", edition: "2025", event_date: "2025-11-01", city: "Yogyakarta",
    tiers: [["The Moon",180000],["The Justice",250000],["The Strength",320000],["The Tower",420000],["The Chariot",550000],["The Star",700000],["The Sun",950000]] },
  { id: "e3", brand: "get_real", name: "Get Real Vol. 4", edition: "2025", event_date: "2025-07-19", city: "Yogyakarta",
    tiers: [["Early Bird",120000],["Regular",180000],["Vip",350000]] },
  { id: "e4", brand: "get_real", name: "Get Real Vol. 5", edition: "2026", event_date: "2026-06-20", city: "Semarang",
    tiers: [["Early Bird",140000],["Regular",200000],["Vip",400000]] },
  { id: "e5", brand: "combat_series", name: "Maha Combat 07", edition: "2026-03", event_date: "2026-03-14", city: "Yogyakarta",
    tiers: [["Tribune",100000],["Ringside",300000],["Vvip",750000]] },
  { id: "e6", brand: "combat_series", name: "Maha Combat 08", edition: "2026-05", event_date: "2026-05-23", city: "Solo",
    tiers: [["Tribune",100000],["Ringside",300000],["Vvip",750000]] },
  { id: "e7", brand: "combat_series", name: "Maha Combat 09", edition: "2026-08", event_date: "2026-08-15", city: "Yogyakarta",
    tiers: [["Tribune",120000],["Ringside",330000],["Vvip",800000]] },
];

const TODAY = new Date("2026-09-12T00:00:00Z");

// ---------------------------------------------------------------- build

const tiers = [];
for (const e of EVENTS) {
  e.tiers.forEach(([name, price], i) => {
    tiers.push({ id: `${e.id}-t${i}`, event_id: e.id, display_name: name,
      raw_label: `${name.toUpperCase()} : Day 1`, price_idr: price, rank: i + 1,
      tier_total: e.tiers.length });
  });
}
const tiersByEvent = (id) => tiers.filter((t) => t.event_id === id);

const people = [];
const orders = [];
const tickets = [];

const N = 900;
for (let i = 0; i < N; i++) {
  const gender = rnd() < 0.6 ? "F" : "M";
  // 19-27 dominant, with a thinner tail so the 28-34 / 35+ bands aren't empty
  const age = rnd() < 0.86 ? int(19, 27) : rnd() < 0.7 ? int(28, 34) : int(35, 48);
  const decodable = rnd() < 0.82;      // ~18% SIM/PASSPORT/placeholder, as in the sample
  const [province_code, province_name] = pick(PROV_BAG);
  const dobY = TODAY.getUTCFullYear() - age;
  const dob = `${dobY}-${String(int(1, 12)).padStart(2, "0")}-${String(int(1, 28)).padStart(2, "0")}`;
  const first = pick(FIRST), last = pick(LAST);

  people.push({
    id: `p${i}`,
    full_name: `${first} ${last}`,
    phone_e164: `+62${int(811, 899)}${String(int(1000000, 9999999))}`,
    email: `${first.toLowerCase()}.${last.toLowerCase()}${i}@example.com`,
    dob: decodable ? dob : null,
    gender: decodable ? gender : null,
    province_code: decodable ? province_code : null,
    province_name: decodable ? province_name : null,
    regency_code: decodable ? province_code + String(int(1, 9)).padStart(2, "0") : null,
    regency_name: null,               // needs the BPS regency list
    demographics_source: decodable ? "nik" : "undecodable",
    wa_opt_in: rnd() < 0.34,          // pre-consent backfill: most are unreachable
    email_opt_in: rnd() < 0.52,
    needs_review: rnd() < 0.01,
    age: decodable ? age : null,
  });
}

// Attendance with deliberate brand overlap so cross-event filters mean something.
let orderNo = 0;
for (const person of people) {
  const r = rnd();
  let attend;
  if (r < 0.42) attend = [pick(["e2", "e2", "e1", "e3", "e5"])];                 // one-timers
  else if (r < 0.70) attend = pick([["e1","e2"],["e2","e3"],["e5","e6"],["e2","e4"],["e3","e4"]]);
  else if (r < 0.90) attend = pick([["e1","e2","e3"],["e2","e3","e4"],["e5","e6","e7"],["e1","e2","e5"]]);
  else attend = pick([["e1","e2","e3","e5"],["e2","e3","e4","e5","e6"],["e1","e2","e5","e6","e7"]]);

  for (const eventId of attend) {
    const ev = EVENTS.find((e) => e.id === eventId);
    const et = tiersByEvent(eventId);
    // richer buyers skew to higher tiers
    const bias = rnd();
    const tier = et[Math.min(et.length - 1, Math.floor(bias ** 1.8 * et.length))];
    const lead = rnd() < 0.55 ? int(15, 30) : rnd() < 0.6 ? int(3, 14) : int(31, 75);
    const purchased = new Date(Date.parse(ev.event_date) - lead * 86400000);
    if (purchased > TODAY) continue;   // not yet on sale

    const orderId = `o${orderNo++}`;
    orders.push({ id: orderId, artatix_order_id: orderId.padStart(12, "0"),
      person_id: person.id, event_id: eventId,
      purchased_at: purchased.toISOString(), channel: "online", status: "aktif",
      lead_days: lead });
    const qty = rnd() < 0.18 ? int(2, 4) : 1;   // multi-ticket orders do happen
    for (let q = 0; q < qty; q++) {
      tickets.push({ ticket_code: `${orderId}-${q}`, order_id: orderId,
        tier_id: tier.id, session_id: null, merch_size: null });
    }
  }
}

// Gate scans for one event (Get Real Vol. 5), so the demo shows attendance.
// Derived from each ticket code rather than rnd(), so the rest of the data
// stays identical. About three in four tickets are scanned, 17:00–22:59 WIB.
{
  const hash = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  const byId = new Map(orders.map((o) => [o.id, o]));
  for (const t of tickets) {
    const o = byId.get(t.order_id);
    if (o?.event_id !== "e4") continue;
    t.holder_person_id = o.person_id;
    const h = hash(t.ticket_code);
    t.checked_in_at = h % 4 === 0 ? null
      : new Date(Date.UTC(2026, 5, 20, 10 + (h % 6), (h >> 3) % 60)).toISOString();
  }
}

// ---------------------------------------------------------------- derive

const byPerson = new Map(people.map((p) => [p.id, []]));
for (const o of orders) {
  const t = tickets.filter((x) => x.order_id === o.id);
  const tier = tiers.find((x) => x.id === t[0]?.tier_id);
  byPerson.get(o.person_id).push({ ...o, tier, qty: t.length });
}

const ageBand = (a) => a == null ? null : a < 20 ? "<20" : a < 24 ? "20-23" : a < 28 ? "24-27" : a < 35 ? "28-34" : "35+";

const stats = [];
for (const p of people) {
  const os = byPerson.get(p.id).sort((a, b) => Date.parse(a.purchased_at) - Date.parse(b.purchased_at));
  const brands = [...new Set(os.map((o) => EVENTS.find((e) => e.id === o.event_id).brand))];
  const leads = os.map((o) => o.lead_days).sort((a, b) => a - b);
  const median = leads.length ? leads[Math.floor(leads.length / 2)] : null;
  const prices = os.map((o) => o.tier.price_idr);
  const last = os.at(-1), firstO = os[0];
  stats.push({
    person_id: p.id,
    order_count: os.length,
    event_count: new Set(os.map((o) => o.event_id)).size,
    brand_count: brands.length,
    brands,
    first_order_at: firstO?.purchased_at ?? null,
    last_order_at: last?.purchased_at ?? null,
    avg_price_idr: prices.length ? prices.reduce((a, b) => a + b, 0) / prices.length : null,
    total_price_idr: prices.reduce((a, b) => a + b, 0),
    tier_pct: os.length ? os.reduce((a, o) => a + o.tier.rank / o.tier.tier_total, 0) / os.length : 0,
    median_lead_days: median,
    top_tier: last ? last.tier.rank >= last.tier.tier_total - 1 : false,
    upgrader: last && firstO ? last.tier.rank / last.tier.tier_total > firstO.tier.rank / firstO.tier.tier_total : false,
  });
}

// percentile ranks, matching percent_rank() in 0003_views.sql
const pctRank = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return (v) => (v == null ? null : sorted.filter((x) => x < v).length / Math.max(1, sorted.length - 1));
};
const priceRank = pctRank(stats.filter((s) => s.avg_price_idr != null).map((s) => s.avg_price_idr));
const leadRank = pctRank(stats.filter((s) => s.median_lead_days != null).map((s) => s.median_lead_days));

// Bands are relative, as in buying_power_banded: top 10% core, next 20% strong,
// next 30% moderate, next 25% light, bottom 15% dormant. Set after scoring.
const bandOf = (pct) => pct >= 0.9 ? "core" : pct >= 0.7 ? "strong" : pct >= 0.4 ? "moderate" : pct >= 0.15 ? "light" : "dormant";

const enriched = people.map((p) => {
  const s = stats.find((x) => x.person_id === p.id);
  const daysSince = s.last_order_at ? (TODAY - Date.parse(s.last_order_at)) / 86400000 : null;
  const recency = daysSince == null ? 0 : daysSince <= 90 ? 1 : daysSince >= 730 ? 0 : (730 - daysSince) / 640;
  const monetary = priceRank(s.avg_price_idr);
  const lead = leadRank(s.median_lead_days) ?? 0;
  const score = monetary == null ? null : Math.round(
    35 * monetary + 20 * s.tier_pct + 20 * Math.min(s.event_count, 6) / 6 + 15 * recency + 10 * lead);

  return {
    ...p,
    age_band: ageBand(p.age),
    ...s,
    components: {
      monetary_pct: monetary, tier_pct: s.tier_pct,
      frequency_pct: Math.min(s.event_count, 6) / 6, recency_decay: recency, lead_pct: lead,
    },
    score,
    band: null,
    segments: {
      first_timer: s.order_count === 1,
      returner: s.event_count >= 2,
      loyalist: s.event_count >= 3,
      multi_brand: s.brand_count >= 2,
      early_bird: s.median_lead_days != null && s.median_lead_days >= 21,
      last_minute: s.median_lead_days != null && s.median_lead_days <= 3,
      top_tier: s.top_tier,
      upgrader: s.upgrader,
      lapsed: daysSince != null && daysSince > 365,
      reachable_wa: !!p.phone_e164,
      reachable_email: !!p.email,
    },
    last_seen_at: s.last_order_at,
  };
});

// Round every derived float: full double precision serialises 17 significant
// digits, which both bloats the file and trips the no-NIK-leak digit guard.
const round4 = (v) => (typeof v === "number" && !Number.isInteger(v) ? Math.round(v * 1e4) / 1e4 : v);
const deepRound = (o) => JSON.parse(JSON.stringify(o), (_k, v) => round4(v));

{
  const raw = (p) => 35 * p.components.monetary_pct + 20 * p.components.tier_pct + 20 * p.components.frequency_pct
    + 15 * p.components.recency_decay + 10 * p.components.lead_pct;
  const scored = enriched.filter((p) => p.score != null).sort((a, b) => raw(a) - raw(b));
  const rankOf = new Map();
  scored.forEach((p, i) => { if (i === 0 || raw(p) !== raw(scored[i - 1])) rankOf.set(raw(p), i); });
  for (const p of scored) p.band = bandOf(scored.length > 1 ? rankOf.get(raw(p)) / (scored.length - 1) : 1);
}
const out = deepRound({
  generated_at: TODAY.toISOString(),
  demo: true,
  events: EVENTS.map((e) => ({ id: e.id, brand: e.brand, name: e.name,
    edition: e.edition, event_date: e.event_date, city: e.city })),
  tiers,
  people: enriched,
  orders: orders.map((o) => ({ ...o, tier: undefined })),
  tickets,
  templates: [
    { id: "tpl1", channel: "wa", name: "Presale announcement", category: "marketing",
      meta_template_id: "maha_presale_id", meta_status: "approved", language: "id",
      body: "Hai {{name}}, presale {{event}} dibuka besok jam 10.00. Tier {{tier}} terbatas." },
    { id: "tpl2", channel: "wa", name: "Gate reminder", category: "utility",
      meta_template_id: "maha_gate_id", meta_status: "approved", language: "id",
      body: "{{name}}, gerbang {{event}} buka 17.00. Tunjukkan e-ticket di pintu." },
    { id: "tpl3", channel: "email", name: "Lineup drop", category: "marketing",
      meta_status: "approved", subject: "Lineup {{event}}",
      body: "Hai {{name}},\n\nLineup lengkap {{event}} sudah keluar." },
  ],
  campaigns: [],
});

fs.mkdirSync("src/lib", { recursive: true });
fs.writeFileSync("src/lib/fixtures.json", JSON.stringify(out));
console.log(`fixtures: ${out.people.length} people, ${out.orders.length} orders, ` +
  `${out.tickets.length} tickets, ${out.events.length} events, ${out.tiers.length} tiers`);
const bands = {};
for (const p of enriched) bands[p.band ?? "none"] = (bands[p.band ?? "none"] ?? 0) + 1;
console.log("bands:", bands);
const ab = {};
for (const p of enriched) ab[p.age_band ?? "unknown"] = (ab[p.age_band ?? "unknown"] ?? 0) + 1;
console.log("age bands:", ab);
console.log("multi_brand:", enriched.filter((p) => p.segments.multi_brand).length,
  "| reachable wa:", enriched.filter((p) => p.segments.reachable_wa).length,
  "| reachable email:", enriched.filter((p) => p.segments.reachable_email).length);
