import { createHash } from "node:crypto";
import { AGE_BANDS, ATTENDANCE, BANDS, SEGMENTS, type Filters } from "./types.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function isUuid(value: unknown): value is string { return typeof value === "string" && UUID.test(value); }

export function parseFilters(value: unknown): Filters {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid audience filters");
  const input = value as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(input).sort()) {
    const val = input[key];
    if (key === "q") {
      if (typeof val !== "string" || val.length > 300) throw new Error("Invalid search text");
      out.q = val;
    } else if (key === "eventMatch") {
      if (val !== "any" && val !== "all") throw new Error("Invalid event matching mode");
      out.eventMatch = val;
    } else if (key === "attendance") {
      if (!(ATTENDANCE as readonly unknown[]).includes(val)) throw new Error("Invalid attendance filter");
      out.attendance = val;
    } else if (key === "campaigns") {
      if (!Array.isArray(val) || val.length > 50 || !val.every(isUuid)) throw new Error("Invalid campaigns filter");
      out.campaigns = [...new Set(val)].sort();
    } else if (key === "reachable") {
      if (val !== null && val !== "wa" && val !== "email") throw new Error("Invalid reachability filter");
      out.reachable = val;
    } else if (["ageBands","genders","provinces","brands","excludeBrands","events","excludeEvents","segments","bands","types","excludeTypes"].includes(key)) {
      if (!Array.isArray(val) || val.length > 100 || val.some((v) => typeof v !== "string" || v.length > 120)) {
        throw new Error(`Invalid ${key} filter`);
      }
      const allowed: Record<string, readonly string[]> = { ageBands: AGE_BANDS, genders: ["M","F"], segments: SEGMENTS, bands: BANDS };
      if (allowed[key] && val.some((v) => !allowed[key].includes(v))) throw new Error(`Unknown ${key} value`);
      out[key] = [...new Set(val)].sort();
    } else throw new Error(`Unknown filter: ${key}`);
  }
  return out as Filters;
}

export function parseCampaignRequest(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid campaign request");
  const v = value as Record<string, unknown>;
  if (v.channel !== "wa" && v.channel !== "email") throw new Error("Pick a channel");
  if (typeof v.templateId !== "string" || !v.templateId || v.templateId.length > 100) throw new Error("Pick a template");
  if (v.dryRun !== undefined && typeof v.dryRun !== "boolean") throw new Error("dryRun must be a boolean");
  const string = (key: string, fallback: string, max: number) => {
    const item = v[key] ?? fallback;
    if (typeof item !== "string" || item.length > max) throw new Error(`Invalid ${key}`);
    return item.trim();
  };
  return { filter: parseFilters(v.filter ?? {}), templateId: v.templateId,
    channel: v.channel, name: string("name", "Untitled", 120) || "Untitled",
    dryRun: v.dryRun === undefined ? true : v.dryRun,
    eventName: string("eventName", "", 200), testTo: string("testTo", "", 320),
    confirmation: string("confirmation", "", 20).toUpperCase() };
}

export function campaignRequestHash(request: ReturnType<typeof parseCampaignRequest>) {
  return createHash("sha256").update(JSON.stringify(request)).digest("hex");
}
