"use client";
import { useEffect } from "react";

/**
 * A transient corner notification, separate from the page's own persistent
 * result panels (e.g. the "Import complete" card) — this is the "it worked"
 * heads-up, not the detail.
 */
export function Toast({ message, onClose }: { message: string; onClose: () => void }) {
  useEffect(() => {
    const t = setTimeout(onClose, 5000);
    return () => clearTimeout(t);
  }, [onClose]);

  return (
    <div
      role="status"
      className="card fixed bottom-4 right-4 z-50 flex items-center gap-3 px-4 py-3 text-sm border border-positive/30"
    >
      <span className="text-positive" aria-hidden>✓</span>
      <span>{message}</span>
      <button type="button" onClick={onClose} aria-label="Dismiss" className="text-muted hover:text-ink">
        ×
      </button>
    </div>
  );
}
