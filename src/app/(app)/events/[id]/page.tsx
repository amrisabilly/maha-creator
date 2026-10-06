import Link from "next/link";
import { notFound } from "next/navigation";
import { categoryLabels, getEventAnalysis, getEventSetup, isDemo } from "@/lib/data";
import { brandLabel } from "@/lib/types";
import { eventDateRange } from "@/lib/event-input";
import { DemoBanner, LineChart, PageHeader, PillButton, Stat, Table, Td, Th, date, idr, idrShort, num } from "@/components/ui";

const pct = (n: number, of: number) => `${Math.round((n / Math.max(of, 1)) * 100)}%`;
const GENDER_LABEL: Record<string, string> = { F: "Women", M: "Men", Unknown: "Not derived" };
const CHANNEL_LABEL: Record<string, string> = { online: "Online", offline: "Offline (on site)" };

/** A labelled horizontal bar, the same treatment the dashboard uses. */
function Bars({ rows, tone = "bg-signal", labelWidth = "w-36" }: {
  rows: { label: string; value: number }[]; tone?: string; labelWidth?: string;
}) {
  const max = Math.max(...rows.map((r) => r.value), 1);
  return (
    <div className="flex flex-col gap-1">
      {rows.map((r) => (
        <div key={r.label} className="flex items-center gap-3 px-2 min-h-8">
          <span className={`${labelWidth} text-xs truncate`} title={r.label}>{r.label}</span>
          <span className="flex-1 h-1.5 rounded-full bg-sunken" aria-hidden>
            <span className={`block h-full rounded-full ${tone}`} style={{ width: `${(r.value / max) * 100}%` }} />
          </span>
          <span className="tnum w-12 text-right text-xs">{num(r.value)}</span>
        </div>
      ))}
    </div>
  );
}

function Card({ title, children, note }: { title: string; children: React.ReactNode; note?: React.ReactNode }) {
  return (
    <section className="card p-4">
      <h2 className="text-sm font-medium mb-3">{title}</h2>
      {children}
      {note ? <p className="text-xs text-muted mt-3">{note}</p> : null}
    </section>
  );
}

