import { attendanceOf, filterPeople } from "./filter.ts";
import { AGE_BANDS, ATTENDANCE, BANDS, SEGMENTS, type Filters, type Person } from "./types.ts";

export type AudienceSummary = {
  total: number; wa: number; email: number; databaseTotal: number; noAge: number;
  /** Matching people with no known province. Older databases don't report it. */
  noRegion?: number;
  brands: string[]; provinces: { code: string; name: string }[]; regions: [string, number][];
  facets: Record<string, Record<string, number>>;
};

/** Demo fallback with the same semantics as the SQL summary. */
export function summarizeAudience(people: Person[], f: Filters, eventIds: string[]): AudienceSummary {
  const matching = filterPeople(people, f);
  const brands = [...new Set(people.flatMap((p) => p.brands))].sort();
  const provinces = new Map<string, string>();
  for (const p of people) if (p.province_code) provinces.set(p.province_code, p.province_name ?? p.province_code);
  const groups: Record<string, string[]> = { ageBands:[...AGE_BANDS],genders:["M","F"],bands:[...BANDS],
    brands,excludeBrands:brands,events:eventIds,excludeEvents:eventIds,segments:[...SEGMENTS] };
  const facets: AudienceSummary["facets"] = {};
  for (const [group, values] of Object.entries(groups)) {
    const pool = filterPeople(people, { ...f, [group]: undefined });
    facets[group] = Object.fromEntries(values.map((value) => {
      const selected: Filters = group === "events" && f.eventMatch === "all"
        ? { events: [...new Set([...(f.events ?? []), value])], eventMatch: "all" }
        : { [group]: [value] };
      return [value, filterPeople(pool, selected).length];
    }));
  }
  const attendancePool = filterPeople(people, { ...f, attendance: undefined });
  facets.attendance = Object.fromEntries(ATTENDANCE.map((a) => [a, attendancePool.filter((p) => attendanceOf(p, f.events) === a).length]));
  facets.campaigns = {};
  const regions = new Map<string, number>();
  for (const p of matching) {
    const name = p.province_name ?? p.province_code ?? "Unknown";
    regions.set(name, (regions.get(name) ?? 0) + 1);
  }
  return { total:matching.length,wa:matching.filter((p)=>!!p.phone_e164).length,
    email:matching.filter((p)=>!!p.email).length,databaseTotal:people.length,
    noAge:matching.filter((p)=>p.age_band === null).length,
    noRegion:matching.filter((p)=>!p.province_code).length,brands,
    provinces:[...provinces].map(([code,name])=>({code,name})),
    regions:[...regions].sort((a,b)=>b[1]-a[1]).slice(0,8),facets };
}
