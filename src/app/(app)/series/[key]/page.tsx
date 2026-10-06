import Link from "next/link";
import { notFound } from "next/navigation";
import { getSeriesAnalysis, isDemo } from "@/lib/data";
import { eventDateRange } from "@/lib/event-input";
import { DemoBanner, PaceChart, PageHeader, PillButton, Stat, Table, Td, Th, idr, idrShort, num } from "@/components/ui";
import { ArrowUpRightIcon } from "@/components/icons";

const pct = (n: number, of: number) => `${Math.round((n / Math.max(of, 1)) * 100)}%`;

/** A labelled horizontal bar, the dashboard's treatment. */
function Bars({ rows, tone = "bg-signal" }: { rows: { label: string; value: number }[]; tone?: string }) {
  const max = Math.max(...rows.map((r) => r.value), 1);
  return (
    <div className="flex flex-col gap-1">
      {rows.map((r) => (
        <div key={r.label} className="flex items-center gap-3 px-2 min-h-8">
          <span className="w-28 text-xs truncate" title={r.label}>{r.label}</span>
          <span className="flex-1 h-1.5 rounded-full bg-sunken" aria-hidden>
            <span className={`block h-full rounded-full ${tone}`} style={{ width: `${(r.value / max) * 100}%` }} />
          </span>
          <span className="tnum w-12 text-right text-xs">{num(r.value)}</span>
        </div>
      ))}
    </div>
  );
}

function Card({ title, children, className = "" }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`card p-5 ${className}`}>
      <h2 className="text-sm font-medium mb-3">{title}</h2>
      {children}
    </section>
  );
}

