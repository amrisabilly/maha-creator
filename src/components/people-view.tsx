"use client";
import { useMemo, useRef, useState, useEffect } from "react";
import Link from "next/link";
import { useVirtualizer } from "@tanstack/react-virtual";
import { filterPeople, reachability } from "@/lib/filter";
import {
  AGE_BANDS, BANDS, BAND_LABEL, BRAND_LABEL, SEGMENTS, SEGMENT_LABEL,
  type AgeBand, type Band, type Filters, type Person, type Segment,
} from "@/lib/types";
import { ScoreCell, num } from "@/components/ui";

const COLS = "minmax(160px,1.6fr) 140px 56px 56px minmax(120px,1fr) minmax(140px,1.2fr) 200px 110px";

/** Toggles one value in an array filter, or clears it when it was the last one. */
function toggle<T>(list: T[] | undefined, v: T): T[] | undefined {
  const next = list?.includes(v) ? list.filter((x) => x !== v) : [...(list ?? []), v];
  return next.length ? next : undefined;
}

export function PeopleView({ people, initial }: { people: Person[]; initial: Filters }) {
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
            <Check key={b} label={b} on={!!f.ageBands?.includes(b)}
              onChange={() => setF({ ...f, ageBands: toggle(f.ageBands, b) as AgeBand[] })} />
          ))}
        </Group>

        <Group label="Gender">
          <Check label="Female" on={!!f.genders?.includes("F")}
            onChange={() => setF({ ...f, genders: toggle(f.genders, "F") as ("M" | "F")[] })} />
          <Check label="Male" on={!!f.genders?.includes("M")}
            onChange={() => setF({ ...f, genders: toggle(f.genders, "M") as ("M" | "F")[] })} />
        </Group>

        <Group label="Attended">
          {brands.map((b) => (
            <Check key={b} label={BRAND_LABEL[b] ?? b} on={!!f.brands?.includes(b)}
              onChange={() => setF({ ...f, brands: toggle(f.brands, b) })} />
          ))}
        </Group>

        <Group label="Never attended">
          {brands.map((b) => (
            <Check key={b} label={BRAND_LABEL[b] ?? b} on={!!f.excludeBrands?.includes(b)}
              onChange={() => setF({ ...f, excludeBrands: toggle(f.excludeBrands, b) })} />
          ))}
        </Group>

        <Group label="Buying power">
          {BANDS.map((b) => (
            <Check key={b} label={BAND_LABEL[b]} on={!!f.bands?.includes(b)}
              onChange={() => setF({ ...f, bands: toggle(f.bands, b) as Band[] })} />
          ))}
        </Group>

        <Group label="Behaviour">
          {SEGMENTS.map((s) => (
            <Check key={s} label={SEGMENT_LABEL[s]} on={!!f.segments?.includes(s)}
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

        <div className="border border-line" role="table" aria-rowcount={rows.length}>
          <div role="row" className="grid gap-0 bg-raised border-b border-line text-xs text-muted"
               style={{ gridTemplateColumns: COLS }}>
            {["Name", "Phone", "Age", "Sex", "Region", "Events", "Buying power", "Last seen"].map((h, i) => (
              <div role="columnheader" key={h}
                   className={`px-3 py-2 ${i >= 2 && i <= 3 ? "text-right" : ""}`}>{h}</div>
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
                      className="grid absolute top-0 left-0 w-full border-b border-line hover:bg-raised"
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
                      <Cell><ScoreCell score={p.score} band={p.band} /></Cell>
                      <Cell tnum>
                        {p.last_seen_at
                          ? new Date(p.last_seen_at).toLocaleDateString("en-GB",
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

function Check({ label, on, onChange }: { label: string; on: boolean; onChange: () => void }) {
  return (
    <label className="flex items-center gap-2 cursor-pointer">
      <input type="checkbox" checked={on} onChange={onChange} className="w-3 h-3 accent-[var(--signal)]" />
      <span className={on ? "text-ink" : "text-muted"}>{label}</span>
    </label>
  );
}

function Cell({ children, right, tnum }: {
  children: React.ReactNode; right?: boolean; tnum?: boolean;
}) {
  return (
    <div role="cell"
         className={`px-3 flex items-center min-w-0 ${right ? "justify-end" : ""} ${tnum ? "tnum" : ""}`}>
      {children}
    </div>
  );
}
