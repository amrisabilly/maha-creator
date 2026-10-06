"use client";
import { useState, useTransition } from "react";
import { setTierPrice, setTierRank, suggestTierRanks } from "@/app/actions";
import type { TierRow } from "@/lib/types";
import { idr } from "@/components/ui";

/**
 * Price and rank per tier. Rank 1 is the cheapest paid tier; the score's
 * "tier position", Top tier and Upgrader all read it. Free tiers stay unranked.
 */
export function TierPrices({ tiers, canEdit = true }: { tiers: TierRow[]; canEdit?: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>(
    Object.fromEntries(tiers.map((t) => [t.id, t.price_idr != null ? String(t.price_idr) : ""])),
  );
  const [ranks, setRanks] = useState<Record<string, string>>(
    Object.fromEntries(tiers.map((t) => [t.id, t.rank != null ? String(t.rank) : ""])),
  );
  const sorted = [...tiers].sort((a, b) =>
    (a.rank ?? 0) - (b.rank ?? 0) || (a.price_idr ?? 0) - (b.price_idr ?? 0) || a.display_name.localeCompare(b.display_name));
  const unranked = tiers.filter((t) => t.rank == null && (t.price_idr ?? 0) > 0).length;

  function flash(tierId: string) { setSaved(tierId); setTimeout(() => setSaved(null), 1200); }

  function save(tierId: string) {
    const raw = draft[tierId]?.replace(/\D/g, "");
    const before = tiers.find((t) => t.id === tierId)?.price_idr ?? null;
    const next = raw ? Number(raw) : null;
    if (next === before) return;
    start(async () => {
      setError(null);
      const res = await setTierPrice(tierId, next);
      if (res.ok) flash(tierId); else setError(res.error);
    });
  }

  function saveRank(tierId: string) {
    const raw = ranks[tierId]?.replace(/\D/g, "");
    const next = raw ? Number(raw) : null;
    if (next === (tiers.find((t) => t.id === tierId)?.rank ?? null)) return;
    start(async () => {
      setError(null);
      const res = await setTierRank(tierId, next);
      if (res.ok) flash(tierId); else setError(res.error);
    });
  }

  function suggest() {
    start(async () => {
      setError(null);
      const res = await suggestTierRanks(tiers[0].event_id);
      if (!res.ok) setError(res.error);
    });
  }

  return (
    <div className="rounded-2xl border border-line overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-line text-xs">
        <span className="text-muted">
          Rank 1 is the cheapest paid tier, by price per person (&ldquo;Berdua&rdquo; and &ldquo;Couple&rdquo; tickets admit two).
          Free tiers stay unranked.
          {unranked ? <span className="text-signal"> {unranked} paid tier{unranked === 1 ? "" : "s"} unranked.</span> : null}
        </span>
        {canEdit ? (
          <button type="button" onClick={suggest} disabled={pending}
            className="rounded-full border border-line min-h-8 px-3 font-medium hover:border-muted disabled:opacity-50">
            {pending ? "Saving…" : "Suggest ranks"}
          </button>
        ) : null}
      </div>
      {error ? <p className="text-danger text-xs px-4 pt-3">{error}</p> : null}
      <table className="w-full border-collapse">
        <thead>
          <tr className="text-xs text-muted">
            <th className="text-left font-medium px-4 py-2.5 border-b border-line">Tier</th>
            <th className="text-right font-medium px-4 py-2.5 border-b border-line w-24">Rank</th>
            <th className="text-right font-medium px-4 py-2.5 border-b border-line w-64">Price (IDR)</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((t) => (
            <tr key={t.id} className={saved === t.id ? "flash" : undefined}>
              <td className="px-4 py-2 border-b border-line">
                {t.display_name}
                <span className="text-muted text-xs"> · {t.raw_label}</span>
              </td>
              <td className="px-4 py-2 border-b border-line text-right">
                <input
                  inputMode="numeric"
                  className="tnum text-right max-w-14"
                  aria-label={`Rank for ${t.display_name}`}
                  placeholder="—"
                  value={ranks[t.id] ?? ""}
                  onChange={(e) => setRanks({ ...ranks, [t.id]: e.target.value })}
                  onBlur={() => saveRank(t.id)}
                  disabled={pending || !canEdit}
                />
              </td>
              <td className="px-4 py-2 border-b border-line text-right">
                <span className="flex items-center gap-2 justify-end">
                  <input
                    inputMode="numeric"
                    className="tnum text-right max-w-28"
                    aria-label={`Price for ${t.display_name}`}
                    placeholder={t.price_idr == null ? "not set" : ""}
                    value={draft[t.id] ?? ""}
                    onChange={(e) => setDraft({ ...draft, [t.id]: e.target.value })}
                    onBlur={() => save(t.id)}
                    disabled={pending || !canEdit}
                  />
                  <span className="text-muted text-xs w-28 text-left tnum whitespace-nowrap">
                    {draft[t.id] ? idr(Number(draft[t.id].replace(/\D/g, ""))) : "—"}
                  </span>
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