export default async function SeriesPage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const found = await getSeriesAnalysis(key);
  if (!found) notFound();
  const { label, types, analysis: s, pace, crossPromo } = found;
  const { totals, audience } = s;
  const eventIds = s.editions.map((e) => e.id);
  const campaignFilter = encodeURIComponent(JSON.stringify({ events: eventIds }));

  return (
    <>
      <PageHeader title={label} eyebrow={
        <>
          <Link href="/events" className="hover:text-ink">Events</Link> / Series
          {types.length ? ` · ${types.join(", ")}` : ""} · {s.editions.length} edition{s.editions.length === 1 ? "" : "s"}
        </>
      }>
        {eventIds.length ? <PillButton href={`/campaigns/new?filter=${campaignFilter}`}>Campaign to this series →</PillButton> : null}
      </PageHeader>
      {isDemo ? <DemoBanner /> : null}

      {s.editions.length === 0 ? (
        <p className="card px-5 py-4 text-xs text-muted">
          No editions in this series yet. Create one on the <Link href="/events" className="underline">Events page</Link> and import its export.
        </p>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-4">
            <Stat label="People across all editions" value={num(totals.people)} hint="Each person counted once" />
            <Stat label="Tickets" value={num(totals.tickets)} hint={`${s.editions.length} editions`} />
            <Stat label="Revenue" value={idrShort(totals.revenue)}
              hint={totals.unpricedTickets
                ? `${idr(totals.revenue)} — understated: ${num(totals.unpricedTickets)} tickets in unpriced tiers`
                : idr(totals.revenue)} />
            <Stat label="Came to more than one edition" value={num(totals.repeaters)}
              hint={`${pct(totals.repeaters, totals.people)} of the series audience`} />
          </div>

          <section className="mb-4">
            <h2 className="text-sm font-medium mb-3">Edition by edition</h2>
            <Table>
              <thead>
                <tr>
                  <Th>Edition</Th><Th>Show day</Th><Th>Tickets sold</Th><Th right>Buyers</Th><Th right>People</Th>
                  <Th right>New</Th><Th right>Returning</Th><Th right>Tickets</Th><Th right>Revenue</Th><Th>{""}</Th>
                </tr>
              </thead>
              <tbody>
                {s.editions.map((e) => (
                  <tr key={e.id}>
                    <Td><Link href={`/events/${e.id}`} className="underline">{e.name}</Link></Td>
                    <Td tnum>{eventDateRange(e.date, e.endDate) || "—"}</Td>
                    <Td tnum>{e.firstSale ? eventDateRange(e.firstSale, e.lastSale) : "—"}</Td>
                    <Td right tnum>{num(e.buyers)}</Td>
                    <Td right tnum>{num(e.audience)}</Td>
                    <Td right tnum>{num(e.newcomers)}</Td>
                    <Td right tnum>
                      {num(e.returning)} <span className="text-muted">({pct(e.returning, e.audience)})</span>
                    </Td>
                    <Td right tnum>{num(e.tickets)}</Td>
                    <Td right tnum>
                      {e.unpricedTickets ? <span className="text-signal" title={`${num(e.unpricedTickets)} tickets in unpriced tiers`}>
                        {idr(e.revenue)}*</span> : idr(e.revenue)}
                    </Td>
                    <Td right>
                      <Link href={`/events/${e.id}`} aria-label={`Analytics for ${e.name}`} className="text-muted hover:text-ink">
                        <ArrowUpRightIcon className="w-4 h-4" />
                      </Link>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            {totals.unpricedTickets ? (
              <p className="text-xs text-muted mt-2">
                * Understated: some tiers have no price. <Link href="/events" className="underline">Enter the missing prices</Link>.
              </p>
            ) : null}
          </section>

          {pace.series.length ? (
            <section className="card p-5 mb-4">
              <h2 className="text-sm font-medium mb-1">Sales pace</h2>
              <p className="text-xs text-muted mb-3">Tickets sold so far, by days before each edition&apos;s show day.</p>
              <PaceChart series={pace.series} span={pace.span}
                label={`Cumulative tickets by days before the show for ${pace.series.map((x) => x.name).join(", ")}`} />
              {pace.checkpoints.length ? (
                <div className="overflow-x-auto mt-4">
                  <table className="data-table w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="text-muted">
                        <th className="font-medium px-2 py-2 border-b border-line">Sold by</th>
                        {pace.series.map((x) => <th key={x.id} className="font-medium px-2 py-2 border-b border-line text-right">{x.name}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {pace.checkpoints.map((c) => (
                        <tr key={c.daysBefore}>
                          <td className="px-2 py-2 border-b border-line">{c.daysBefore ? `${c.daysBefore} days before` : "Show day (final)"}</td>
                          {c.editions.map((e) => (
                            <td key={e.id} className="px-2 py-2 border-b border-line text-right tnum">
                              {num(e.tickets)} <span className="text-muted">({Math.round(e.share * 100)}%)</span>
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </section>
          ) : null}

          {crossPromo.length ? (
            <section className="card p-5 mb-4">
              <h2 className="text-sm font-medium mb-1">Cross-promotion</h2>
              <p className="text-xs text-muted mb-3">
                Audiences that haven&apos;t met yet. Each list opens in People, ready to export or turn into a campaign.
              </p>
              <div className="grid md:grid-cols-2 gap-3">
                {crossPromo.map((c) => (
                  <div key={c.brand} className="rounded-2xl border border-line p-4 text-xs">
                    <div className="font-medium text-sm mb-2">{label} × {c.label}</div>
                    <Link href={`/people?brand=${key}&notBrand=${c.brand}`} className="flex justify-between gap-3 py-1 hover:text-ink">
                      <span>{label} people who never went to {c.label}</span>
                      <span className="tnum text-signal whitespace-nowrap">{num(c.oursNotTheirs)} →</span>
                    </Link>
                    <Link href={`/people?brand=${c.brand}&notBrand=${key}`} className="flex justify-between gap-3 py-1 hover:text-ink">
                      <span>{c.label} people who never came to {label}</span>
                      <span className="tnum text-signal whitespace-nowrap">{num(c.theirsNotOurs)} →</span>
                    </Link>
                    <div className="flex justify-between gap-3 py-1 text-muted">
                      <span>Already at both</span><span className="tnum">{num(c.shared)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          <div className="grid md:grid-cols-2 gap-4 mb-4">
            <Card title="Did they come back?">
              {s.retention.length ? (
                <div className="flex flex-col gap-4">
                  {s.retention.map((r) => (
                    <div key={r.from + r.to}>
                      <div className="flex items-baseline justify-between text-xs mb-1.5">
                        <span>{r.from} → {r.to}</span>
                        <span className="tnum"><b className="font-medium text-base">{pct(r.cameBack, r.people)}</b>
                          <span className="text-muted"> · {num(r.cameBack)} of {num(r.people)}</span></span>
                      </div>
                      <span className="block h-2 rounded-full bg-sunken" aria-hidden>
                        <span className="block h-full rounded-full bg-signal" style={{ width: pct(r.cameBack, r.people) }} />
                      </span>
                    </div>
                  ))}
                  <p className="text-xs text-muted">
                    Who didn&apos;t come back is your win-back list:{" "}
                    {s.retention.map((r, i) => {
                      const from = s.editions[i], to = s.editions[i + 1];
                      return (
                        <Link key={r.from} href={`/people?event=${from.id}&notEvent=${to.id}`} className="underline mr-2">
                          {r.from}, not {r.to}
                        </Link>
                      );
                    })}
                  </p>
                </div>
              ) : <p className="text-xs text-muted">Needs at least two editions.</p>}
            </Card>
            <Card title="Editions attended">
              <Bars rows={s.loyalty.map((l) => ({ label: `${l.editions} edition${l.editions === 1 ? "" : "s"}`, value: l.people }))} />
            </Card>
          </div>

          <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4 mb-4">
            <Card title="Age">
              <Bars tone="bg-muted" rows={[...audience.ages.map((a) => ({ label: a.label, value: a.people })),
                { label: "Not derived", value: audience.noAge }]} />
            </Card>
            <Card title="Gender">
              <Bars tone="bg-muted" rows={[
                { label: "Women", value: audience.genders.F }, { label: "Men", value: audience.genders.M },
                { label: "Not derived", value: audience.genders.unknown }]} />
            </Card>
            <Card title={`Top regions · known for ${pct(totals.people - audience.noRegion, totals.people)}`} className="md:col-span-2 xl:col-span-1">
              {audience.provinces.length
                ? <Bars tone="bg-muted" rows={audience.provinces.map(([label, value]) => ({ label, value }))} />
                : <p className="text-xs text-muted">No regions derived yet.</p>}
            </Card>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <Stat label="Reachable on WhatsApp" value={num(audience.reachableWa)}
              hint={`${pct(audience.reachableWa, totals.people)} of the series audience`} />
            <Stat label="Reachable by email" value={num(audience.reachableEmail)}
              hint={`${pct(audience.reachableEmail, totals.people)} of the series audience`} />
          </div>
        </>
      )}
    </>
  );
}
