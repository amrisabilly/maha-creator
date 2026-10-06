import Link from "next/link";
import type { DataHealth } from "@/lib/data";
import { date, num } from "@/components/ui";

type Issue = { level: "error" | "warning" | "info"; text: React.ReactNode; fix?: { href: string; label: string } };

const DOT = { error: "bg-danger", warning: "bg-signal", info: "bg-muted" } as const;

/**
 * Every known reason a figure on screen is incomplete, and how to fix it.
 * "Errors" change numbers you'd quote (revenue, audience sizes); "warnings"
 * are missing details; "info" is a limit of the source data, not a fault.
 */
export function DataHealthPanel({ health: h }: { health: DataHealth }) {
  const issues: Issue[] = [];

  for (const e of h.unpricedTiers) {
    issues.push({ level: "error",
      text: <><b className="font-medium">{e.event}</b>: {e.tiers} tier{e.tiers === 1 ? " has" : "s have"} no price, so {num(e.tickets)} tickets
        count as Rp 0 in revenue and buying-power scores stay off.</>,
      fix: { href: "/events", label: "Enter prices" } });
  }
  for (const e of h.soldAfterEvent ?? []) {
    issues.push({ level: "error",
      text: <><b className="font-medium">{e.event}</b>: {num(e.after)} of {num(e.orders)} orders are dated after the
        event&apos;s last day ({date(e.lastDay)}); sales ran until {date(e.lastSale)}. The event date is probably when
        sales opened — set it to the show day, and put the sales period under Ticket sales. Until then, &ldquo;how far
        ahead people bought&rdquo; is wrong for this event.</>,
      fix: { href: "/events", label: "Edit event" } });
  }
  if (h.unlinkedPeople) {
    issues.push({ level: "error",
      text: <><b className="font-medium">{num(h.unlinkedPeople)} people</b> aren&apos;t linked to any event — companions on group
        orders, imported before tickets recorded who holds them. They&apos;re missing from every event&apos;s audience.
        Re-import {h.unlinkedFiles.length ? h.unlinkedFiles.join(" and ") : "the original exports"} to link them; nothing is duplicated.</>,
      fix: { href: "/import", label: "Re-import" } });
  }
  if (h.needsReview) {
    issues.push({ level: "error",
      text: <><b className="font-medium">{num(h.needsReview)} people</b> are flagged for review: one phone number bought under
        several IDs, so their name and demographics may be a companion&apos;s.</>,
      fix: { href: "/people", label: "Review" } });
  }
  for (const e of h.eventsWithoutSales) {
    issues.push({ level: "warning", text: <><b className="font-medium">{e.event}</b> has no sales imported yet.</>,
      fix: { href: "/import", label: "Import" } });
  }
  for (const e of h.eventsMissingCity) {
    issues.push({ level: "warning", text: <><b className="font-medium">{e.event}</b> has no city, so it can&apos;t be compared by location.</>,
      fix: { href: "/events", label: "Edit event" } });
  }
  if (h.noDemographics) {
    issues.push({ level: "info",
      text: <>{num(h.noDemographics)} people ({Math.round((h.noDemographics / Math.max(h.people, 1)) * 100)}%) have no age or
        gender: they gave a passport or driving licence instead of a KTP. Age and gender charts describe everyone else.</> });
  }

  const blocking = issues.filter((i) => i.level !== "info").length;
  return (
    <section className="card p-5 mb-4" aria-labelledby="health-title">
      <div className="flex items-center justify-between gap-3 mb-3">
        <h2 id="health-title" className="text-sm font-medium">Data health</h2>
        <span className={`text-xs font-medium rounded-full px-3 py-1 ${blocking
          ? "bg-danger/15 text-danger" : "trend-up"}`}>
          {blocking ? `${blocking} to fix before quoting these numbers` : "All figures complete"}
        </span>
      </div>
      {issues.length ? (
        <ul className="flex flex-col divide-y divide-line">
          {issues.map((i, n) => (
            <li key={n} className="flex items-start gap-3 py-2.5 text-xs leading-relaxed">
              <span className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${DOT[i.level]}`} aria-hidden />
              <span className="sr-only">{i.level === "error" ? "Affects figures:" : i.level === "warning" ? "Missing detail:" : "Note:"}</span>
              <p className="flex-1 text-muted">{i.text}</p>
              {i.fix ? (
                <Link href={i.fix.href}
                      className="shrink-0 rounded-full border border-line px-3 py-1 font-medium text-ink hover:border-muted">
                  {i.fix.label}
                </Link>
              ) : null}
            </li>
          ))}
        </ul>
      ) : <p className="text-xs text-muted">Every check passes.</p>}
    </section>
  );
}
