"use client";
import { EventMatchSelect } from "@/components/event-match-select";
import { AudienceExtraFilters, type SentCampaign } from "@/components/audience-extra-filters";
import { useMemo, useRef, useState, useEffect } from "react";
import Link from "next/link";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  AGE_BANDS, BANDS, BAND_LABEL, BAND_SHARE, brandLabel, SEGMENTS, SEGMENT_HINT, SEGMENT_LABEL,
  type AgeBand, type Band, type EventRow, type EventSetup, type Filters, type Person, type Segment,
} from "@/lib/types";
import { ScoreCell, num } from "@/components/ui";
import { useAudience } from "@/components/use-audience";
import type { AudienceSummary } from "@/lib/audience";

const COLS = "minmax(160px,1.6fr) 140px 56px 56px minmax(120px,1fr) minmax(140px,1.2fr) 200px 110px";

/** Toggles one value in an array filter, or clears it when it was the last one. */
function toggle<T>(list: T[] | undefined, v: T): T[] | undefined {
  const next = list?.includes(v) ? list.filter((x) => x !== v) : [...(list ?? []), v];
  return next.length ? next : undefined;
}

export function PeopleView({ people, initial, events, setup, scored, summary: initialSummary, remote, campaigns = [] }: {
  people: Person[]; initial: Filters; events: EventRow[]; setup: Pick<EventSetup, "categories" | "types">;
  scored: boolean; summary: AudienceSummary; remote: boolean; campaigns?: SentCampaign[];
}) {
  const [f, setFilters] = useState<Filters>(initial);
  const [page,setPage] = useState(0);
  const setF = (next: Filters)=>{ setFilters(next); setPage(0); };
  const eventIds = useMemo(()=>events.map((e)=>e.id),[events]);
  const current = useAudience(people,initialSummary,f,remote,eventIds,page);
  const [views, setViews] = useState<{ name: string; filter: Filters }[]>([]);

  // Saved views live in the browser until the saved_views table is live.
  useEffect(() => {
    try { setViews(JSON.parse(localStorage.getItem("savedViews") ?? "[]")); } catch {}
  }, []);
  const persist = (next: typeof views) => {
    setViews(next);
    try { localStorage.setItem("savedViews", JSON.stringify(next)); } catch {}
  };

  const rows = current.people;
  const reach = current.summary;
  const provinces = current.summary.provinces.map((p)=>[p.code,p.name] as const);
  const brands = current.summary.brands;
  const count = (group: string,value: string)=>current.summary.facets[group]?.[value] ?? 0;
  const labels = Object.fromEntries(setup.categories.map((c) => [c.key, c.label]));
  const facets = {
    age:(value: string)=>count("ageBands",value), gender:(value: string)=>count("genders",value),
    brand:(value: string)=>count("brands",value),exBrand:(value: string)=>count("excludeBrands",value),
    event:(value: string)=>count("events",value),exEvent:(value: string)=>count("excludeEvents",value),
    band:(value: string)=>count("bands",value),segment:(value: string)=>count("segments",value),
  };

  const parentRef = useRef<HTMLDivElement>(null);
  const virt = useVirtualizer({
    count: rows.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 44,
    overscan: 12,
  });

  const active =
    (f.q ? 1 : 0) + (f.ageBands?.length ?? 0) + (f.genders?.length ?? 0) +
    (f.provinces?.length ?? 0) + (f.brands?.length ?? 0) + (f.excludeBrands?.length ?? 0) +
    (f.events?.length ?? 0) + (f.excludeEvents?.length ?? 0) +
    (f.segments?.length ?? 0) + (f.bands?.length ?? 0) + (f.reachable ? 1 : 0) +
    (f.attendance ? 1 : 0) + (f.campaigns?.length ?? 0) + (f.types?.length ?? 0) + (f.excludeTypes?.length ?? 0);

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

        {setup.types.length ? (
          <>
            <Group label="Event type">
              {setup.types.map((t) => (
                <Check key={t.id} label={t.name} on={!!f.types?.includes(t.id)} count={count("types", t.id)}
                  onChange={() => setF({ ...f, types: toggle(f.types, t.id) })} />
              ))}
            </Group>
            <Group label="Never attended type">
              {setup.types.map((t) => (
                <Check key={t.id} label={t.name} on={!!f.excludeTypes?.includes(t.id)} count={count("excludeTypes", t.id)}
                  onChange={() => setF({ ...f, excludeTypes: toggle(f.excludeTypes, t.id) })} />
              ))}
            </Group>
          </>
        ) : (
          <Group label="Event type">
            <a href="/settings#event-setup" className="text-signal underline">Set up event types</a>
            <span className="text-muted">Festival, Nightlife… then tick them on each series.</span>
          </Group>
        )}

        <Group label="Attended (category)">
          {brands.map((b) => (
            <Check key={b} label={brandLabel(b, labels)} on={!!f.brands?.includes(b)} count={facets.brand(b)}
              onChange={() => setF({ ...f, brands: toggle(f.brands, b) })} />
          ))}
        </Group>

        <Group label="Never attended (category)">
          {brands.map((b) => (
            <Check key={b} label={brandLabel(b, labels)} on={!!f.excludeBrands?.includes(b)} count={facets.exBrand(b)}
              onChange={() => setF({ ...f, excludeBrands: toggle(f.excludeBrands, b) })} />
          ))}
        </Group>

        {events.length ? (
          <>
            <Group label="Bought this event">
              <EventMatchSelect value={f.eventMatch ?? "any"}
                onChange={(eventMatch) => setF({ ...f, eventMatch })} />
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

        <AudienceExtraFilters f={f} setF={setF} count={count} campaigns={campaigns} />

        {scored ? (
          <Group label="Buying power">
            {BANDS.map((b) => (
              <Check key={b} label={BAND_LABEL[b]} hint={`${BAND_SHARE[b]} of scored buyers`} on={!!f.bands?.includes(b)} count={facets.band(b)}
                onChange={() => setF({ ...f, bands: toggle(f.bands, b) as Band[] })} />
            ))}
          </Group>
        ) : null}

        <Group label="Behaviour">
          {SEGMENTS.map((s) => (
            <Check key={s} label={SEGMENT_LABEL[s]} hint={SEGMENT_HINT[s]} on={!!f.segments?.includes(s)} count={facets.segment(s)}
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
            <span className="text-base">{num(current.summary.total)}</span>{" "}
            <span className="text-muted">
              {current.summary.total === 1 ? "person" : "people"}
              {active > 0 ? ` of ${num(current.summary.databaseTotal)}` : ""}
            </span>
          </p>
          <p className="text-xs text-muted tnum">
            reachable — WhatsApp {num(reach.wa)} · email {num(reach.email)}
          </p>
        </div>

        {current.loading ? <p className="text-xs text-muted mb-2">Updating audience…</p> : null}
        {current.error ? <p className="text-xs text-danger mb-2">{current.error}</p> : null}
        <div className="card overflow-hidden" role="table" aria-rowcount={current.summary.total}>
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
                      className="grid absolute top-0 left-0 w-full border-b border-line hover:bg-sunken"
                      style={{ gridTemplateColumns: COLS, height: v.size, transform: `translateY(${v.start}px)` }}
                    >
                      <Cell>
                        <Link href={`/people/${p.id}`} className="underline truncate block">{p.full_name}</Link>
                      </Cell>
                      <Cell tnum>{p.phone_e164}</Cell>
                      <Cell right tnum>{p.age ?? "—"}</Cell>
                      <Cell right>{p.gender ?? "—"}</Cell>
                      <Cell><span className="truncate">{p.regency_name ?? p.province_name ?? "—"}</span></Cell>
                      <Cell>
                        <span className="truncate block text-muted">
                          {p.brands.map((b) => brandLabel(b, labels)).join(", ") || "—"}
                        </span>
                      </Cell>
                      <Cell>
                        {p.score == null && p.segments?.companion
                          ? <span className="text-xs text-muted" title={SEGMENT_HINT.companion}>Companion</span>
                          : scored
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

        {remote ? (
          <div className="flex items-center gap-3 mt-2 text-xs">
            <button type="button" disabled={current.loading || page === 0} onClick={()=>setPage(page-1)}>Previous</button>
            <span>Page {page+1} of {Math.max(1,Math.ceil(current.summary.total/100))}</span>
            <button type="button" disabled={current.loading || (page+1)*100 >= current.summary.total} onClick={()=>setPage(page+1)}>Next</button>
          </div>
        ) : null}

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

function Check({ label, hint, on, count, onChange }: {
  label: string; hint?: string; on: boolean; count?: number; onChange: () => void;
}) {
  return (
    <label title={hint} className={`flex items-center gap-2 cursor-pointer ${count === 0 && !on ? "opacity-40" : ""}`}>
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
         className={`px-4 flex items-center min-w-0 overflow-hidden whitespace-nowrap ${right ? "justify-end" : ""} ${tnum ? "tnum" : ""}`}>
      {children}
    </div>
  );
}