export default async function EventAnalysisPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [found, setup] = await Promise.all([getEventAnalysis(id), getEventSetup()]);
  if (!found) notFound();
  const { event, analysis: a } = found;
  const { totals, audience } = a;
  const campaignFilter = encodeURIComponent(JSON.stringify({ events: [event.id] }));

  return (
    <>
      <PageHeader title={event.name} eyebrow={
        <>
          <Link href="/events" className="hover:text-ink">Events</Link> /{" "}
          <Link href={`/series/${event.brand}`} className="hover:text-ink underline">{brandLabel(event.brand, categoryLabels(setup))}</Link>{event.city ? ` · ${event.city}` : ""} · {eventDateRange(event.event_date, event.end_date) || "date set by first import"}
          {totals.firstSale ? ` · tickets sold ${eventDateRange(totals.firstSale, totals.lastSale)}` : ""}
        </>
      }>
        <PillButton href={`/campaigns/new?filter=${campaignFilter}`}>Campaign to buyers →</PillButton>
      </PageHeader>
      {isDemo ? <DemoBanner /> : null}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
        <Stat label="Buyers" value={num(totals.buyers)} href={`/people?event=${event.id}`}
          hint={totals.audience > totals.buyers
            ? `+${num(totals.audience - totals.buyers)} companions on group orders · ${num(totals.audience)} people in all`
            : "Placed an order"} />
        <Stat label="Tickets" value={num(totals.tickets)}
          hint={`${totals.ticketsPerOrder.toFixed(1)} per order · ${num(totals.orders)} orders`
            + (totals.cancelledOrders ? ` · ${num(totals.cancelledOrders)} cancelled` : "")} />
        <Stat label="Revenue" value={idrShort(totals.revenue)}
          hint={totals.unpricedTickets
            ? `${idr(totals.revenue)} — understated: ${num(totals.unpricedTickets)} tickets are in unpriced tiers`
            : `${idr(totals.revenue)}${totals.buyers ? ` · ${idr(totals.revenue / totals.buyers)} per buyer` : ""}`} />
        <Stat label="Returning" value={num(audience.returning)}
          hint={`${pct(audience.returning, totals.audience)} came to an earlier event · ${num(audience.newBuyers)} new`} />
      </div>

      {totals.tickets === 0 ? (
        <p className="card px-4 py-3 mb-6 text-xs text-muted">
          No sales recorded for this event yet. <Link href="/import" className="underline">Import its Artatix export</Link>.
        </p>
      ) : null}

      <section className="mb-6">
        <h2 className="text-sm font-medium mb-3">Sales by tier</h2>
        <Table>
          <thead>
            <tr><Th>Tier</Th><Th right>Price</Th><Th right>Tickets</Th><Th right>Buyers</Th><Th right>Revenue</Th><Th right>Share</Th></tr>
          </thead>
          <tbody>
            {a.tiers.map((t) => (
              <tr key={t.id}>
                <Td>{t.name}<span className="text-muted text-xs"> · {t.rawLabel}</span></Td>
                <Td right tnum>{t.price == null ? <span className="text-signal">not set</span> : idr(t.price)}</Td>
                <Td right tnum>{num(t.tickets)}</Td>
                <Td right tnum>{num(t.buyers)}</Td>
                <Td right tnum>{t.revenue == null ? "—" : idr(t.revenue)}</Td>
                <Td right tnum>{pct(t.tickets, totals.tickets)}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
        {totals.unpricedTickets ? (
          <p className="text-xs text-muted mt-2">
            Revenue leaves out unpriced tiers. <Link href="/events" className="underline">Enter the missing prices</Link>.
          </p>
        ) : null}
      </section>

      <div className="grid md:grid-cols-2 gap-4 mb-6">
        <Card title="When people bought (before the event date)">
          <Bars labelWidth="w-28" rows={a.lead.map((b) => ({ label: b.label, value: b.tickets }))} />
        </Card>
        <Card title="Tickets per week">
          {a.weekly.length ? (
            <LineChart
              points={a.weekly.map((w) => ({
                x: new Date(w.week).toLocaleDateString("en-GB", { day: "numeric", month: "short" }), y: w.tickets }))}
              label={`Tickets sold per week, ${a.weekly.length} weeks from ${date(a.weekly[0].week)}`} />
          ) : <p className="text-xs text-muted">No sales yet.</p>}
        </Card>
      </div>

      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4 mb-6">
        <Card title="Sessions">
          {a.sessions.some((x) => x.label !== "Unknown") ? (
            <Bars tone="bg-ink/30" labelWidth="w-24" rows={a.sessions.map((x) => ({ label: x.label, value: x.count }))} />
          ) : <p className="text-xs text-muted">This event&apos;s exports don&apos;t name a session.</p>}
        </Card>
        <Card title="Age">
          <Bars tone="bg-ink/30" labelWidth="w-20" rows={[...audience.ages.map((b) => ({ label: b.label, value: b.people })),
            { label: "Not derived", value: audience.noAge }]} />
        </Card>
        <Card title="Gender">
          <Bars tone="bg-ink/30" labelWidth="w-20" rows={audience.genders.map((g) => ({ label: GENDER_LABEL[g.label] ?? g.label, value: g.count }))} />
          <h3 className="text-xs text-muted mt-4 mb-2">Orders by channel</h3>
          <Bars tone="bg-ink/30" labelWidth="w-20" rows={a.channels.map((c) => ({ label: CHANNEL_LABEL[c.label] ?? c.label, value: c.count }))} />
        </Card>
      </div>

      <div className="grid md:grid-cols-2 gap-4 mb-6">
        <section>
          <h2 className="text-sm font-medium mb-3">Top regions</h2>
          <Table>
            <tbody>
              {audience.provinces.map((p) => (
                <tr key={p.label}><Td>{p.label}</Td><Td right tnum>{num(p.count)}</Td></tr>
              ))}
            </tbody>
          </Table>
        </section>
        <section>
          <h2 className="text-sm font-medium mb-3">Buyers who also bought</h2>
          {audience.overlap.length ? (
            <Table>
              <thead><tr><Th>Event</Th><Th right>Date</Th><Th right>Shared buyers</Th></tr></thead>
              <tbody>
                {audience.overlap.map((e) => (
                  <tr key={e.id}>
                    <Td><Link href={`/events/${e.id}`} className="underline">{e.name}</Link></Td>
                    <Td right tnum>{date(e.date)}</Td>
                    <Td right tnum>{num(e.buyers)} <span className="text-muted">({pct(e.buyers, totals.audience)})</span></Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          ) : <p className="card px-4 py-3 text-xs text-muted">No buyer of this event bought another one.</p>}
        </section>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Stat label="Reachable on WhatsApp" value={num(audience.reachableWa)}
          hint={`${pct(audience.reachableWa, totals.audience)} of this event's people`} href={`/people?event=${event.id}&reachable=wa`} />
        <Stat label="Reachable by email" value={num(audience.reachableEmail)}
          hint={`${pct(audience.reachableEmail, totals.audience)} of this event's people`} href={`/people?event=${event.id}&reachable=email`} />
      </div>
    </>
  );
}
