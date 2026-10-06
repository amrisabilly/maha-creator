"use client";
import { useMemo, useState, useTransition } from "react";
import { createEvent, updateEvent } from "@/app/actions";
import { eventDateRange, validateEvent, type EventErrors, type EventInput } from "@/lib/event-input";
import type { EventRow, EventSetup } from "@/lib/types";

const NEW = "__new__";

/**
 * Create or edit an event. Category and city are picked from the lists in
 * Settings (or added here, deliberately), the same rules the server applies
 * run as you type, and a preview shows exactly how the event will read.
 * Used on the Events page, in its ⋯ menu, and inline in the Importer.
 */
export function EventForm({ events, setup, event, onSaved, onCancel }: {
  events: EventRow[];
  setup: Pick<EventSetup, "categories" | "cities" | "types">;
  event?: EventRow;
  onSaved: (event: EventRow) => void;
  onCancel?: () => void;
}) {
  const [busy, start] = useTransition();
  const [serverError, setServerError] = useState<string | null>(null);
  const [serverFields, setServerFields] = useState<EventErrors>({});
  const [touched, setTouched] = useState<Partial<Record<keyof EventInput, boolean>>>({});
  const [newBrand, setNewBrand] = useState(setup.categories.length === 0);
  const [newCity, setNewCity] = useState(setup.cities.length === 0);
  const [v, setV] = useState<EventInput & { brand_label: string }>({
    brand: event?.brand ?? "", brand_label: "", name: event?.name ?? "",
    event_date: event?.event_date ?? "", end_date: event?.end_date ?? "",
    city: event?.city ?? "", edition: event?.edition ?? "",
  });

  const others = useMemo(() => events.filter((e) => e.id !== event?.id), [events, event?.id]);
  const check = validateEvent({ ...v, brand: newBrand ? v.brand_label : v.brand }, others);
  const errors: EventErrors = { ...(check.ok ? {} : check.errors), ...serverFields };
  const shown = (k: keyof EventInput) => (touched[k] ? errors[k] : undefined);
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setV({ ...v, [k]: e.target.value });
    setServerFields({});
  };
  const blur = (k: keyof EventInput) => () => setTouched({ ...touched, [k]: true });
  const label = newBrand ? v.brand_label.trim() : setup.categories.find((c) => c.key === v.brand)?.label;
  // Types belong to the series: start from what the chosen series already has.
  const seriesTypes = newBrand ? [] : setup.categories.find((c) => c.key === v.brand)?.typeIds ?? [];
  const [typeIds, setTypeIds] = useState<string[] | null>(null);
  const chosenTypes = typeIds ?? seriesTypes;
  const toggleType = (id: string) =>
    setTypeIds(chosenTypes.includes(id) ? chosenTypes.filter((t) => t !== id) : [...chosenTypes, id]);

  function submit(form: FormData) {
    setTouched({ brand: true, name: true, event_date: true, end_date: true, city: true, edition: true });
    if (!check.ok) return;
    setServerError(null);
    start(async () => {
      const res = event ? await updateEvent(event.id, form) : await createEvent(form);
      if (res.ok) onSaved(res.event);
      else { setServerError(res.error); setServerFields(res.fields ?? {}); }
    });
  }

  return (
    <form action={submit} noValidate className="card p-5 grid sm:grid-cols-2 gap-4">
      <Field label="Category (series)" htmlFor="ev-brand" error={shown("brand")}
             hint={newBrand ? "The series every edition belongs to, e.g. Carnaval of Screams. Spell it once, the way you want it shown." : undefined}>
        {newBrand ? (
          <span className="flex gap-2">
            <input id="ev-brand" name="brand_label" value={v.brand_label} onChange={set("brand_label")} onBlur={blur("brand")}
                   placeholder="Carnaval of Screams" aria-invalid={!!shown("brand")} autoFocus />
            {setup.categories.length ? (
              <button type="button" onClick={() => { setNewBrand(false); setV({ ...v, brand_label: "" }); }}
                      className="text-xs text-muted underline whitespace-nowrap">Pick existing</button>
            ) : null}
          </span>
        ) : (
          <select id="ev-brand" name="brand" value={v.brand} onBlur={blur("brand")} aria-invalid={!!shown("brand")}
                  onChange={(e) => { setTypeIds(null); if (e.target.value === NEW) setNewBrand(true); else set("brand")(e); }}>
            <option value="" disabled>Choose a category</option>
            {setup.categories.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
            <option value={NEW}>New category…</option>
          </select>
        )}
      </Field>

      <Field label="Event name" htmlFor="ev-name" error={shown("name")}
             hint="One edition, e.g. COS 2026. Each year is its own event.">
        <input id="ev-name" name="name" value={v.name} onChange={set("name")} onBlur={blur("name")}
               placeholder="COS 2026" aria-invalid={!!shown("name")} />
      </Field>

      <h3 className="sm:col-span-2 text-xs font-medium -mb-2">
        Show days <span className="text-muted font-normal">— optional. Leave empty and your import sets it
        from the data: the last day tickets were sold. The ticket sales period is always read from the data.</span>
      </h3>

      <Field label="First show day" htmlFor="ev-date" error={shown("event_date")}>
        <input id="ev-date" name="event_date" type="date" value={v.event_date} onChange={set("event_date")}
               onBlur={blur("event_date")} aria-invalid={!!shown("event_date")} />
      </Field>

      <Field label="Last show day" htmlFor="ev-end" error={shown("end_date")}
             hint="Only for events over several days, e.g. Day 1 and Day 2.">
        <input id="ev-end" name="end_date" type="date" value={v.end_date} min={v.event_date || undefined}
               onChange={set("end_date")} onBlur={blur("end_date")} aria-invalid={!!shown("end_date")} />
      </Field>

      <div className="sm:col-span-2">
        <span className="block text-xs text-muted mb-1.5" id="ev-types-label">Event type</span>
        {setup.types.length ? (
          <>
            <div className="flex flex-wrap gap-1.5" role="group" aria-labelledby="ev-types-label">
              {setup.types.map((t) => {
                const on = chosenTypes.includes(t.id);
                return (
                  <button key={t.id} type="button" aria-pressed={on} onClick={() => toggleType(t.id)}
                          className={`rounded-full px-3 min-h-9 text-xs border transition-colors ${on
                            ? "bg-signal text-on-signal border-signal" : "border-line text-muted hover:border-muted"}`}>
                    {t.name}
                  </button>
                );
              })}
            </div>
            {/* Only sent when changed, so an edit that doesn't touch types never rewrites them. */}
            {typeIds ? <input type="hidden" name="type_ids" value={JSON.stringify(typeIds)} /> : null}
            <p className="text-xs text-muted mt-1.5">
              Applies to every edition of {label || "this series"}. Pick as many as fit.
            </p>
          </>
        ) : (
          <p className="text-xs text-muted">
            No event types yet — <a href="/settings#event-setup" className="text-signal underline">create them in Settings</a>.
          </p>
        )}
      </div>

      <h3 className="sm:col-span-2 text-xs font-medium -mb-2 mt-1">Where</h3>

      <Field label="City" htmlFor="ev-city" error={shown("city")}>
        {newCity ? (
          <span className="flex gap-2">
            <input id="ev-city" name="city_new" value={v.city} onChange={set("city")} onBlur={blur("city")}
                   placeholder="Yogyakarta" aria-invalid={!!shown("city")} />
            {setup.cities.length ? (
              <button type="button" onClick={() => { setNewCity(false); setV({ ...v, city: "" }); }}
                      className="text-xs text-muted underline whitespace-nowrap">Pick existing</button>
            ) : null}
          </span>
        ) : (
          <select id="ev-city" name="city" value={v.city} onBlur={blur("city")} aria-invalid={!!shown("city")}
                  onChange={(e) => e.target.value === NEW ? (setNewCity(true), setV({ ...v, city: "" })) : set("city")(e)}>
            <option value="" disabled>Choose a city</option>
            {setup.cities.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
            <option value={NEW}>New city…</option>
          </select>
        )}
      </Field>

      <Field label="Edition" htmlFor="ev-edition" error={shown("edition")}
             hint={`Optional — defaults to the year${v.event_date ? ` (${v.event_date.slice(0, 4)})` : " of the event"}.`}>
        <input id="ev-edition" name="edition" value={v.edition} onChange={set("edition")} onBlur={blur("edition")}
               placeholder={v.event_date.slice(0, 4) || "2026"} />
      </Field>

      <div className="sm:col-span-2 rounded-2xl bg-sunken px-4 py-3 text-xs" aria-live="polite">
        <span className="text-muted">Will appear as </span>
        <span className="font-medium">{check.ok ? check.value.name : v.name.trim() || "—"}</span>
        <span className="text-muted">
          {" · "}{label || "no category"}
          {" · "}{(check.ok ? check.value.city : v.city.trim()) || "no city"}
          {" · "}{eventDateRange(v.event_date, v.end_date) || "date from the data once imported"}
        </span>
      </div>

      <div className="sm:col-span-2 flex flex-wrap items-center gap-3">
        <button type="submit" disabled={busy}
          className="rounded-full bg-ink text-paper min-h-10 px-5 text-xs font-medium hover:bg-ink/85 disabled:opacity-40">
          {busy ? (event ? "Saving…" : "Creating…") : (event ? "Save changes" : "Create event")}
        </button>
        {onCancel ? (
          <button type="button" onClick={onCancel} className="text-xs text-muted underline">Cancel</button>
        ) : null}
        {serverError ? <p role="alert" className="text-danger text-xs">{serverError}</p> : null}
      </div>
    </form>
  );
}

function Field({ label, htmlFor, hint, error, children }: {
  label: string; htmlFor: string; hint?: string; error?: string; children: React.ReactNode;
}) {
  return (
    <div>
      <label className="block text-xs text-muted mb-1.5" htmlFor={htmlFor}>{label}</label>
      {children}
      {error ? <p className="text-xs text-danger mt-1.5" id={`${htmlFor}-error`}>{error}</p>
        : hint ? <p className="text-xs text-muted mt-1.5">{hint}</p> : null}
    </div>
  );
}
