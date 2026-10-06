export type Band = "core" | "strong" | "moderate" | "light" | "dormant";
export type AgeBand = "<20" | "20-23" | "24-27" | "28-34" | "35+";

export const BANDS: Band[] = ["core", "strong", "moderate", "light", "dormant"];
export const AGE_BANDS: AgeBand[] = ["<20", "20-23", "24-27", "28-34", "35+"];

export const BAND_LABEL: Record<Band, string> = {
  core: "Core", strong: "Strong", moderate: "Moderate", light: "Light", dormant: "Dormant",
};

export const SEGMENTS = [
  "first_timer", "returner", "loyalist", "multi_brand", "early_bird", "last_minute",
  "top_tier", "upgrader", "lapsed", "reachable_wa", "reachable_email", "companion",
] as const;
export type Segment = (typeof SEGMENTS)[number];

export const SEGMENT_LABEL: Record<Segment, string> = {
  first_timer: "First timer", returner: "Returner", loyalist: "Loyalist",
  multi_brand: "Multi-brand", early_bird: "Early bird", last_minute: "Last minute",
  top_tier: "Top tier", upgrader: "Upgrader", lapsed: "Lapsed",
  reachable_wa: "Reachable on WhatsApp", reachable_email: "Reachable by email",
  companion: "Companion",
};

/** What each segment means, shown as a tooltip wherever segments are listed. */
export const SEGMENT_HINT: Record<Segment, string> = {
  first_timer: "Placed exactly one order",
  returner: "Bought into two or more events",
  loyalist: "Bought into three or more events",
  multi_brand: "Bought into two or more series",
  early_bird: "Usually buys 21+ days before the show",
  last_minute: "Usually buys 3 days or less before the show",
  top_tier: "Latest ticket is in the top quarter of that event's tier ranks",
  upgrader: "Latest ticket ranks higher than their first one",
  lapsed: "No order in the last year",
  reachable_wa: "Has a phone number",
  reachable_email: "Has an email address",
  companion: "Holds a ticket someone else bought; never ordered themselves",
};

/** Attendance at scanned events. "Unknown" means none of their events scanned tickets at the gate. */
export const ATTENDANCE = ["attended", "no_show", "unknown"] as const;
export type Attendance = (typeof ATTENDANCE)[number];
export const ATTENDANCE_LABEL: Record<Attendance, string> = {
  attended: "Scanned in", no_show: "Not scanned", unknown: "No scan data",
};

/** Buying-power bands are relative: the share of scored buyers in each. */
export const BAND_SHARE: Record<Band, string> = {
  core: "top 10%", strong: "next 20%", moderate: "middle 30%", light: "next 25%", dormant: "bottom 15%",
};

export const BRAND_LABEL: Record<string, string> = {
  carnaval_of_screams: "Carnaval of Screams",
  get_real: "Get Real",
  combat_series: "Combat series",
};

export type Person = {
  id: string;
  full_name: string;
  phone_e164: string;
  email: string | null;
  dob: string | null;
  gender: "M" | "F" | null;
  province_code: string | null;
  province_name: string | null;
  regency_code: string | null;
  regency_name: string | null;
  demographics_source: "nik" | "manual" | "undecodable";
  wa_opt_in: boolean;
  email_opt_in: boolean;
  needs_review: boolean;
  age: number | null;
  age_band: AgeBand | null;
  order_count: number;
  event_count: number;
  brand_count: number;
  brands: string[];
  /** Events this person has bought into — drives the per-event audience filters. */
  event_ids: string[];
  first_order_at: string | null;
  last_order_at: string | null;
  last_seen_at: string | null;
  avg_price_idr: number | null;
  total_price_idr: number;
  median_lead_days: number | null;
  score: number | null;
  band: Band | null;
  components: {
    monetary_pct: number | null;
    tier_pct: number;
    frequency_pct: number;
    recency_decay: number;
    lead_pct: number;
  };
  segments: Record<Segment, boolean>;
  latest_tier_name?: string | null;
  /** Events where one of their tickets was scanned at the gate. */
  attended_event_ids?: string[];
  /** Scanned events where they held a ticket but none of theirs was scanned. */
  no_show_event_ids?: string[];
};

export type EventRow = {
  id: string; brand: string; name: string; edition: string | null;
  /**
   * First day. Null until the first import fills it from the data (the last
   * day tickets were sold). Multi-day editions may also have `end_date`.
   */
  event_date: string | null; end_date?: string | null; city: string | null;
};

/** A series (Carnaval of Screams, Get Real…): a stable key, an editable label, and its event types. */
export type EventCategory = { key: string; label: string; typeIds: string[]; events: number };
/** Owner-defined event type (Festival, Nightlife…); a series can carry several. */
export type EventType = { id: string; name: string; categories: number };
export type EventCity = { name: string; events: number };
export type EventSetup = { categories: EventCategory[]; types: EventType[]; cities: EventCity[] };

export type TierRow = {
  id: string; event_id: string; raw_label: string; display_name: string;
  price_idr: number | null; rank: number | null;
};

export type OrderRow = {
  id: string; artatix_order_id: string; person_id: string; event_id: string;
  purchased_at: string; channel: string | null; status: string; lead_days?: number;
};

export type TicketRow = {
  ticket_code: string; order_id: string; tier_id: string | null;
  session_id: string | null; merch_size: string | null;
  holder_person_id?: string | null; checked_in_at?: string | null;
};

export type Template = {
  id: string; channel: "wa" | "email"; name: string;
  category?: "marketing" | "utility"; meta_template_id?: string;
  meta_status?: string; language?: string; body: string; subject?: string;
};

/** Composable audience definition. Every field narrows; empty means "no constraint". */
export type Filters = {
  q?: string;
  ageBands?: AgeBand[];
  genders?: ("M" | "F")[];
  provinces?: string[];
  /** Attended at least one event of these brands. */
  brands?: string[];
  /** Never attended any event of these brands — this is the cross-promo lever. */
  excludeBrands?: string[];
  /** Selected specific events (an edition, not a brand); defaults to any. */
  events?: string[];
  eventMatch?: "any" | "all";
  /** Bought into none of these events — "came to COS 24, not to COS 25". */
  excludeEvents?: string[];
  segments?: Segment[];
  bands?: Band[];
  /** Only people who can be contacted on this channel (has a phone / an email). */
  reachable?: "wa" | "email" | null;
  /** Attended a series of any of these event types (ids). */
  types?: string[];
  /** Attended no series of these event types — "festival-goers who never came to nightlife". */
  excludeTypes?: string[];
  /** Scanned at the gate, within the selected events (or any event when none are selected). */
  attendance?: Attendance;
  /** Received (sent, delivered or read) any of these campaigns. */
  campaigns?: string[];
};

/**
 * Display name for a category key: the label set in Settings when given,
 * else the built-in one, else the key title-cased ("get_real" → "Get Real").
 */
export function brandLabel(key: string, labels?: Record<string, string>): string {
  return labels?.[key] ?? BRAND_LABEL[key] ?? key.split("_").filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
}
