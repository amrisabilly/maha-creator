// Turns a parsed Artatix file into a plan: the rows that would be written, plus
// the batch statistics. Pure and synchronous — all I/O lives in applyPlan.
//
// Re-import safety is the database's job, not this module's: tickets are keyed
// on ticket_code (primary key) and orders on artatix_order_id (unique), so
// applying the same plan twice writes nothing new.
import { decodeNik } from "./artatix/nik.ts";
import { normalizePhone } from "./artatix/phone.ts";
import { parseIndonesianDate } from "./artatix/date.ts";
import { splitTierLabel, type ParsedFile } from "./artatix/parse.ts";

export type PlannedPerson = {
  /** Identity within the plan: the phone for Artatix; the phone or else "email:…" for Yesplis. */
  key?: string;
  /** Artatix always has one; a Yesplis attendee may not, and is then matched by email. */
  phone_e164: string | null;
  email: string | null;
  full_name: string;
  dob: string | null;
  gender: "M" | "F" | null;
  province_code: string | null;
  regency_code: string | null;
  nik_hash: string | null;
  /** "platform": birthday and gender typed by the attendee at checkout (Yesplis). */
  demographics_source: "nik" | "undecodable" | "platform";
  /** Two different NIKs shared this phone — kept as one person, flagged for a human. */
  needs_review: boolean;
};

export type PlannedOrder = {
  artatix_order_id: string;
  phone_e164: string | null;   // resolved to person_id at apply time
  /** The buyer's person key, when it isn't simply the phone. */
  buyer_key?: string;
  purchased_at: string;        // ISO
  channel: string | null;
  status: "aktif" | "batal";
};

export type PlannedTicket = {
  ticket_code: string;
  artatix_order_id: string;
  tier_raw_label: string | null;
  session_name: string | null;
  merch_size: string | null;
  /** The phone on this ticket's row: on a group order, often a companion's, not the buyer's. */
  holder_phone: string | null;
  /** The holder's person key, when it isn't simply the phone. */
  holder_key?: string;
  /** When the ticket was scanned at the gate, if the export says. */
  checked_in_at?: string | null;
};

/** price_idr: set when the export carries prices (Yesplis); never overwrites one entered by hand. */
export type PlannedTier = { raw_label: string; display_name: string; price_idr?: number | null };

export type ImportStats = {
  rows_total: number;
  rows_imported: number;
  rows_skipped: number;
  rows_failed: number;
  nik_decoded: number;
  people_in_file: number;
};

export type ImportError = { row: number; reason: string };

export type ImportPlan = {
  people: PlannedPerson[];
  orders: PlannedOrder[];
  tickets: PlannedTicket[];
  tiers: PlannedTier[];
  sessions: string[];
  stats: ImportStats;
  errors: ImportError[];
  /** Why a KTP could not be decoded. Not row failures — the buyer still imports. */
  demographics_failures: ImportError[];
};

/** The export's own filter row says whether these orders are active or cancelled. */
function statusFromPreamble(s: string | null): "aktif" | "batal" {
  return s === "batal" ? "batal" : "aktif";
}

export function planImport(parsed: ParsedFile, salt: string, now = new Date()): ImportPlan {
  const { preamble, rows } = parsed;
  const status = statusFromPreamble(preamble.status);

  const people = new Map<string, PlannedPerson>();
  const orders = new Map<string, PlannedOrder>();
  const tickets = new Map<string, PlannedTicket>();
  const tiers = new Map<string, PlannedTier>();
  const sessions = new Set<string>();
  const errors: ImportError[] = [];
  const demographicsFailures: ImportError[] = [];
  let nikDecoded = 0;

  for (const row of rows) {
    const fail = (reason: string) => errors.push({ row: row.sheetRow, reason });

    const phone = normalizePhone(row.phoneRaw);
    if (!phone) { fail("no usable phone number — cannot identify the buyer"); continue; }
    if (!row.fullName) { fail("no name"); continue; }
    if (!row.ticketCode) { fail("no ticket code"); continue; }

    const purchasedAt = parseIndonesianDate(row.purchasedAtRaw);
    if (!purchasedAt) { fail(`unparseable purchase date "${row.purchasedAtRaw ?? ""}"`); continue; }

    // --- demographics from the KTP number, which is then discarded ---
    let person: PlannedPerson = {
      phone_e164: phone,
      email: row.email,
      full_name: row.fullName,
      dob: null,
      gender: null,
      province_code: null,
      regency_code: null,
      nik_hash: null,
      demographics_source: "undecodable",
      needs_review: false,
    };

    if (row.idType === "KTP" && row.idNumber) {
      const d = decodeNik(row.idNumber, salt, now);
      if (d.ok) {
        nikDecoded++;
        person = {
          ...person,
          dob: d.dob,
          gender: d.gender,
          province_code: d.provinceCode,
          regency_code: d.regencyCode,
          nik_hash: d.hash,
          demographics_source: "nik",
        };
      }
      else {
        // A failed decode is a normal outcome, not a row error (PRD §4) — but
        // the operator still wants to see why in the batch report.
        demographicsFailures.push({ row: row.sheetRow, reason: d.reason });
      }
    } else if (row.idType) {
      demographicsFailures.push({
        row: row.sheetRow,
        reason: `identity type is ${row.idType}, not decodable`,
      });
    }

    // Same buyer appearing on several rows: keep the row that carries demographics.
    const seen = people.get(phone);
    people.set(phone, seen ? preferRicher(seen, person) : person);

    orders.set(row.orderId, {
      artatix_order_id: row.orderId,
      phone_e164: phone,
      purchased_at: purchasedAt.toISOString(),
      channel: preamble.channel === "offline" ? "offline" : "online",
      status,
    });

    const tier = row.tierLabel ? splitTierLabel(row.tierLabel) : null;
    if (tier) {
      tiers.set(tier.rawLabel, { raw_label: tier.rawLabel, display_name: tier.displayName });
      if (tier.sessionName) sessions.add(tier.sessionName);
    }

    tickets.set(row.ticketCode, {
      ticket_code: row.ticketCode,
      artatix_order_id: row.orderId,
      tier_raw_label: tier?.rawLabel ?? null,
      session_name: tier?.sessionName ?? preamble.sessionName,
      merch_size: row.merchSize,
      holder_phone: phone,
    });
  }

  return {
    people: [...people.values()],
    orders: [...orders.values()],
    tickets: [...tickets.values()],
    tiers: [...tiers.values()],
    sessions: [...sessions],
    errors,
    demographics_failures: demographicsFailures,
    stats: {
      rows_total: rows.length,
      rows_imported: tickets.size,
      rows_skipped: errors.length,
      rows_failed: errors.length,
      nik_decoded: nikDecoded,
      people_in_file: people.size,
    },
  };
}

