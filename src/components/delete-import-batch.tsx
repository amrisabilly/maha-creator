"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteImportBatch, previewDeleteImportBatch, type BatchDeleteImpact } from "@/app/actions";

/**
 * Undo one import. The impact (how many orders, how many people would be
 * removed entirely) is fetched before asking for confirmation — a delete
 * that touches real buyers deserves a real number, not just "are you sure?".
 */
export function DeleteImportBatch({ batchId }: { batchId: string }) {
  const router = useRouter();
  const [stage, setStage] = useState<"idle" | "loading" | "confirming">("idle");
  const [impact, setImpact] = useState<BatchDeleteImpact | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  async function startConfirm() {
    setError(null);
    setStage("loading");
    const res = await previewDeleteImportBatch(batchId);
    if (res.ok) { setImpact(res.impact); setStage("confirming"); }
    else { setError(res.error); setStage("idle"); }
  }

  if (stage === "confirming" && impact) {
    return (
      <span className="flex items-center gap-2 justify-end text-xs whitespace-nowrap">
        <span className="text-muted">
          Remove {impact.orders} order{impact.orders === 1 ? "" : "s"}
          {impact.peopleRemoved
            ? ` and ${impact.peopleRemoved} ${impact.peopleRemoved === 1 ? "person" : "people"} with no other history`
            : ""}?
        </span>
        <button
          type="button"
          disabled={pending}
          onClick={() => start(async () => {
            const res = await deleteImportBatch(batchId);
            if (res.ok) router.refresh();
            else { setError(res.error); setStage("idle"); }
          })}
          className="text-danger underline font-medium disabled:opacity-40"
        >
          {pending ? "Removing…" : "Yes, remove"}
        </button>
        <button type="button" onClick={() => setStage("idle")} className="text-muted underline">
          Cancel
        </button>
      </span>
    );
  }

  return (
    <span className="block text-right">
      <button type="button" onClick={startConfirm} disabled={stage === "loading"}
              className="text-danger underline text-xs disabled:opacity-40">
        {stage === "loading" ? "Checking…" : "Delete"}
      </button>
      {error ? <p className="text-danger text-xs mt-1 max-w-xs ml-auto">{error}</p> : null}
    </span>
  );
}
