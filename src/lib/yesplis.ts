// Yesplis "Daftar Pengunjung Aktif" exports → the same ImportPlan an Artatix
// file produces. SERVER ONLY for parsing (SheetJS); planning is pure.
//
// Unlike Artatix, a Yesplis row carries the ticket's price, the attendee's own
// birthday, gender and (usually) phone, and the gate check-in — but no NIK. So
// tiers are priced from the file, demographics come from the attendee
// ("platform"), and people are identified by phone, or by email when the
// attendee left no phone. Email alone can't tell companions apart: most group
// orders reuse the buyer's email for every attendee.
import * as XLSX from "xlsx";
import { normalizePhone } from "./artatix/phone.ts";
import { normalizeName } from "./artatix/parse.ts";
import { provinceFromCity } from "./city-province.ts";
import type { ImportError, ImportPlan, PlannedOrder, PlannedPerson, PlannedTicket, PlannedTier } from "./import.ts";

export const YESPLIS_SHEET = "Daftar Pengunjung Aktif";

const COLUMNS = {
  buyerName: "Nama Pembeli", buyerEmail: "Email Pembeli",
  name: "Nama Peserta", email: "Email Peserta", dob: "Tanggal Lahir", gender: "Jenis Kelamin",
  tier: "Tiket Kategori", price: "Harga Tiket", invoice: "Invoice", booking: "Booking ID",
  seller: "Nama Penjual", purchasedAt: "Tanggal Transaksi", status: "Status",
  checkedInAt: "DiCheckin/Checkout Pada", phone: "Nomor HP Lengkap",
} as const;
type Col = keyof typeof COLUMNS;

/**
 * An optional checkout question for the attendee's city. Yesplis puts custom
 * questions in extra columns headed with the question text.
 */
const CITY_HEADER = /^(kota|kabupaten|kota\s*\/\s*kabupaten|kabupaten\s*\/\s*kota|kota domisili|domisili|asal kota|kota asal|city|kota tinggal)\b/i;

export type YesplisRow = { sheetRow: number; city?: unknown } & Record<Col, unknown>;
export type YesplisFile = {
  format: "yesplis";
  eventName: string | null;
  exportedAtRaw: string | null;
  headerRow: number;
  /** The city question's column header, when the export has one. */
  cityColumn?: string | null;
  rows: YesplisRow[];
};

/** True when a workbook is a Yesplis attendee export rather than an Artatix one. */
export function isYesplisWorkbook(wb: XLSX.WorkBook) {
  if (wb.SheetNames.includes(YESPLIS_SHEET)) return true;
  const grid = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[wb.SheetNames[0]], { header: 1, blankrows: false });
  return grid.slice(0, 15).some((r) => r.some((c) => String(c ?? "").trim() === COLUMNS.tier));
}

export function parseYesplisWorkbook(wb: XLSX.WorkBook): YesplisFile {
  const sheet = wb.Sheets[YESPLIS_SHEET] ?? wb.Sheets[wb.SheetNames[0]];
  const grid = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, defval: null, blankrows: true });
  const headerIdx = grid.findIndex((r) => r?.some((c) => String(c ?? "").trim() === COLUMNS.tier));
  if (headerIdx === -1) throw new Error(`Couldn't find the header row (a "${COLUMNS.tier}" column) in this Yesplis file`);
  const header = grid[headerIdx].map((c) => String(c ?? "").trim());
  const at = Object.fromEntries(Object.entries(COLUMNS).map(([k, label]) => [k, header.indexOf(label)])) as Record<Col, number>;
  const known = new Set<string>(Object.values(COLUMNS));
  const cityAt = header.findIndex((h) => !known.has(h) && CITY_HEADER.test(h));
  const missing = (Object.keys(COLUMNS) as Col[]).filter((k) => at[k] === -1 && !["dob", "gender", "phone", "checkedInAt", "seller"].includes(k));
  if (missing.length) throw new Error(`This Yesplis file is missing: ${missing.map((k) => COLUMNS[k]).join(", ")}`);

  const preamble = grid.slice(0, headerIdx).map((r) => String(r?.[0] ?? "").trim()).filter(Boolean);
  const after = (prefix: string) => preamble.find((l) => l.startsWith(prefix))?.slice(prefix.length).trim() ?? null;
  const rows: YesplisRow[] = [];
  grid.slice(headerIdx + 1).forEach((r, i) => {
    if (!r || r.every((c) => c == null || c === "")) return;
    const row = { sheetRow: headerIdx + 2 + i } as YesplisRow;
    for (const k of Object.keys(COLUMNS) as Col[]) row[k] = at[k] === -1 ? null : r[at[k]];
    if (cityAt !== -1) row.city = r[cityAt];
    rows.push(row);
  });
  return {
    format: "yesplis",
    eventName: after("Nama Event:"),
    exportedAtRaw: preamble.find((l) => /^Dieksport (Pada|Tanggal)/i.test(l)) ?? preamble[2] ?? null,
    headerRow: headerIdx + 1,
    cityColumn: cityAt === -1 ? null : header[cityAt],
    rows,
  };
}

