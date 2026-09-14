"use client";
import { useId, useState, useTransition } from "react";
import { createEvent } from "@/app/actions";

/**
 * Create-event form (PRD §10.2: "Map the file to an existing event or create
 * a new one"). Used inline in the Importer, and standalone on the Events
 * screen where the same action previously had no UI attached to it.
 */
export function EventForm({ brands, onCreated, onCancel }: {
  brands: string[];
  onCreated: (event: { id: string; name: string }) => void;
  onCancel?: () => void;
}) {
  const listId = useId();
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function submit(form: FormData) {
    setError(null);
    start(async () => {
      const res = await createEvent(form);
      if (res.ok) onCreated(res.event);
      else setError(res.error);
    });
  }

  return (
    <form action={submit} className="card p-4 grid sm:grid-cols-2 gap-3">
      <Field label="Event name" htmlFor="ev-name">
        <input id="ev-name" name="name" required placeholder="Carnaval of Screams 2026" />
      </Field>

      <Field label="Category" htmlFor="ev-brand" hint="e.g. Carnaval of Screams, Get Real, Combat series — a new one needs no setup">
        <input id="ev-brand" name="brand" required list={listId} placeholder="carnaval_of_screams" />
        <datalist id={listId}>
          {brands.map((b) => <option key={b} value={b} />)}
        </datalist>
      </Field>

      <Field label="Year / edition" htmlFor="ev-edition" hint="optional — free text, e.g. 2026 or 2026-03">
        <input id="ev-edition" name="edition" placeholder="2026" />
      </Field>

      <Field label="Date" htmlFor="ev-date">
        <input id="ev-date" name="event_date" type="date" required />
      </Field>

      <Field label="City" htmlFor="ev-city" hint="optional">
        <input id="ev-city" name="city" placeholder="Yogyakarta" />
      </Field>

      <div className="sm:col-span-2 flex items-center gap-3 pt-1">
        <button type="submit" disabled={busy}
          className="rounded-full bg-ink text-paper px-4 py-2 text-xs font-medium hover:opacity-90 disabled:opacity-40">
          {busy ? "Creating…" : "Create event"}
        </button>
        {onCancel ? (
          <button type="button" onClick={onCancel}
            className="text-xs text-muted underline">
            Cancel
          </button>
        ) : null}
        {error ? <p className="text-danger text-xs">{error}</p> : null}
      </div>
    </form>
  );
}

function Field({ label, htmlFor, hint, children }: {
  label: string; htmlFor: string; hint?: string; children: React.ReactNode;
}) {
  return (
    <div>
      <label className="block text-xs text-muted mb-1" htmlFor={htmlFor}>{label}</label>
      {children}
      {hint ? <p className="text-xs text-muted mt-1">{hint}</p> : null}
    </div>
  );
}
