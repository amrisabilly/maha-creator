import { test } from "node:test";
import assert from "node:assert/strict";
import { planImport, personPatch, type ExistingPerson, type PlannedPerson } from "./import.ts";
import type { ParsedFile } from "./artatix/parse.ts";

const NOW = new Date("2026-09-12T00:00:00Z");
const SALT = "s";

function file(rows: Partial<ParsedFile["rows"][number]>[], status = "aktif"): ParsedFile {
  return {
    headerRow: 8,
    preamble: {
      sessionName: "Chariot Reservation Day 2",
      exportedAtRaw: "10 Sep 2026, 03.28",
      channel: "online", status, period: "All",
    },
    rows: rows.map((r, i) => ({
      sheetRow: 9 + i,
      orderId: `order${i}`,
      purchasedAtRaw: "31 Okt 2025, 20.08",
      fullName: "Budi Santoso",
      idType: "KTP",
      idNumber: "3404021502040001",
      email: `b${i}@example.com`,
      phoneRaw: `62882200478${String(10 + i)}`,
      genderRaw: null,
      tierLabel: "THE SUN : Day 2",
      ticketCode: `ticket${i}`,
      merchSize: null,
      ...r,
    })),
  };
}

test("plans one person, order and ticket per clean row", () => {
  const p = planImport(file([{}, {}]), SALT, NOW);
  assert.equal(p.people.length, 2);
  assert.equal(p.orders.length, 2);
  assert.equal(p.tickets.length, 2);
  assert.equal(p.stats.nik_decoded, 2);
  assert.equal(p.errors.length, 0);
});

test("a multi-ticket order becomes one order with several tickets", () => {
  // The real failure mode the orders/tickets split exists for.
  const p = planImport(file([
    { orderId: "same", ticketCode: "t1" },
    { orderId: "same", ticketCode: "t2", phoneRaw: "6288220047810" },
  ]), SALT, NOW);
  assert.equal(p.orders.length, 1);
  assert.equal(p.tickets.length, 2);
  assert.deepEqual(p.tickets.map((t) => t.artatix_order_id), ["same", "same"]);
});

test("the same buyer on two rows is one person", () => {
  const p = planImport(file([
    { phoneRaw: "6288220047866", ticketCode: "t1", orderId: "o1" },
    { phoneRaw: "6288220047866", ticketCode: "t2", orderId: "o2" },
  ]), SALT, NOW);
  assert.equal(p.people.length, 1);
  assert.equal(p.orders.length, 2);
});

test("an undecodable identity is not a row failure", () => {
  const p = planImport(file([{ idType: "SIM", idNumber: "12345" }]), SALT, NOW);
  assert.equal(p.errors.length, 0);
  assert.equal(p.stats.rows_imported, 1);
  assert.equal(p.stats.nik_decoded, 0);
  assert.partialDeepStrictEqual(p.people[0], {
    demographics_source: "undecodable", dob: null, gender: null, nik_hash: null,
  });
});

test("the all-zero NIK placeholder imports the person without demographics", () => {
  const p = planImport(file([{ idNumber: "0000000000000000" }]), SALT, NOW);
  assert.equal(p.errors.length, 0);
  assert.equal(p.people[0].demographics_source, "undecodable");
});

test("a decoded row never carries the raw NIK into the plan", () => {
  const p = planImport(file([{}]), SALT, NOW);
  assert.doesNotMatch(JSON.stringify(p), /3404021502040001/);
  assert.match(p.people[0].nik_hash ?? "", /^[0-9a-f]{64}$/);
});

test("rows that cannot identify a buyer are reported, not silently dropped", () => {
  const p = planImport(file([
    { phoneRaw: "-" },
    { fullName: null },
    { purchasedAtRaw: "garbage" },
    {},
  ]), SALT, NOW);
  assert.equal(p.stats.rows_total, 4);
  assert.equal(p.stats.rows_imported, 1);
  assert.equal(p.errors.length, 3);
  assert.deepEqual(p.errors.map((e) => e.row), [9, 10, 11]);
  assert.match(p.errors[0].reason, /phone/);
});

test("no error reason leaks a NIK", () => {
  const p = planImport(file([{ phoneRaw: null, idNumber: "3404021502040001" }]), SALT, NOW);
  assert.doesNotMatch(JSON.stringify(p.errors), /\d{16}/);
});

