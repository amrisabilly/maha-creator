"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteEvent, previewDeleteEvent, type EventDeleteImpact } from "@/app/actions";
import { EventForm } from "@/components/event-form";
import type { EventRow, EventSetup } from "@/lib/types";

/**
 * A single "⋯" menu (native <details>, no library) instead of two loose
 * text links — one predictable spot for actions per row, not a pair of
 * links competing with the buyer/ticket stats for attention.
 */
export function EventActions({ event, events, setup, canEdit = false, canDelete = false }: {
  event: EventRow; events: EventRow[]; setup: EventSetup; canEdit?: boolean; canDelete?: boolean;
}) {
  const router = useRouter();
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [impact, setImpact] = useState<EventDeleteImpact | null>(null);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (detailsRef.current && !detailsRef.current.contains(e.target as Node)) {
        detailsRef.current.open = false;
      }
    }
    document.addEventListener("click", onDocClick);
    return () => document.removeEventListener("click", onDocClick);
  }, []);

  if (!canEdit && !canDelete) return null;

  if (editing) {
    return (
      <div className="mt-2 mb-4">
        <EventForm
          events={events}
          setup={setup}
          event={event}
          onCancel={() => setEditing(false)}
          onSaved={() => { setEditing(false); router.refresh(); }}
        />
      </div>
    );
  }

  if (confirming) {
    const empty = impact && !impact.orders && !impact.imports;
    const nameMatches = typed.trim() === event.name.trim();
    const cancel = () => { setConfirming(false); setImpact(null); setTyped(""); };
    return (
      <div className="text-right shrink-0 text-xs max-w-sm">
        {!impact ? (
          <span className="text-muted">{error ? null : "Checking what this would remove…"}</span>
        ) : empty ? (
          <p className="text-muted">Delete {event.name}? It has no sales or imports.</p>
        ) : (
          <>
            <p className="text-danger font-medium">This permanently removes {event.name} and:</p>
            <ul className="text-muted tnum mt-1 space-y-0.5">
              <li>{impact.orders} orders and {impact.tickets} tickets</li>
              <li>{impact.imports} import{impact.imports === 1 ? "" : "s"}</li>
              <li>{impact.peopleRemoved} buyers with no other purchase</li>
              {impact.peopleKept ? <li>{impact.peopleKept} buyers of other events are kept</li> : null}
            </ul>
            <label className="block mt-2 text-muted">
              Type <span className="text-ink font-medium">{event.name}</span> to confirm
              <input
                className="block w-full mt-1 text-right"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                aria-label={`Type ${event.name} to confirm`}
                autoFocus
              />
            </label>
          </>
        )}
        <span className="flex items-center gap-2 justify-end mt-2">
          {impact ? <button
            type="button"
            disabled={pending || (!empty && !nameMatches)}
            onClick={() => start(async () => {
              setError(null);
              try {
                const res = await deleteEvent(event.id);
                if (res.ok) { cancel(); router.refresh(); }
                else setError(res.error);
              } catch {
                setError("Could not confirm the deletion. Refresh the page and try again.");
              }
            })}
            className="text-danger underline font-medium whitespace-nowrap disabled:opacity-40"
          >
            {pending ? "Deleting…" : empty ? "Yes, delete" : "Delete everything"}
          </button> : null}
          <button type="button" disabled={pending} onClick={cancel}
                  className="text-muted underline whitespace-nowrap">
            Cancel
          </button>
        </span>
        {error ? <p role="alert" className="text-danger mt-1">{error}</p> : null}
      </div>
    );
  }

  return (
    <details ref={detailsRef} className="relative shrink-0">
      <summary
        aria-label={`Actions for ${event.name}`}
        className="list-none cursor-pointer w-9 h-9 flex items-center justify-center rounded-full border border-line
                   text-muted leading-none hover:bg-sunken hover:text-ink"
      >
        ⋯
      </summary>
      <div className="absolute right-0 z-10 mt-1 card p-1 w-28 text-xs">
        {canEdit ? <button
          type="button"
          onClick={() => { if (detailsRef.current) detailsRef.current.open = false; setEditing(true); }}
          className="block w-full text-left px-2 py-1.5 rounded-xl hover:bg-sunken"
        >
          Edit
        </button> : null}
        {canDelete ? <button
          type="button"
          onClick={async () => {
            if (detailsRef.current) detailsRef.current.open = false;
            setConfirming(true);
            setError(null);
            const res = await previewDeleteEvent(event.id);
            if (res.ok) setImpact(res.impact);
            else setError(res.error);
          }}
          className="block w-full text-left px-2 py-1.5 rounded-xl text-danger hover:bg-danger/10"
        >
          Delete
        </button> : null}
      </div>
    </details>
  );
}
