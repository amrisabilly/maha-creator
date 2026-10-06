import { test } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import { parseArtatixWorkbook, splitTierLabel, normalizeName, SHEET_NAME } from "./parse.ts";

const HEADER = ["No","Order Id","Tanggal Pembelian","Nama Lengkap","Jenis Identitas",
  "No. Identitas","Email","No Telepon","Gender","Kategori Tiket","Kode Tiket","Ukuran"];

function build(rows: unknown[][]) {
  const aoa: unknown[][] = [
    ["Data Pemilik Tiket | Artatix"],
    ["Chariot Reservation Day 2"],
    ["10 Sep 2026, 03.28"],
    ["Transaksi : online"],
    ["Status : Aktif"],
    ["Periode : All"],
    [],          // row 7 — absent in real exports, header lands on row 8
    HEADER,
    ...rows,
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), SHEET_NAME);
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

const ROW = (over: Record<number, unknown> = {}) => {
  const base: unknown[] = [1, "abc123def456", "31 Okt 2025, 20.08", "Raffasya Amelia",
    "KTP", "3404021502040001", "a@example.com", "6288220047866", "-",
    "THE SUN : Day 2", "0123456789abcdef", "-"];
  for (const [i, v] of Object.entries(over)) base[Number(i)] = v;
  return base;
};

test("finds the header on row 8 when row 7 is absent", () => {
  const p = parseArtatixWorkbook(build([ROW()]));
  assert.equal(p.headerRow, 8);
  assert.equal(p.rows.length, 1);
  assert.equal(p.rows[0].sheetRow, 9);
  assert.equal(p.rows[0].orderId, "abc123def456");
});

test("reads the preamble, including the export filters", () => {
  const { preamble } = parseArtatixWorkbook(build([ROW()]));
  assert.deepEqual(preamble, {
    sessionName: "Chariot Reservation Day 2",
    exportedAtRaw: "10 Sep 2026, 03.28",
    channel: "online",
    status: "aktif",
    period: "All",
  });
});

test("maps the '-' placeholders to null", () => {
  const [row] = parseArtatixWorkbook(build([ROW()])).rows;
  assert.equal(row.genderRaw, null);
  assert.equal(row.merchSize, null);
});

test("cleans up dirty names", () => {
  const [row] = parseArtatixWorkbook(build([ROW({ 3: "  raffasya   amelia " })])).rows;
  assert.equal(row.fullName, "Raffasya Amelia");
  assert.equal(normalizeName("BUDI SANTOSO"), "Budi Santoso");
  assert.equal(normalizeName("M. Rizky"), "M. Rizky"); // short initials survive
});

test("maps columns by header name, not by position", () => {
  // A reordered export must still parse.
  const shuffled = [...HEADER];
  const wb = XLSX.utils.book_new();
  const aoa: unknown[][] = [[], [], [], [], [], [], [], shuffled, ROW()];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), SHEET_NAME);
  const p = parseArtatixWorkbook(XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer);
  assert.equal(p.rows[0].ticketCode, "0123456789abcdef");
});

test("skips rows with no Order Id", () => {
  const p = parseArtatixWorkbook(build([ROW(), [null], ROW({ 1: null }), ROW({ 1: "second0order1" })]));
  assert.equal(p.rows.length, 2);
});

test("lowercases the email and keeps the phone verbatim", () => {
  const [row] = parseArtatixWorkbook(build([ROW({ 6: "A.User@Example.COM" })])).rows;
  assert.equal(row.email, "a.user@example.com");
  assert.equal(row.phoneRaw, "6288220047866");
});

test("throws a readable error when the header is missing entirely", () => {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["nothing"]]), SHEET_NAME);
  assert.throws(
    () => parseArtatixWorkbook(XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer),
    /header row/,
  );
});

test("splits both tier separators and strips the session suffix", () => {
  assert.deepEqual(splitTierLabel("THE SUN : Day 2"),
    { rawLabel: "THE SUN : Day 2", displayName: "The Sun", sessionName: "Day 2" });
  assert.deepEqual(splitTierLabel("THE STRENGTH - Day 2"),
    { rawLabel: "THE STRENGTH - Day 2", displayName: "The Strength", sessionName: "Day 2" });
  assert.deepEqual(splitTierLabel("GENERAL ADMISSION"),
    { rawLabel: "GENERAL ADMISSION", displayName: "General Admission", sessionName: null });
});

test("reads the session when it comes first", () => {
  // COS 25 labels lead with the day.
  assert.deepEqual(splitTierLabel("Day 2 - Silver Couple"),
    { rawLabel: "Day 2 - Silver Couple", displayName: "Silver Couple", sessionName: "Day 2" });
  assert.deepEqual(splitTierLabel("Hari 1 : VIP"),
    { rawLabel: "Hari 1 : VIP", displayName: "Vip", sessionName: "Hari 1" });
});

test("keeps a package suffix as part of the tier, not a session", () => {
  // Real COS 24 / COS 25 labels: each is a separately priced tier.
  const cases: [string, string][] = [
    ["Presale 1 : Circle (4pcs)", "Presale 1 · Circle (4Pcs)"],
    ["Presale 1 : Couple (2pcs)", "Presale 1 · Couple (2Pcs)"],
    ["LAWN - SOFA 6 Pax", "Lawn · Sofa 6 Pax"],
    ["RR - SOFA", "Rr · Sofa"],
    ["2 Day Pass - Gold Couple", "2 Day Pass · Gold Couple"],
    ["Early Stage- Gold 1 Day Pass", "Early Stage · Gold 1 Day Pass"],
  ];
  for (const [raw, displayName] of cases) {
    assert.deepEqual(splitTierLabel(raw), { rawLabel: raw, displayName, sessionName: null });
  }
  assert.notEqual(splitTierLabel("Presale 1").displayName, splitTierLabel("Presale 1 : Circle (4pcs)").displayName);
});

test("a hyphen inside a word is not a separator", () => {
  assert.deepEqual(splitTierLabel("E-Ticket VIP"),
    { rawLabel: "E-Ticket VIP", displayName: "E-Ticket Vip", sessionName: null });
});
