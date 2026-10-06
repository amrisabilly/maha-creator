"use client";
import { useState } from "react";

/**
 * One event on the Events page, with its tier table folded away until it's
 * needed. The header stays visible — name, stats, the ⋯ menu — so the list
 * scans as a list, and a tier table only opens when prices need entering.
 */
export function EventSection({ title, meta, actions, children }: {
  title: React.ReactNode;
  meta: React.ReactNode;
  actions: React.ReactNode;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);

  return (
    <section className="card px-5 py-4">
      <div className="flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          className="flex items-baseline gap-2 text-left min-w-0 hover:text-signal"
        >
          <span
            aria-hidden
            className={`text-xs text-muted inline-block transition-transform ${open ? "rotate-90" : ""}`}
          >
            ▸
          </span>
          {title}
        </button>
        <div className="flex items-center gap-3 shrink-0">
          {meta}
          {actions}
        </div>
      </div>
      {open ? <div className="mt-4">{children}</div> : null}
    </section>
  );
}
