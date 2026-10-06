// Artatix XLSX parsing. SERVER ONLY — SheetJS never ships to the browser.
import * as XLSX from "xlsx";

export const SHEET_NAME = "Order Data";

/** A "-" in an Artatix export is a placeholder, not a value (PRD §3.3). */
function clean(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v).trim().replace(/\s+/g, " ");
  return s === "" || s === "-" ? null : s;
}

/**
 * Names arrive with trailing spaces and inconsistent case ("raffasya amelia ").
 * Initials are left alone; everything else is title-cased.
 */
const INITIAL = /^(?:[A-Za-z]\.)+$|^[A-Za-z]$/;   // "M.", "A.B.", "R"

export function normalizeName(v: unknown): string | null {
  const s = clean(v);
  if (!s) return null;
  return s
    .split(" ")
    .map((w) =>
      INITIAL.test(w)
        ? w.toUpperCase()
        : w.replace(/[\p{L}]+/gu, (p) => p[0].toUpperCase() + p.slice(1).toLowerCase()),
    )
    .join(" ");
}

/** A day of a multi-day event. "2 Day Pass" spans days, so it is a tier. */
const SESSION = /^(?:day|hari)\s*\d+$/i;

/**
 * Labels are two parts joined by ":" or "-", in either order, and the second
 * part isn't always a session:
 *   "THE SUN : Day 2"            tier, session
 *   "Day 2 - Silver Couple"      session, tier
 *   "Presale 1 : Circle (4pcs)"  tier and its package — one tier, no session
 * Only a part that looks like a day is taken as the session; otherwise the
 * whole label names the tier, so differently priced packages stay distinct.
 * A hyphen inside a word ("E-Ticket") is not a separator.
 */
export function splitTierLabel(raw: string): {
  rawLabel: string;
  displayName: string;
  sessionName: string | null;
} {
  const rawLabel = raw.trim().replace(/\s+/g, " ");
  const m = /^(.+?)(?:\s*:\s*|\s+-\s*|\s*-\s+)(.+)$/.exec(rawLabel);
  const name = (s: string) => normalizeName(s) ?? s;
  if (!m) return { rawLabel, displayName: name(rawLabel), sessionName: null };
  const [, first, second] = m;
  if (SESSION.test(second)) return { rawLabel, displayName: name(first), sessionName: second };
  if (SESSION.test(first)) return { rawLabel, displayName: name(second), sessionName: first };
  return { rawLabel, displayName: `${name(first)} · ${name(second)}`, sessionName: null };
}

export type Preamble = {
  sessionName: string | null;
  exportedAtRaw: string | null;
  channel: string | null;  // 'online' | 'offline' | 'all'
  status: string | null;   // 'aktif' | 'batal' | 'all'
  period: string | null;
};

export type ArtatixRow = {
  sheetRow: number;        // 1-based row number in the file, for error reports
  orderId: string;
  purchasedAtRaw: string | null;
  fullName: string | null;
  idType: string | null;   // 'KTP' | 'SIM' | 'PASSPORT'
  idNumber: string | null; // raw NIK — consumed by the importer, never stored
  email: string | null;
  phoneRaw: string | null;
  genderRaw: string | null;
  tierLabel: string | null;
  ticketCode: string | null;
  merchSize: string | null;
};

export type ParsedFile = { preamble: Preamble; rows: ArtatixRow[]; headerRow: number };

const COLUMNS = {
  orderId: "Order Id",
  purchasedAtRaw: "Tanggal Pembelian",
  fullName: "Nama Lengkap",
  idType: "Jenis Identitas",
  idNumber: "No. Identitas",
  email: "Email",
  phoneRaw: "No Telepon",
  genderRaw: "Gender",
  tierLabel: "Kategori Tiket",
  ticketCode: "Kode Tiket",
  merchSize: "Ukuran",
} as const;

function afterColon(v: unknown): string | null {
  const s = clean(v);
  if (!s) return null;
  const i = s.indexOf(":");
  return i === -1 ? s : clean(s.slice(i + 1));
}

export function parseArtatixWorkbook(buf: Buffer | ArrayBuffer): ParsedFile {
  const wb = XLSX.read(buf, { type: "buffer", cellDates: false, raw: false });
  const sheet = wb.Sheets[SHEET_NAME] ?? wb.Sheets[wb.SheetNames[0]];
  if (!sheet) throw new Error("No worksheet found in this file");

  const grid = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    raw: false,
    defval: null,
    blankrows: true,
  });

  // The preamble occupies rows 1-6, column A only.
  const cellA = (i: number) => clean(grid[i]?.[0]);
  const preamble: Preamble = {
    sessionName: cellA(1),
    exportedAtRaw: cellA(2),
    channel: afterColon(grid[3]?.[0])?.toLowerCase() ?? null,
    status: afterColon(grid[4]?.[0])?.toLowerCase() ?? null,
    period: afterColon(grid[5]?.[0]),
  };

  // The header row is NOT at a fixed offset. Real exports omit row 7 entirely,
  // putting the header on row 8 — so find it by looking for "Order Id".
  const headerIdx = grid.findIndex((r) =>
    Array.isArray(r) && r.some((c) => clean(c) === COLUMNS.orderId),
  );
  if (headerIdx === -1) {
    throw new Error(`Could not find the header row (no "${COLUMNS.orderId}" column)`);
  }

  const header = (grid[headerIdx] ?? []).map((c) => clean(c));
  const at = (name: string) => header.indexOf(name);
  const idx = Object.fromEntries(
    Object.entries(COLUMNS).map(([k, label]) => [k, at(label)]),
  ) as Record<keyof typeof COLUMNS, number>;

  if (idx.orderId === -1 || idx.ticketCode === -1) {
    throw new Error("This export is missing the Order Id or Kode Tiket column");
  }

  const pick = (row: unknown[], i: number) => (i === -1 ? null : clean(row[i]));

  const rows: ArtatixRow[] = [];
  for (let i = headerIdx + 1; i < grid.length; i++) {
    const row = grid[i];
    if (!Array.isArray(row)) continue;
    const orderId = pick(row, idx.orderId);
    if (!orderId) continue; // trailing blank or total row

    rows.push({
      sheetRow: i + 1,
      orderId,
      purchasedAtRaw: pick(row, idx.purchasedAtRaw),
      fullName: normalizeName(row[idx.fullName]),
      idType: pick(row, idx.idType)?.toUpperCase() ?? null,
      idNumber: pick(row, idx.idNumber),
      email: pick(row, idx.email)?.toLowerCase() ?? null,
      phoneRaw: pick(row, idx.phoneRaw),
      genderRaw: pick(row, idx.genderRaw),
      tierLabel: pick(row, idx.tierLabel),
      ticketCode: pick(row, idx.ticketCode),
      merchSize: pick(row, idx.merchSize),
    });
  }

  return { preamble, rows, headerRow: headerIdx + 1 };
}