// ------------------------------------------------------------------ planning

const text = (v: unknown) => {
  const s = String(v ?? "").trim().replace(/\s+/g, " ");
  return s === "" || s === "-" ? null : s;
};
const DAY = 864e5;
/** Yesplis times are Jakarta local time (UTC+7). */
const WIB = 7 * 3600e3;

/** A spreadsheet serial (local Jakarta time) → UTC Date. */
function fromSerial(v: unknown): Date | null {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n) || n < 20000 || n > 80000) return null;
  return new Date(Date.UTC(1899, 11, 30) + n * DAY - WIB);
}

const MONTHS: Record<string, number> = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, mei: 4, jun: 5, jul: 6,
  aug: 7, agu: 7, agt: 7, sep: 8, oct: 9, okt: 9, nov: 10, dec: 11, des: 11 };

/** "Saturday, 09 May 2026 10:23" (Jakarta time), a serial, or nothing. */
export function parseYesplisTime(v: unknown): Date | null {
  if (typeof v === "number") return fromSerial(v);
  const s = text(v);
  if (!s) return null;
  const m = /(\d{1,2})\s+([A-Za-z]{3})[A-Za-z]*\s+(\d{4})(?:[,\s]+(\d{1,2})[:.](\d{2}))?/.exec(s);
  if (!m || MONTHS[m[2].toLowerCase()] === undefined) return null;
  return new Date(Date.UTC(+m[3], MONTHS[m[2].toLowerCase()], +m[1], +(m[4] ?? 0), +(m[5] ?? 0)) - WIB);
}

/** Birthday as YYYY-MM-DD, or null when missing or implausible (under 10 or over 90 at purchase). */
function birthday(v: unknown, at: Date): { dob: string | null; implausible: boolean } {
  let d: Date | null = null;
  if (typeof v === "number") d = new Date(Date.UTC(1899, 11, 30) + v * DAY);
  else if (text(v)) {
    const s = text(v)!;
    const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s), dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(s);
    if (iso) d = new Date(Date.UTC(+iso[1], +iso[2] - 1, +iso[3]));
    else if (dmy) d = new Date(Date.UTC(+dmy[3], +dmy[2] - 1, +dmy[1]));
    else d = parseYesplisTime(s);
  }
  if (!d || Number.isNaN(d.getTime())) return { dob: null, implausible: false };
  const age = (at.getTime() - d.getTime()) / (365.25 * DAY);
  if (age < 10 || age > 90) return { dob: null, implausible: true };
  return { dob: d.toISOString().slice(0, 10), implausible: false };
}

const ONLINE_SELLERS = new Set(["yesplis", "yesplis store"]);
/** Letters only, lower-case: "M. Rizki " and "m rizki" compare equal. */
const compact = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z]/g, "");
/** "M. Rizki" and "Muhammad Rizki": same last name, same first initial, both longer than one word. */
function sameInitialAndSurname(a: string, b: string) {
  const words = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z\s]/g, " ").split(/\s+/).filter(Boolean);
  const x = words(a), y = words(b);
  return x.length > 1 && y.length > 1 && x.at(-1)!.length >= 3 && x.at(-1) === y.at(-1) && x[0][0] === y[0][0];
}

