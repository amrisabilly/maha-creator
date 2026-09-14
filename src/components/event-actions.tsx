"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteEvent } from "@/app/actions";
import { EventForm } from "@/components/event-form";
import type { EventRow } from "@/lib/types";

export function EventActions({ event, brands }: { event: EventRow; brands: string[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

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

  return (
    <div className="text-right shrink-0">
      <div className="flex items-center gap-3 text-xs justify-end">
        <button type="button" onClick={() => setEditing(true)}
                className="text-muted underline hover:text-ink">
          Edit
        </button>

        {!confirming ? (
          <button type="button" onClick={() => { setConfirming(true); setError(null); }}
                  className="text-danger underline">
            Delete
          </button>
        ) : (
          <span className="flex items-center gap-2">
            <span className="text-muted">Delete this event?</span>
            <button
              type="button"
              disabled={pending}
              onClick={() => start(async () => {
                const res = await deleteEvent(event.id);
                if (res.ok) router.refresh();
                else { setError(res.error); setConfirming(false); }
              })}
              className="text-danger underline font-medium disabled:opacity-40"
            >
              {pending ? "Deleting…" : "Yes, delete"}
            </button>
            <button type="button" onClick={() => setConfirming(false)} className="text-muted underline">
              Cancel
            </button>
          </span>
        )}
      </div>
      {error ? <p className="text-danger text-xs mt-1 max-w-xs">{error}</p> : null}
    </div>
  );
}
