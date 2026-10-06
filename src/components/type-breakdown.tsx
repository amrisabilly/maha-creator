import Link from "next/link";
import type { analyzeTypes } from "@/lib/type-analysis";
import { idr, num } from "@/components/ui";
import { ArrowUpRightIcon } from "@/components/icons";

/**
 * The audience and sales of each event type. A series with several types
 * counts toward each, so the rows overlap rather than add up — said in the
 * footnote, since "Festival 900 + Nightlife 700" isn't 1,600 people.
 */
export function TypeBreakdown({ data, totalPeople }: { data: ReturnType<typeof analyzeTypes>; totalPeople: number }) {
  const { rows, untyped } = data;
  const max = Math.max(...rows.map((r) => r.people), 1);

  return (
    <section className="card p-5 mb-4" aria-labelledby="types-title">
      <div className="flex items-center justify-between gap-3 mb-3">
        <h2 id="types-title" className="text-sm font-medium">By event type</h2>
        <Link href="/settings#event-setup" className="text-xs text-muted hover:text-ink">Manage types</Link>
      </div>

      {rows.length === 0 ? (
        <p className="text-xs text-muted">
          No event types yet. <Link href="/settings#event-setup" className="text-signal underline">Create them in Settings</Link>{" "}
          — Festival, Nightlife, Concert… — and tick them on each series to compare audiences by type.
        </p>
      ) : (
        <>
          <div className="overflow-x-auto -mx-1">
            <table className="data-table w-full border-collapse text-left text-sm">
              <thead>
                <tr className="text-xs text-muted">
                  <th className="font-medium px-1 py-2 border-b border-line">Type</th>
                  <th className="font-medium px-1 py-2 border-b border-line w-[35%]">People</th>
                  <th className="font-medium px-1 py-2 border-b border-line text-right">Editions</th>
                  <th className="font-medium px-1 py-2 border-b border-line text-right">Tickets</th>
                  <th className="font-medium px-1 py-2 border-b border-line text-right">Revenue</th>
                  <th className="border-b border-line" />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="px-1 py-2.5 border-b border-line">
                      <span className="block">{r.name}</span>
                      <span className="block text-xs text-muted">{r.series.length ? r.series.join(", ") : "No series tagged yet"}</span>
                    </td>
                    <td className="px-1 py-2.5 border-b border-line">
                      <span className="flex items-center gap-3">
                        <span className="flex-1 h-1.5 rounded-full bg-sunken" aria-hidden>
                          <span className="block h-full rounded-full bg-signal" style={{ width: `${(r.people / max) * 100}%` }} />
                        </span>
                        <span className="tnum text-xs w-24 text-right whitespace-nowrap">
                          {num(r.people)} <span className="text-muted">({Math.round((r.people / Math.max(totalPeople, 1)) * 100)}%)</span>
                        </span>
                      </span>
                    </td>
                    <td className="px-1 py-2.5 border-b border-line text-right tnum">{num(r.editions)}</td>
                    <td className="px-1 py-2.5 border-b border-line text-right tnum">{num(r.tickets)}</td>
                    <td className="px-1 py-2.5 border-b border-line text-right tnum whitespace-nowrap">{idr(r.revenue)}</td>
                    <td className="px-1 py-2.5 border-b border-line text-right">
                      <Link href={`/people?type=${r.id}`} aria-label={`People who attended ${r.name}`}
                            className="inline-flex text-muted hover:text-ink"><ArrowUpRightIcon className="w-4 h-4" /></Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted mt-3 leading-relaxed">
            A series with several types counts toward each, so rows can overlap. People are buyers of that type&apos;s series.
            {untyped.editions ? (
              <> <span className="text-signal">{num(untyped.editions)} edition{untyped.editions === 1 ? "" : "s"}</span> of{" "}
                {untyped.series.join(", ")} ({num(untyped.tickets)} tickets) have no type and aren&apos;t in any row —{" "}
                <Link href="/settings#event-setup" className="underline">tag them</Link>.</>
            ) : null}
          </p>
        </>
      )}
    </section>
  );
}
