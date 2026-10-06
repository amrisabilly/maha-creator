import { test } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import { isYesplisWorkbook, parseYesplisTime, parseYesplisWorkbook, planYesplis } from "./yesplis.ts";

const HEADER = ["No", "Nama Pembeli", "Email Pembeli", "Nama Peserta", "Email Peserta", "Tanggal Lahir", "Jenis Kelamin",
  "Tiket Kategori", "Harga Sebelum Diskon", "Harga Tiket", "Invoice", "Booking ID", "Nama Penjual", "Tanggal Transaksi",
  "Status", "DiCheckin/Checkout Pada", "DiCheckin/Checkout Oleh", "Nomor HP Lengkap", "Nomor HP", "Kode Negara", "Kode Kupon", "URL Tags"];

// 46047.5 is 2026-01-25 12:00 Jakarta time; 36997 is 2001-04-16.
type R = Partial<Record<"buyer" | "buyerEmail" | "name" | "email" | "dob" | "gender" | "tier" | "price" | "invoice" | "booking" | "seller" | "at" | "status" | "checkin" | "phone", unknown>>;
function row(i: number, r: R) {
  return [i, r.buyer ?? "Budi Santoso", r.buyerEmail ?? "budi@example.test", r.name ?? "Budi Santoso", r.email ?? "budi@example.test",
    r.dob ?? 36997, r.gender ?? "Male", r.tier ?? "VIP PRESALE 1", "-", r.price ?? 150000, r.invoice ?? "INV-1", r.booking ?? `B-${i}`,
    r.seller ?? "Yesplis", r.at ?? 46047.5, r.status ?? "Belum Checkin", r.checkin ?? "-", "-", "phone" in r ? r.phone : "+6281200000001", null, "+62", "-", "-"];
}
function workbook(rows: R[]) {
  const aoa = [["Nama Event: Land Of Koplo 2026"], ["Nama Penyelenggara: Test"], ["Dieksport Pada: 06 Okt 2026"],
    ["Dieksport Oleh: Test"], ["Tipe Report: Daftar Pengunjung Aktif"], [], HEADER, ...rows.map((r, i) => row(i + 1, r))];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), "Daftar Pengunjung Aktif");
  return wb;
}
const plan = (rows: R[]) => planYesplis(parseYesplisWorkbook(workbook(rows)));

test("recognises a Yesplis attendee export and reads its event", () => {
  const wb = workbook([{}]);
  assert.equal(isYesplisWorkbook(wb), true);
  const f = parseYesplisWorkbook(wb);
  assert.equal(f.eventName, "Land Of Koplo 2026");
  assert.equal(f.headerRow, 7);
});

test("prices each tier from the file, by the price most tickets sold at", () => {
  const p = plan([{ tier: "EARLY BIRD", price: 80000 }, { tier: "EARLY BIRD", price: 80000, booking: "x" },
    { tier: "EARLY BIRD", price: 0, booking: "y" }, { tier: "INVITATION", price: 0, booking: "z" }]);
  assert.deepEqual(p.tiers.map((t) => [t.raw_label, t.display_name, t.price_idr]).sort(),
    [["EARLY BIRD", "Early Bird", 80000], ["INVITATION", "Invitation", 0]]);
});

test("one order per invoice, one ticket per booking ID, times in Jakarta time", () => {
  const p = plan([{}, { booking: "B-2", name: "Sari Dewi", email: "sari@example.test", phone: "+6281200000002" }]);
  assert.equal(p.orders.length, 1);
  assert.equal(p.tickets.length, 2);
  assert.equal(p.orders[0].artatix_order_id, "yesplis:INV-1");
  assert.equal(p.orders[0].purchased_at, "2026-01-25T05:00:00.000Z");
});

test("each attendee is a person with their own birthday and gender; the order is the buyer's", () => {
  const p = plan([{}, { booking: "B-2", name: "Sari Dewi", email: "budi@example.test", gender: "Female", phone: "+6281200000002" }]);
  const sari = p.people.find((x) => x.full_name === "Sari Dewi")!;
  assert.deepEqual([sari.phone_e164, sari.gender, sari.dob, sari.demographics_source], ["+6281200000002", "F", "2001-04-16", "platform"]);
  assert.equal(p.orders[0].buyer_key, "+6281200000001");
  assert.deepEqual(p.tickets.map((t) => t.holder_key).sort(), ["+6281200000001", "+6281200000002"]);
});

test("a buyer is matched to their own ticket despite a differently typed name", () => {
  const p = plan([{ buyer: "M. Rizki", name: "Muhammad Rizki" }]);
  assert.equal(p.orders[0].buyer_key, "+6281200000001");
  assert.equal(p.people.length, 1);
  const short = plan([{ buyer: "Rizki", name: "Muhammad Rizki" }]);
  assert.equal(short.people.length, 1);
});

test("a buyer who only bought for others becomes a person identified by email", () => {
  const p = plan([{ buyer: "Ibu Ani", buyerEmail: "ani@example.test", name: "Andi Putra", email: "andi@example.test" }]);
  assert.equal(p.orders[0].buyer_key, "email:ani@example.test");
  assert.deepEqual(p.people.map((x) => x.key).sort(), ["+6281200000001", "email:ani@example.test"]);
});

test("an attendee without a phone is identified by email; with neither, the row is reported", () => {
  const p = plan([{ phone: null }, { booking: "B-2", phone: null, email: "", name: "Tanpa Kontak", buyer: "Tanpa Kontak", invoice: "INV-2" }]);
  assert.equal(p.people[0].key, "email:budi@example.test");
  assert.equal(p.people[0].phone_e164, null);
  assert.equal(p.errors.length, 1);
  assert.match(p.errors[0].reason, /no phone number or email/);
});

test("an implausible birthday is dropped and reported; gender is kept", () => {
  const p = plan([{ dob: 46000 }]);
  assert.equal(p.people[0].dob, null);
  assert.equal(p.people[0].gender, "M");
  assert.equal(p.demographics_failures.length, 1);
});

test("check-ins and counter sales are read", () => {
  const p = plan([{ status: "Check In", checkin: "Saturday, 09 May 2026 18:30", seller: "nadhira salwa" }]);
  assert.equal(p.tickets[0].checked_in_at, "2026-05-09T11:30:00.000Z");
  assert.equal(p.orders[0].channel, "offline");
  assert.equal(parseYesplisTime("25 Jan 2026, 15:27")?.toISOString(), "2026-01-25T08:27:00.000Z");
});

test("a city question column gives attendees a province; an unknown city is reported", () => {
  const aoa = [["Nama Event: Land Of Koplo 2026"], [], [...HEADER, "Kota Domisili"],
    [...row(1, {}), "Kab. Sleman"], [...row(2, { booking: "B-2", name: "Sari Dewi", phone: "+6281200000002" }), "Atlantis"]];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), "Daftar Pengunjung Aktif");
  const file = parseYesplisWorkbook(wb);
  assert.equal(file.cityColumn, "Kota Domisili");
  const p = planYesplis(file);
  assert.equal(p.people.find((x) => x.full_name === "Budi Santoso")!.province_code, "34");
  assert.equal(p.people.find((x) => x.full_name === "Sari Dewi")!.province_code, null);
  assert.ok(p.demographics_failures.some((f) => /Atlantis/.test(f.reason)));
});

test("an export without a city column leaves regions empty", () => {
  assert.equal(parseYesplisWorkbook(workbook([{}])).cityColumn, null);
});