/**
 * Prefers the version that actually decoded, so one bad row cannot blank a
 * person. When one phone carries two different NIKs (a buyer and a companion)
 * there's no telling whose age, gender and region belong to the phone's owner,
 * so none are kept: the person, their contact details and purchases stay,
 * the doubtful demographics don't.
 */
function preferRicher(a: PlannedPerson, b: PlannedPerson): PlannedPerson {
  const winner = a.demographics_source === "nik" ? a : b.demographics_source === "nik" ? b : a;
  const sharedPhone = !!a.nik_hash && !!b.nik_hash && a.nik_hash !== b.nik_hash;
  const merged = { ...winner, email: winner.email ?? a.email ?? b.email, needs_review: false };
  if (!sharedPhone && !a.needs_review && !b.needs_review) return merged;
  return { ...merged, dob: null, gender: null, province_code: null, regency_code: null,
    nik_hash: null, demographics_source: "undecodable" };
}

export type ExistingPerson = {
  id: string;
  phone_e164: string;
  full_name: string;
  email: string | null;
  nik_hash: string | null;
  demographics_source: string | null;
};

/**
 * What an imported row changes on a person it matched (PRD §6, amended: the NIK
 * is the identity, and a newer purchase refreshes contact details).
 *
 * - `isNewer`: this row's purchase is at least as recent as anything already on
 *   file for the person. Only then do name, email and phone move forward — so
 *   importing a 2024 file after a 2025 one can't roll contact details back.
 *   Older rows only fill gaps.
 * - `phoneTaken`: the row's phone already belongs to someone else; keep ours.
 * - `conflict`: matched only by phone, but the row carries a *different* NIK —
 *   two people sharing a number. Attach the purchase, touch nothing, flag it.
 *
 * Demographics come from the NIK, so they're only ever filled in, and never
 * over a manual correction. last_seen_at is set by the caller.
 */
export function personPatch(
  existing: ExistingPerson,
  incoming: PlannedPerson,
  opts: { isNewer: boolean; phoneTaken: boolean; conflict: boolean },
): Record<string, unknown> {
  const patch: Record<string, unknown> = {};

  // The phone already belongs to someone with a different NIK: attach the
  // purchase, change nothing about who they are.
  if (opts.conflict) return patch;

  if (!existing.nik_hash && incoming.nik_hash) patch.nik_hash = incoming.nik_hash;

  const canTakeDemographics = existing.demographics_source !== "manual"
    && existing.demographics_source !== "nik"
    && incoming.demographics_source === "nik";
  if (canTakeDemographics) {
    patch.dob = incoming.dob;
    patch.gender = incoming.gender;
    patch.province_code = incoming.province_code;
    patch.regency_code = incoming.regency_code;
    patch.demographics_source = "nik";
  }

  if (opts.isNewer) {
    if (incoming.full_name && incoming.full_name !== existing.full_name) patch.full_name = incoming.full_name;
    if (incoming.email && incoming.email !== existing.email) patch.email = incoming.email;
    if (incoming.phone_e164 !== existing.phone_e164 && !opts.phoneTaken) {
      patch.phone_e164 = incoming.phone_e164;
    }
  } else if (!existing.email && incoming.email) {
    patch.email = incoming.email;
  }

  if (incoming.needs_review) patch.needs_review = true;
  return patch;
}
