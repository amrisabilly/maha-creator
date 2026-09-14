"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteEvent } from "@/app/actions";
import { EventForm } from "@/components/event-form";
import type { EventRow } from "@/lib/types";

/**
 * A single "⋯" menu (native <details>, no library) instead of two loose
 * text links — one predictable spot for actions per row, not a pair of
 * links competing with the buyer/ticket stats for attention.
 */
export function EventActions({ event, brands }: { event: EventRow; brands: string[] }) {
  const router = useRouter();
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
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

  if (editing) {
    return (
      <div className="mt-2 mb-4">
        <EventForm
          brands={brands}
          event={event}
          onCancel={() => setEditing(false)}
          onSaved={() => { setEditing(false); router.refresh(); }}
        />
      </div>
    );
  }

  if (confirming) {
    return (
      <div className="text-right shrink-0">
        <span className="flex items-center gap-2 text-xs justify-end">
          <span className="text-muted whitespace-nowrap">Delete this event?</span>
          <button
            type="button"
            disabled={pending}
            onClick={() => start(async () => {
              const res = await deleteEvent(event.id);
              if (res.ok) router.refresh();
              else { setError(res.error); setConfirming(false); }
            })}
            className="text-danger underline font-medium whitespace-nowrap disabled:opacity-40"
          >
            {pending ? "Deleting…" : "Yes, delete"}
          </button>
          <button type="button" onClick={() => setConfirming(false)}
                  className="text-muted underline whitespace-nowrap">
            Cancel
          </button>
        </span>
        {error ? <p className="text-danger text-xs mt-1 max-w-xs">{error}</p> : null}
      </div>
    );
  }

  return (
    <details ref={detailsRef} className="relative shrink-0">
      <summary
        aria-label={`Actions for ${event.name}`}
        className="list-none cursor-pointer w-7 h-7 flex items-center justify-center rounded-md
                   text-muted leading-none hover:bg-line/60 hover:text-ink"
      >
        ⋯
      </summary>
      <div className="absolute right-0 z-10 mt-1 card p-1 w-28 text-xs">
        <button
          type="button"
          onClick={() => { if (detailsRef.current) detailsRef.current.open = false; setEditing(true); }}
          className="block w-full text-left px-2 py-1.5 rounded-md hover:bg-line/60"
        >
          Edit
        </button>
        <button
          type="button"
          onClick={() => {
            if (detailsRef.current) detailsRef.current.open = false;
            setConfirming(true);
            setError(null);
          }}
          className="block w-full text-left px-2 py-1.5 rounded-md text-danger hover:bg-danger/10"
        >
          Delete
        </button>
      </div>
    </details>
  );
}