test("collects the tiers and sessions the file references", () => {
  const p = planImport(file([
    { tierLabel: "THE SUN : Day 2" },
    { tierLabel: "THE STRENGTH - Day 2", phoneRaw: "6288220047899" },
  ]), SALT, NOW);
  assert.deepEqual(p.tiers.map((t) => t.display_name).sort(), ["The Strength", "The Sun"]);
  assert.deepEqual(p.sessions, ["Day 2"]);
});

test("takes order status from the export's own filter row", () => {
  assert.equal(planImport(file([{}]), SALT, NOW).orders[0].status, "aktif");
  assert.equal(planImport(file([{}], "batal"), SALT, NOW).orders[0].status, "batal");
});

test("planning the same file twice produces an identical plan", () => {
  const a = planImport(file([{}, {}]), SALT, NOW);
  const b = planImport(file([{}, {}]), SALT, NOW);
  assert.deepEqual(a, b);
});

test("two different NIKs on one phone become one person without the doubtful demographics", () => {
  const p = planImport(file([
    { phoneRaw: "6288220047866", idNumber: "3404021502040001", ticketCode: "t1", orderId: "o1" },
    { phoneRaw: "6288220047866", idNumber: "3404025502040001", ticketCode: "t2", orderId: "o2" },
  ]), SALT, NOW);
  assert.equal(p.people.length, 1);
  assert.equal(p.people[0].needs_review, false);
  assert.deepEqual([p.people[0].dob, p.people[0].gender, p.people[0].nik_hash, p.people[0].demographics_source],
    [null, null, null, "undecodable"]);
});

const existing = (over: Partial<ExistingPerson> = {}): ExistingPerson => ({
  id: "p1", phone_e164: "+628111", full_name: "Budi", email: "old@x.id",
  nik_hash: "h1", demographics_source: "nik", ...over,
});
const incoming = (over: Partial<PlannedPerson> = {}): PlannedPerson => ({
  phone_e164: "+628222", email: "new@x.id", full_name: "Budi Santoso",
  dob: "2004-02-15", gender: "M", province_code: "34", regency_code: "3404",
  nik_hash: "h1", demographics_source: "nik", needs_review: false, ...over,
});
const opts = { isNewer: true, phoneTaken: false, conflict: false };

test("a newer purchase refreshes name, email and phone", () => {
  assert.deepEqual(personPatch(existing(), incoming(), opts), {
    full_name: "Budi Santoso", email: "new@x.id", phone_e164: "+628222",
  });
});

test("an older purchase only fills gaps — it can't roll contact details back", () => {
  assert.deepEqual(personPatch(existing(), incoming(), { ...opts, isNewer: false }), {});
  assert.deepEqual(
    personPatch(existing({ email: null }), incoming(), { ...opts, isNewer: false }),
    { email: "new@x.id" },
  );
});

test("keeps the phone when the new one already belongs to someone else", () => {
  const patch = personPatch(existing(), incoming(), { ...opts, phoneTaken: true });
  assert.equal(patch.phone_e164, undefined);
  assert.equal(patch.full_name, "Budi Santoso");
});

test("adopts the NIK and its demographics when the person had none", () => {
  const patch = personPatch(
    existing({ nik_hash: null, demographics_source: "undecodable" }),
    incoming(), { ...opts, isNewer: false },
  );
  assert.deepEqual(patch, {
    nik_hash: "h1", dob: "2004-02-15", gender: "M",
    province_code: "34", regency_code: "3404", demographics_source: "nik",
  });
});

test("never overwrites manually corrected demographics", () => {
  const patch = personPatch(existing({ demographics_source: "manual" }), incoming(), opts);
  assert.equal(patch.demographics_source, undefined);
  assert.equal(patch.dob, undefined);
});

test("a phone shared by a different NIK attaches the purchase but changes nothing", () => {
  assert.deepEqual(
    personPatch(existing({ nik_hash: "other" }), incoming(), { ...opts, conflict: true }),
    {},
  );
});

test("each ticket records its own holder, so companions on a group order aren't lost", () => {
  // One order, two ticket rows: the buyer and a companion with their own number.
  const p = planImport(file([
    { orderId: "group", phoneRaw: "6288220047811", idNumber: null, idType: null },
    { orderId: "group", phoneRaw: "6288220047899", idNumber: null, idType: null, fullName: "Sari" },
  ]), SALT, NOW);
  assert.equal(p.orders.length, 1);
  assert.equal(p.people.length, 2);
  assert.deepEqual(p.tickets.map((t) => t.holder_phone).sort(), ["+6288220047811", "+6288220047899"]);
});