export function planYesplis(file: YesplisFile): ImportPlan {
  const errors: ImportError[] = [];
  const demographicsFailures: ImportError[] = [];
  const people = new Map<string, PlannedPerson>();
  const orders = new Map<string, PlannedOrder>();
  const tickets = new Map<string, PlannedTicket>();
  const prices = new Map<string, Map<number, number>>();
  // Per invoice: the buyer as typed, and the attendees on it, to find which attendee is the buyer.
  const invoiceBuyer = new Map<string, { name: string | null; email: string | null }>();
  const invoiceAttendees = new Map<string, { key: string; name: string }[]>();
  /** "name|email" → person key, for buyers whose own ticket is on another order. */
  const attendeeByNameEmail = new Map<string, string>();

  const keep = (key: string, p: PlannedPerson) => {
    const seen = people.get(key);
    if (!seen) { people.set(key, p); return; }
    // Same person on several rows: fill gaps, never blank what's known.
    people.set(key, { ...seen,
      email: seen.email ?? p.email, phone_e164: seen.phone_e164 ?? p.phone_e164,
      province_code: seen.province_code ?? p.province_code,
      ...(seen.dob || seen.gender ? {} : { dob: p.dob, gender: p.gender, demographics_source: p.demographics_source }) });
  };

  for (const r of file.rows) {
    const fail = (reason: string) => errors.push({ row: r.sheetRow, reason });
    const invoice = text(r.invoice), booking = text(r.booking), tier = text(r.tier);
    const name = normalizeName(r.name), email = text(r.email)?.toLowerCase() ?? null;
    if (!invoice) { fail("no invoice number"); continue; }
    if (!booking) { fail("no booking ID"); continue; }
    if (!tier) { fail("no ticket category"); continue; }
    if (!name) { fail("no attendee name"); continue; }
    const purchasedAt = parseYesplisTime(r.purchasedAt);
    if (!purchasedAt) { fail(`unparseable transaction date "${text(r.purchasedAt) ?? ""}"`); continue; }
    const phone = normalizePhone(text(r.phone));
    if (!phone && !email) { fail("no phone number or email — cannot identify the attendee"); continue; }

    const key = phone ?? `email:${email}`;
    const { dob, implausible } = birthday(r.dob, purchasedAt);
    if (implausible) demographicsFailures.push({ row: r.sheetRow, reason: "birthday gives an implausible age — ignored" });
    const g = text(r.gender)?.toLowerCase();
    const gender = g === "male" || g === "laki-laki" || g === "m" ? "M" : g === "female" || g === "perempuan" || g === "f" ? "F" : null;
    const city = text(r.city);
    const province = city ? provinceFromCity(city) : null;
    if (city && !province) demographicsFailures.push({ row: r.sheetRow, reason: `city "${city}" not recognised — region left empty` });
    keep(key, { key, phone_e164: phone, email, full_name: name, dob, gender, province_code: province, regency_code: null,
      nik_hash: null, demographics_source: dob || gender || province ? "platform" : "undecodable", needs_review: false });

    if (!invoiceBuyer.has(invoice)) {
      invoiceBuyer.set(invoice, { name: normalizeName(r.buyerName), email: text(r.buyerEmail)?.toLowerCase() ?? null });
    }
    (invoiceAttendees.get(invoice) ?? invoiceAttendees.set(invoice, []).get(invoice)!).push({ key, name });
    if (email) attendeeByNameEmail.set(`${compact(name)}|${email}`, key);

    const id = `yesplis:${invoice}`;
    if (!orders.has(id)) {
      orders.set(id, { artatix_order_id: id, phone_e164: null, purchased_at: purchasedAt.toISOString(),
        channel: ONLINE_SELLERS.has(text(r.seller)?.toLowerCase() ?? "yesplis") ? "online" : "offline", status: "aktif" });
    }
    const price = Number(r.price);
    if (Number.isFinite(price)) {
      const m = prices.get(tier) ?? new Map<number, number>();
      m.set(price, (m.get(price) ?? 0) + 1);
      prices.set(tier, m);
    }
    const checked = text(r.status)?.toLowerCase().startsWith("check in") ? parseYesplisTime(r.checkedInAt) : null;
    tickets.set(booking, { ticket_code: `yesplis:${booking}`, artatix_order_id: id, tier_raw_label: tier,
      session_name: null, merch_size: null, holder_phone: phone, holder_key: key,
      checked_in_at: checked?.toISOString() ?? null });
  }

  // The order belongs to its buyer. Usually the buyer is one of the attendees,
  // though the name is often typed differently ("M. Rizki" / "Muhammad Rizki"):
  // match exactly, then ignoring spacing and punctuation, then by one name
  // containing the other, then their own ticket on another order. A buyer who
  // bought only for others becomes a person identified by email.
  for (const [invoice, buyer] of invoiceBuyer) {
    const order = orders.get(`yesplis:${invoice}`)!;
    const attendees = invoiceAttendees.get(invoice) ?? [];
    const b = compact(buyer.name ?? "");
    const found = (b && (attendees.find((a) => compact(a.name) === b)
      ?? attendees.find((a) => { const c = compact(a.name); return Math.min(c.length, b.length) >= 4 && (c.includes(b) || b.includes(c)); })
      ?? attendees.find((a) => sameInitialAndSurname(a.name, buyer.name ?? ""))))
      || undefined;
    const elsewhere = b && buyer.email ? attendeeByNameEmail.get(`${b}|${buyer.email}`) : undefined;
    if (found) order.buyer_key = found.key;
    else if (elsewhere) order.buyer_key = elsewhere;
    else if (buyer.email) {
      const bk = `email:${buyer.email}`;
      order.buyer_key = bk;
      keep(bk, { key: bk, phone_e164: null, email: buyer.email, full_name: buyer.name ?? buyer.email, dob: null, gender: null,
        province_code: null, regency_code: null, nik_hash: null, demographics_source: "undecodable", needs_review: false });
    } else order.buyer_key = attendees[0]?.key;
  }
  const used = new Set([...orders.values()].map((o) => o.buyer_key).concat([...tickets.values()].map((t) => t.holder_key)));
  for (const k of [...people.keys()]) if (!used.has(k)) people.delete(k);

  const tiers: PlannedTier[] = [...prices].map(([raw, counts]) => ({
    raw_label: raw, display_name: normalizeName(raw) ?? raw,
    // The price most tickets in the tier sold at.
    price_idr: [...counts].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0],
  }));

  return {
    people: [...people.values()],
    orders: [...orders.values()],
    tickets: [...tickets.values()],
    tiers,
    sessions: [],
    errors,
    demographics_failures: demographicsFailures,
    stats: {
      rows_total: file.rows.length,
      rows_imported: tickets.size,
      rows_skipped: errors.length,
      rows_failed: errors.length,
      nik_decoded: 0,
      people_in_file: people.size,
    },
  };
}
