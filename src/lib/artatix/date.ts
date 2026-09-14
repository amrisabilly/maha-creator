// Artatix writes Indonesian dates: "31 Okt 2025, 20.08" — abbreviated month
// names and a "." time separator. Some exports also carry seconds
// ("09 Okt 2024, 07.06.05"); seconds are optional and otherwise ignored.
// Timestamps are local Jakarta time.

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, mei: 5, jun: 6,
  jul: 7, agu: 8, sep: 9, okt: 10, nov: 11, des: 12,
};

/** Every Artatix venue so far is WIB. Change here if an event runs in WITA/WIT. */
export const JAKARTA_OFFSET = "+07:00";

const RE = /^(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})(?:[,\s]+(\d{1,2})[.:](\d{2})(?:[.:](\d{2}))?)?$/;

/** Parses an Artatix timestamp, or returns null if it is not one. */
export function parseIndonesianDate(raw: string | null | undefined): Date | null {
  if (!raw) return null;
  const m = RE.exec(raw.trim());
  if (!m) return null;

  const [, d, monthName, y, hh, mm, ss] = m;
  const month = MONTHS[monthName.toLowerCase()];
  if (!month) return null;

  const day = Number(d);
  if (day < 1 || day > 31) return null;

  const iso = `${y}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`
    + `T${(hh ?? "00").padStart(2, "0")}:${mm ?? "00"}:${ss ?? "00"}${JAKARTA_OFFSET}`;

  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;

  // Rejects a real-looking but impossible date such as "31 Feb 2025".
  if (date.getUTCDate() !== day && date.getUTCDate() !== day - 1) return null;
  return date;
}
