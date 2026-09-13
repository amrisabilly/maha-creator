import type { Filters, Person } from "./types.ts";

/**
 * Audience filtering (PRD §7). Filters compose: every populated field narrows
 * the set. `reachable` is a hard consent gate — a person without the opt-in can
 * never appear in a reachable result, whatever else is selected.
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

    if (f.segments?.length && !f.segments.every((s) => p.segments[s])) return false;

    if (f.reachable === "wa" && !p.wa_opt_in) return false;
    if (f.reachable === "email" && !p.email_opt_in) return false;

    return true;
  });
}

/** Reachable counts for the composer — the gap that actually matters (PRD §9.4). */
export function reachability(people: Person[]) {
  return {
    total: people.length,
    wa: people.filter((p) => p.wa_opt_in).length,
    email: people.filter((p) => p.email_opt_in).length,
  };
}
