"use client";
import { useState, useTransition } from "react";
import { setTierPrice } from "@/app/actions";
import type { TierRow } from "@/lib/types";
import { idr } from "@/components/ui";

export function TierPrices({ tiers }: { tiers: TierRow[] }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>(
    Object.fromEntries(tiers.map((t) => [t.id, t.price_idr != null ? String(t.price_idr) : ""])),
  );

  function save(tierId: string) {
    const raw = draft[tierId]?.replace(/\D/g, "");
    start(async () => {
      setError(null);
      const res = await setTierPrice(tierId, raw ? Number(raw) : null);
      if (res.ok) { setSaved(tierId); setTimeout(() => setSaved(null), 1200); }
      else setError(res.error);
    });
  }

  return (
    <div className="rounded-2xl border border-line overflow-hidden">
      {error ? <p className="text-danger text-xs px-4 pt-3">{error}</p> : null}
      <table className="w-full border-collapse">
        <thead>
          <tr className="text-xs text-muted">
            <th className="text-left font-medium px-4 py-2.5 border-b border-line">Tier</th>
            <th className="text-right font-medium px-4 py-2.5 border-b border-line w-20">Rank</th>
            <th className="text-right font-medium px-4 py-2.5 border-b border-line w-64">Price (IDR)</th>
          </tr>
        </thead>
        <tbody>
          {tiers.map((t) => (
            <tr key={t.id} className={saved === t.id ? "flash" : undefined}>
              <td className="px-4 py-2 border-b border-line">
                {t.display_name}
                <span className="text-muted text-xs"> · {t.raw_label}</span>
              </td>
              <td className="px-4 py-2 border-b border-line text-right tnum">{t.rank ?? "—"}</td>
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
                    disabled={pending}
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
