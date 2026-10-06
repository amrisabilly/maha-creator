"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export function CampaignProgress({ campaignId }: { campaignId: string }) {
  const router = useRouter();
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState<string | null>(null);
  async function process() {
    setBusy(true); setError(null);
    try {
      let processed: number;
      do {
        const res = await fetch("/api/campaigns/process",{ method:"POST",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({campaignId}) });
        const result = await res.json();
        if (!res.ok) throw new Error(result.error || "Could not continue sending");
        processed = result.processed;
        router.refresh();
      } while (processed > 0);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not continue sending"); }
    finally { setBusy(false); }
  }
  return <div className="my-4 text-xs">
    <button type="button" onClick={process} disabled={busy} className="rounded-full border border-line min-h-10 px-5 text-xs font-medium hover:border-muted disabled:opacity-40">
      {busy ? "Sending…" : "Continue sending"}
    </button>
    {error ? <p className="text-danger mt-2">{error}</p> : null}
  </div>;
}
