"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { EventForm } from "@/components/event-form";
import { GhostPillButton } from "@/components/ui";
import type { EventRow, EventSetup } from "@/lib/types";

export function NewEventPanel({ events, setup }: { events: EventRow[]; setup: EventSetup }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  if (!open) {
    return <GhostPillButton onClick={() => setOpen(true)}>+ New event</GhostPillButton>;
  }

  return (
    <div className="mb-6 basis-full">
      <EventForm
        events={events}
        setup={setup}
        onCancel={() => setOpen(false)}
        onSaved={() => { setOpen(false); router.refresh(); }}
      />
    </div>
  );
}
