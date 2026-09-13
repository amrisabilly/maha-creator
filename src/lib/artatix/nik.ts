import { createHash } from "node:crypto";

/**
 * KTP (NIK) decoding — PRD §4.
 *
 * The raw NIK is mined for date of birth, gender and region, hashed for dedup,
 * and then DROPPED. It is never returned from this module, never persisted,
 * never logged, and never placed in an error message.
 *
 *   33 28 02 54 02 02 0005
 *   │  │  │  │  │  │  └── serial
 *   │  │  │  │  │  └───── birth year (2 digits)
 *   │  │  │  │  └──────── birth month
 *   │  │  │  └─────────── birth day; if > 40, subtract 40 and gender = female
 *   │  │  └────────────── district (kecamatan)
 *   │  └───────────────── regency (kabupaten/kota)
 *   └──────────────────── province
 */

/** Valid province codes. Mirrors the seed in supabase/migrations/0004_seed_regions.sql. */
export const PROVINCE_CODES = new Set([
  "11", "12", "13", "14", "15", "16", "17", "18", "19", "21",
  "31", "32", "33", "34", "35", "36",
  "51", "52", "53",
  "61", "62", "63", "64", "65",
  "71", "72", "73", "74", "75", "76",
  "81", "82",
  "91", "92", "94", "95", "96", "97",
]);

const MIN_AGE = 15;
const MAX_AGE = 75;

export type NikDecoded = {
  ok: true;
  dob: string;            // 'YYYY-MM-DD'
  gender: "M" | "F";
  provinceCode: string;   // '34'
  regencyCode: string;    // '3404'
  hash: string;
};

/** A failed decode is a normal outcome, not an error (PRD §4). */
export type NikFailed = { ok: false; reason: string };

export type NikResult = NikDecoded | NikFailed;

function yearsBetween(dob: Date, now: Date): number {
  let age = now.getUTCFullYear() - dob.getUTCFullYear();
  const before =
    now.getUTCMonth() < dob.getUTCMonth() ||
    (now.getUTCMonth() === dob.getUTCMonth() && now.getUTCDate() < dob.getUTCDate());
  if (before) age -= 1;
  return age;
}

/**
 * Decodes a KTP number. `salt` comes from an environment secret.
 * Reasons are deliberately shape-only so no digits can leak into a batch report.
 */
export function decodeNik(raw: string, salt: string, now = new Date()): NikResult {
  const nik = (raw ?? "").trim();

  if (!/^\d{16}$/.test(nik)) {
    return { ok: false, reason: nik.length === 16 ? "contains non-digits" : `wrong length (${nik.length}, expected 16)` };
  }

  const provinceCode = nik.slice(0, 2);
  if (!PROVINCE_CODES.has(provinceCode)) {
    // Catches the all-zero placeholders seen in real exports.
    return { ok: false, reason: `unknown province code ${provinceCode}` };
  }

  let day = Number(nik.slice(6, 8));
  const gender: "M" | "F" = day > 40 ? "F" : "M";
  if (day > 40) day -= 40;

  const month = Number(nik.slice(8, 10));
  if (day < 1 || day > 31 || month < 1 || month > 12) {
    return { ok: false, reason: "birth day/month out of range" };
  }

  const yy = Number(nik.slice(10, 12));
  const pivot = now.getUTCFullYear() - 2000;
  const year = yy <= pivot ? 2000 + yy : 1900 + yy;

  const dob = new Date(Date.UTC(year, month - 1, day));
  if (dob.getUTCMonth() !== month - 1 || dob.getUTCDate() !== day) {
    return { ok: false, reason: "impossible birth date" };
  }

  const age = yearsBetween(dob, now);
  if (age < MIN_AGE || age > MAX_AGE) {
    return { ok: false, reason: `implausible age (${age})` };
  }

  return {
    ok: true,
    dob: dob.toISOString().slice(0, 10),
    gender,
    provinceCode,
    regencyCode: nik.slice(0, 4),
    hash: hashNik(nik, salt),
  };
}

export function hashNik(nik: string, salt: string): string {
  if (!salt) throw new Error("NIK_HASH_SALT is not set");
  return createHash("sha256").update(salt).update(nik).digest("hex");
}
