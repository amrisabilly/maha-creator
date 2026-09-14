"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { EventForm } from "@/components/event-form";
import { GhostPillButton } from "@/components/ui";

export function NewEventPanel({ brands }: { brands: string[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  if (!open) {
    return <GhostPillButton onClick={() => setOpen(true)}>+ New event</GhostPillButton>;
  }

  return (
    <div className="mb-6">
      <EventForm
        brands={brands}
        onCancel={() => setOpen(false)}
        onCreated={() => { setOpen(false); router.refresh(); }}
      />
    </div>
  );
}
