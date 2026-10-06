import type { Filters, Person } from "./types.ts";

/**
 * Audience filtering (PRD §7). Filters compose: every populated field narrows
 * the set. `reachable` means the person can actually be contacted on that
 * channel: a phone number for WhatsApp, an email address for email.
 */
export function filterPeople(people: Person[], f: Filters): Person[] {
  const q = f.q?.trim().toLowerCase();

  return people.filter((p) => {
    if (q) {
      const hay = `${p.full_name} ${p.email ?? ""} ${p.phone_e164}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (f.ageBands?.length && !(p.age_band && f.ageBands.includes(p.age_band))) return false;
    if (f.genders?.length && !(p.gender && f.genders.includes(p.gender))) return false;
    if (f.provinces?.length && !(p.province_code && f.provinces.includes(p.province_code))) return false;
    if (f.bands?.length && !(p.band && f.bands.includes(p.band))) return false;

    if (f.brands?.length && !f.brands.some((b) => p.brands.includes(b))) return false;
    if (f.excludeBrands?.length && f.excludeBrands.some((b) => p.brands.includes(b))) return false;

    if (f.events?.length) {
      const bought = (id: string) => !!p.event_ids?.includes(id);
      if (!(f.eventMatch === "all" ? f.events.every(bought) : f.events.some(bought))) return false;
    }
    if (f.excludeEvents?.length && f.excludeEvents.some((id) => p.event_ids?.includes(id))) return false;

    if (f.segments?.length && !f.segments.every((s) => p.segments[s])) return false;

    // Event types live in the database; demo people have none, so a type
    // filter matches nobody rather than silently matching everyone.
    if (f.types?.length) return false;

    if (f.reachable === "wa" && !p.phone_e164) return false;
    if (f.reachable === "email" && !p.email) return false;

    return true;
  });
}

/** Reachable counts for the composer — the gap that actually matters (PRD §9.4). */
export function reachability(people: Person[]) {
  return {
    total: people.length,
    wa: people.filter((p) => !!p.phone_e164).length,
    email: people.filter((p) => !!p.email).length,
  };
}
