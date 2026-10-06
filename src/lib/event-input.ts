// What a correct event looks like. The form runs this as you type and the
// server runs it again before saving, so the two can't disagree.
import type { EventRow } from "./types.ts";

export type EventInput = {
  brand: string; name: string; event_date: string; end_date: string; city: string; edition: string;
};
export type EventValue = {
  brand: string; name: string; event_date: string | null; end_date: string | null; city: string; edition: string | null;
};
export type EventErrors = Partial<Record<keyof EventInput, string>>;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DAY = 86_400_000;
/** Longest run an event plausibly has; anything longer is almost certainly a typo in a year or month. */
export const MAX_EVENT_DAYS = 14;

const squash = (s: string) => s.trim().replace(/\s+/g, " ");

/** "get real" → "get_real": one key per category whatever the spacing or case. */
export function brandKeyOf(raw: string) {
  return raw.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
}

/** "  yogyakarta " → "Yogyakarta", or the spelling already in use when it matches ignoring case. */
export function normalizeCity(raw: string, known: string[]) {
  const city = squash(raw);
  if (!city) return "";
  const same = known.find((k) => k.toLowerCase() === city.toLowerCase());
  if (same) return same;
  return city.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_, sep: string, c: string) => sep + c.toUpperCase());
}

export function knownCities(events: EventRow[]) {
  return [...new Set(events.map((e) => e.city?.trim()).filter((c): c is string => !!c))].sort();
}

function validDate(s: string) {
  if (!DATE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/**
 * Checks and normalizes one event. `others` are the events already saved
 * (excluding the one being edited), for the duplicate check; `today` bounds
 * the plausible date range.
 */
export function validateEvent(input: EventInput, others: EventRow[], today = new Date()):
  { ok: true; value: EventValue } | { ok: false; errors: EventErrors } {
  const errors: EventErrors = {};
  const brand = brandKeyOf(input.brand);
  const name = squash(input.name);
  const start = input.event_date.trim();
  const end = input.end_date.trim();
  const city = normalizeCity(input.city, knownCities(others));

  if (!brand) errors.brand = "Choose a category.";
  if (!name) errors.name = "Give the event a name.";
  else if (name.length > 80) errors.name = "Keep the name under 80 characters.";
  else if (others.some((e) => brandKeyOf(e.brand) === brand && e.name.trim().toLowerCase() === name.toLowerCase())) {
    errors.name = "An event with this name already exists in this category.";
  }

  const year = today.getUTCFullYear();
  // Optional: left empty, the first import sets it from the data.
  if (!start) { if (end) errors.event_date = "Give the first day too, or leave both empty."; }
  else if (!validDate(start)) errors.event_date = "That isn't a real date.";
  else if (+start.slice(0, 4) < 2015 || +start.slice(0, 4) > year + 3) {
    errors.event_date = `Check the year — expected 2015 to ${year + 3}.`;
  }

  if (end) {
    if (!validDate(end)) errors.end_date = "That isn't a real date.";
    else if (!errors.event_date && start) {
      const days = (Date.parse(end) - Date.parse(start)) / DAY;
      if (days < 0) errors.end_date = "The last day can't be before the first.";
      else if (days >= MAX_EVENT_DAYS) {
        errors.end_date = `That's ${days + 1} days. These are the show days — the ticket sales period ` +
          "is read from your imported orders, so leave both empty if you're unsure.";
      }
    }
  }

  if (!city) errors.city = "Give the city — it's needed to compare events by location.";

  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: {
    brand, name, event_date: start || null,
    end_date: start && end && end !== start ? end : null,
    city,
    edition: squash(input.edition) || (start ? start.slice(0, 4) : null),
  } };
}

const WEEKDAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Fri 31 Oct – Sat 1 Nov 2025", or one day when there's no end date. */
export function eventDateRange(start: string | null | undefined, end?: string | null) {
  if (!start || !validDate(start)) return "";
  const fmt = (s: string, withYear: boolean) => {
    const d = new Date(`${s}T00:00:00Z`);
    return `${WEEKDAY[d.getUTCDay()]} ${d.getUTCDate()} ${MONTH[d.getUTCMonth()]}${withYear ? ` ${d.getUTCFullYear()}` : ""}`;
  };
  if (!end || end === start || !validDate(end)) return fmt(start, true);
  return `${fmt(start, start.slice(0, 4) !== end.slice(0, 4))} – ${fmt(end, true)}`;
}
