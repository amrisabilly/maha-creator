"use client";
import { useMemo, useRef, useState, useEffect } from "react";
import Link from "next/link";
import { useVirtualizer } from "@tanstack/react-virtual";
import { filterPeople, reachability } from "@/lib/filter";
import {
  AGE_BANDS, BANDS, BAND_LABEL, BRAND_LABEL, SEGMENTS, SEGMENT_LABEL,
  type AgeBand, type Band, type EventRow, type Filters, type Person, type Segment,
} from "@/lib/types";
import { ScoreCell, num } from "@/components/ui";

const COLS = "minmax(160px,1.6fr) 140px 56px 56px minmax(120px,1fr) minmax(140px,1.2fr) 200px 110px";

/** Toggles one value in an array filter, or clears it when it was the last one. */
function toggle<T>(list: T[] | undefined, v: T): T[] | undefined {
  const next = list?.includes(v) ? list.filter((x) => x !== v) : [...(list ?? []), v];
  return next.length ? next : undefined;
}

export function PeopleView({ people, initial, events, scored }: {
  people: Person[]; initial: Filters; events: EventRow[]; scored: boolean;
}) {
  const [f, setF] = useState<Filters>(initial);
  const [views, setViews] = useState<{ name: string; filter: Filters }[]>([]);

  // Saved views live in the browser until the saved_views table is live.
  useEffect(() => {
    try { setViews(JSON.parse(localStorage.getItem("savedViews") ?? "[]")); } catch {}
  }, []);
  const persist = (next: typeof views) => {
    setViews(next);
    try { localStorage.setItem("savedViews", JSON.stringify(next)); } catch {}
  };

  const rows = useMemo(() => filterPeople(people, f), [people, f]);
  const reach = useMemo(() => reachability(rows), [rows]);

  const provinces = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of people) if (p.province_code) m.set(p.province_code, p.province_name ?? p.province_code);
    return [...m].sort((a, b) => a[1].localeCompare(b[1]));
  }, [people]);

  const brands = useMemo(
    () => [...new Set(people.flatMap((p) => p.brands))].sort(),
    [people],
  );

  /**
   * How many people each checkbox would leave — counted with that box's own
   * group ignored, the way facet counts work. A filter that returns nobody used
   * to look identical to one that returns everybody until you clicked it.
   */
  const facets = useMemo(() => {
    const without = (k: keyof Filters) => filterPeople(people, { ...f, [k]: undefined });
    const age = without("ageBands"), gender = without("genders");
    const brand = without("brands"), exBrand = without("excludeBrands");
    const ev = without("events"), exEv = without("excludeEvents");
    const band = without("bands"), seg = without("segments");
    return {
      age: (b: AgeBand) => age.filter((p) => p.age_band === b).length,
      gender: (g: "M" | "F") => gender.filter((p) => p.gender === g).length,
      brand: (b: string) => brand.filter((p) => p.brands.includes(b)).length,
      exBrand: (b: string) => exBrand.filter((p) => !p.brands.includes(b)).length,
      event: (id: string) => ev.filter((p) => p.event_ids?.includes(id)).length,
      exEvent: (id: string) => exEv.filter((p) => !p.event_ids?.includes(id)).length,
      band: (b: Band) => band.filter((p) => p.band === b).length,
      segment: (s: Segment) => seg.filter((p) => p.segments[s]).length,
    };
  }, [people, f]);

  const parentRef = useRef<HTMLDivElement>(null);
  const virt = useVirtualizer({
    count: rows.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 33,
    overscan: 12,
  });

  const active =
    (f.q ? 1 : 0) + (f.ageBands?.length ?? 0) + (f.genders?.length ?? 0) +
    (f.provinces?.length ?? 0) + (f.brands?.length ?? 0) + (f.excludeBrands?.length ?? 0) +
    (f.events?.length ?? 0) + (f.excludeEvents?.length ?? 0) +
    (f.segments?.length ?? 0) + (f.bands?.length ?? 0) + (f.reachable ? 1 : 0);

  return (
    <div className="flex gap-6 items-start">
      {/* ------------------------------------------------ filter rail */}
      <aside className="w-56 shrink-0 text-xs">
        <input
          type="search"
          placeholder="Search name, email, phone"
          value={f.q ?? ""}
          onChange={(e) => setF({ ...f, q: e.target.value || undefined })}
          className="mb-4"
          aria-label="Search people"
        />

        <Group label="Age">
          {AGE_BANDS.map((b) => (
            <Check key={b} label={b} on={!!f.ageBands?.includes(b)} count={facets.age(b)}
              onChange={() => setF({ ...f, ageBands: toggle(f.ageBands, b) as AgeBand[] })} />
          ))}
        </Group>

        <Group label="Gender">
          <Check label="Female" on={!!f.genders?.includes("F")} count={facets.gender("F")}
            onChange={() => setF({ ...f, genders: toggle(f.genders, "F") as ("M" | "F")[] })} />
          <Check label="Male" on={!!f.genders?.includes("M")} count={facets.gender("M")}
            onChange={() => setF({ ...f, genders: toggle(f.genders, "M") as ("M" | "F")[] })} />
        </Group>

        <Group label="Attended (category)">
          {brands.map((b) => (
            <Check key={b} label={BRAND_LABEL[b] ?? b} on={!!f.brands?.includes(b)} count={facets.brand(b)}
              onChange={() => setF({ ...f, brands: toggle(f.brands, b) })} />
          ))}
        </Group>

        <Group label="Never attended (category)">
          {brands.map((b) => (
            <Check key={b} label={BRAND_LABEL[b] ?? b} on={!!f.excludeBrands?.includes(b)} count={facets.exBrand(b)}
              onChange={() => setF({ ...f, excludeBrands: toggle(f.excludeBrands, b) })} />
          ))}
        </Group>

        {events.length ? (
          <>
            <Group label="Bought this event">
              {events.map((e) => (
                <Check key={e.id} label={e.name} on={!!f.events?.includes(e.id)} count={facets.event(e.id)}
                  onChange={() => setF({ ...f, events: toggle(f.events, e.id) })} />
              ))}
            </Group>

            <Group label="Did not buy this event">
              {events.map((e) => (
                <Check key={e.id} label={e.name} on={!!f.excludeEvents?.includes(e.id)} count={facets.exEvent(e.id)}
                  onChange={() => setF({ ...f, excludeEvents: toggle(f.excludeEvents, e.id) })} />
              ))}
            </Group>
          </>
        ) : null}

        {scored ? (
          <Group label="Buying power">
            {BANDS.map((b) => (
              <Check key={b} label={BAND_LABEL[b]} on={!!f.bands?.includes(b)} count={facets.band(b)}
                onChange={() => setF({ ...f, bands: toggle(f.bands, b) as Band[] })} />
            ))}
          </Group>
        ) : null}

        <Group label="Behaviour">
          {SEGMENTS.map((s) => (
            <Check key={s} label={SEGMENT_LABEL[s]} on={!!f.segments?.includes(s)} count={facets.segment(s)}
              onChange={() => setF({ ...f, segments: toggle(f.segments, s) as Segment[] })} />
          ))}
        </Group>

        <Group label="Region">
          <select
            value={f.provinces?.[0] ?? ""}
            onChange={(e) => setF({ ...f, provinces: e.target.value ? [e.target.value] : undefined })}
            aria-label="Province"
          >
            <option value="">All provinces</option>
            {provinces.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
          </select>
        </Group>

        {active > 0 ? (
          <button type="button" className="mt-4 underline text-muted hover:text-ink"
            onClick={() => setF({})}>
            Clear {active} filter{active === 1 ? "" : "s"}
          </button>
        ) : null}

        <div className="mt-6 pt-4 border-t border-line">
          <div className="text-muted mb-2">Saved views</div>
          {views.map((v, i) => (
            <div key={v.name} className="flex justify-between gap-2 py-0.5">
              <button type="button" className="underline text-left" onClick={() => setF(v.filter)}>
                {v.name}
              </button>
              <button type="button" aria-label={`Delete ${v.name}`} className="text-muted hover:text-signal"
                onClick={() => persist(views.filter((_, j) => j !== i))}>
                ×
              </button>
            </div>
          ))}
          <button
            type="button"
            className="mt-2 underline text-muted hover:text-ink"
            onClick={() => {
              const name = prompt("Name this view");
              if (name) persist([...views, { name, filter: f }]);
            }}
          >
            Save current view
          </button>
        </div>
      </aside>

      {/* ------------------------------------------------ table */}
      <div className="flex-1 min-w-0">
        <div className="flex items-baseline justify-between gap-4 mb-2">
          <p className="tnum">
            <span className="text-base">{num(rows.length)}</span>{" "}
            <span className="text-muted">
              {rows.length === 1 ? "person" : "people"}
              {active > 0 ? ` of ${num(people.length)}` : ""}
            </span>
          </p>
          <p className="text-xs text-muted tnum">
            reachable — WhatsApp {num(reach.wa)} · email {num(reach.email)}
          </p>
        </div>

        <div className="card overflow-hidden" role="table" aria-rowcount={rows.length}>
          <div role="row" className="grid gap-0 border-b border-line text-xs text-muted"
               style={{ gridTemplateColumns: COLS }}>
            {["Name", "Phone", "Age", "Sex", "Region", "Events", "Buying power", "Last purchase"].map((h, i) => (
              <div role="columnheader" key={h}
                   className={`px-4 py-2.5 ${i >= 2 && i <= 3 ? "text-right" : ""}`}>{h}</div>
            ))}
          </div>

          <div ref={parentRef} className="overflow-auto" style={{ height: "calc(100vh - 220px)" }}>
            {rows.length === 0 ? (
              <p className="text-muted p-6 text-center">No one matches these filters.</p>
            ) : (
              <div style={{ height: virt.getTotalSize(), position: "relative" }}>
                {virt.getVirtualItems().map((v) => {
                  const p = rows[v.index];
                  return (
                    <div
                      key={p.id}
                      role="row"
                      className="grid absolute top-0 left-0 w-full border-b border-line hover:bg-line/40"
                      style={{ gridTemplateColumns: COLS, height: v.size, transform: `translateY(${v.start}px)` }}
                    >
                      <Cell>
                        <Link href={`/people/${p.id}`} className="underline truncate block">{p.full_name}</Link>
                      </Cell>
                      <Cell tnum>{p.phone_e164}</Cell>
                      <Cell right tnum>{p.age ?? "—"}</Cell>
                      <Cell right>{p.gender ?? "—"}</Cell>
                      <Cell>{p.regency_name ?? p.province_name ?? "—"}</Cell>
                      <Cell>
                        <span className="truncate block text-muted">
                          {p.brands.map((b) => BRAND_LABEL[b] ?? b).join(", ") || "—"}
                        </span>
                      </Cell>
                      <Cell>
                        {scored
                          ? <ScoreCell score={p.score} band={p.band} />
                          : <span className="text-muted text-xs">price the tiers</span>}
                      </Cell>
                      <Cell tnum>
                        {/* The last purchase, not the last import — last_seen_at is
                            rewritten on every import, so it says "today" for everyone. */}
                        {p.last_order_at ?? p.last_seen_at
                          ? new Date((p.last_order_at ?? p.last_seen_at)!).toLocaleDateString("en-GB",
                              { day: "2-digit", month: "short", year: "2-digit" })
                          : "—"}
                      </Cell>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="flex gap-4 mt-2 text-xs">
          <a
            className="underline text-muted hover:text-ink"
            href={`/api/export?${new URLSearchParams({ filter: JSON.stringify(f) })}`}
          >
            Export CSV
          </a>
          <Link
            className="underline text-muted hover:text-ink"
            href={`/campaigns/new?filter=${encodeURIComponent(JSON.stringify(f))}`}
          >
            Create campaign from this audience
          </Link>
        </div>
      </div>
    </div>
  );
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <fieldset className="mb-4">
      <legend className="text-muted mb-1">{label}</legend>
      <div className="flex flex-col gap-0.5">{children}</div>
    </fieldset>
  );
}

function Check({ label, on, count, onChange }: {
  label: string; on: boolean; count?: number; onChange: () => void;
}) {
  return (
    <label className={`flex items-center gap-2 cursor-pointer ${count === 0 && !on ? "opacity-40" : ""}`}>
      <input type="checkbox" checked={on} onChange={onChange} className="w-3 h-3 accent-[var(--signal)]" />
      <span className={`truncate ${on ? "text-ink" : "text-muted"}`}>{label}</span>
      {count === undefined ? null : <span className="ml-auto tnum text-muted shrink-0">{num(count)}</span>}
    </label>
  );
}

function Cell({ children, right, tnum }: {
  children: React.ReactNode; right?: boolean; tnum?: boolean;
}) {
  return (
    <div role="cell"
         className={`px-4 flex items-center min-w-0 ${right ? "justify-end" : ""} ${tnum ? "tnum" : ""}`}>
      {children}
    </div>
  );
}
