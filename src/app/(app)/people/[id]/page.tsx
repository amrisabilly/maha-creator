import Link from "next/link";
import { notFound } from "next/navigation";
import { categoryLabels, getEventSetup, getPerson, getPricingStatus, isDemo } from "@/lib/data";
import { BAND_SHARE, brandLabel, SEGMENT_HINT, SEGMENT_LABEL, SEGMENTS } from "@/lib/types";
import { DemoBanner, PageHeader, ScoreGauge, Table, Td, Th, date, idr, num } from "@/components/ui";

const SOURCE_LABEL: Record<string, string> = {
  nik: "from NIK",
  manual: "entered manually",
  undecodable: "could not derive",
};

/** The five inputs behind the score. A number no one can interrogate is a number no one trusts. */
const COMPONENTS = [
  ["Monetary", "monetary_pct", 35, "Average price paid, ranked against everyone"],
  ["Tier position", "tier_pct", 20, "How high up the tier list they buy"],
  ["Frequency", "frequency_pct", 20, "Distinct events bought into, capped at six"],
  ["Recency", "recency_decay", 15, "How long since the last order"],
  ["Commitment", "lead_pct", 10, "How far ahead they buy"],
] as const;

export default async function PersonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [found, pricing, setup] = await Promise.all([getPerson(id), getPricingStatus(), getEventSetup()]);
  const labels = categoryLabels(setup);
  if (!found) notFound();
  const { person: p, history, held } = found;
  // Gate status for an event: only events that scanned tickets can say.
  const gate = (eventId: string | undefined) => !eventId ? null
    : p.attended_event_ids?.includes(eventId) ? <span className="text-signal">Scanned in</span>
    : p.no_show_event_ids?.includes(eventId) ? <span className="text-muted">Not scanned</span>
    : <span className="text-muted">—</span>;

  const on = SEGMENTS.filter((s) => p.segments[s]);

  return (
    <>
      <PageHeader title={p.full_name}>
        <Link href="/people" className="underline text-xs">Back to people</Link>
      </PageHeader>
      {isDemo ? <DemoBanner /> : null}

      <div className="grid lg:grid-cols-3 gap-6 items-start">
        {/* ---------------------------------------------- identity */}
        <section className="card p-4">
          <h2 className="text-xs text-muted mb-2">Identity</h2>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
            <Row label="Phone"><span className="tnum">{p.phone_e164}</span></Row>
            <Row label="Email">{p.email ?? "—"}</Row>
            <Row label="Age">
              <span className="tnum">{p.age ?? "—"}</span>
              {p.age_band ? <span className="text-muted"> ({p.age_band})</span> : null}
            </Row>
            <Row label="Gender">{p.gender ?? "—"}</Row>
            <Row label="Province">{p.province_name ?? p.province_code ?? "—"}</Row>
            <Row label="Regency">{p.regency_name ?? p.regency_code ?? "—"}</Row>
            <Row label="Demographics">
              <span className="text-muted">{SOURCE_LABEL[p.demographics_source] ?? p.demographics_source}</span>
            </Row>
          </dl>
        </section>

        {/* ---------------------------------------------- contact */}
        <section className="card p-4">
          <h2 className="text-xs text-muted mb-2">Contact</h2>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
            <Row label="WhatsApp">
              {p.phone_e164 ? "Reachable" : <span className="text-muted">No phone number</span>}
            </Row>
            <Row label="Email">
              {p.email ? "Reachable" : <span className="text-muted">No email address</span>}
            </Row>
          </dl>
          <h2 className="text-xs text-muted mb-2 mt-4">Behaviour</h2>
          {on.length ? (
            <ul className="flex flex-wrap gap-1">
              {on.map((s) => (
                <li key={s} title={SEGMENT_HINT[s]} className="border border-line rounded-full px-2.5 py-1 text-xs">{SEGMENT_LABEL[s]}</li>
              ))}
            </ul>
          ) : <p className="text-muted text-xs">No segments yet.</p>}
        </section>

        {/* ---------------------------------------------- score */}
        <section className="card p-4">
          <h2 className="text-xs text-muted mb-2">Buying power</h2>
          {!pricing.complete ? (
            <p className="text-xs">
              <span className="text-signal font-medium">Disabled.</span>{" "}
              {pricing.tiers_priced} of {pricing.tiers_total} tiers have a price. Scoring
              unlocks once every tier is priced.
            </p>
          ) : p.score == null && p.segments.companion ? (
            <p className="text-xs text-muted leading-relaxed">
              <span className="text-ink font-medium">Companion.</span> Holds a ticket someone else bought and has never
              ordered, so there is no spending to score. They are reachable and can be targeted as the &ldquo;Companion&rdquo; segment.
            </p>
          ) : p.score == null ? (
            <p className="text-xs text-muted">No priced orders yet, so there is nothing to score.</p>
          ) : (
            <>
              <div className="flex items-center gap-4">
                <ScoreGauge score={p.score} band={p.band} />
                <span className="text-xs text-muted">
                  <span className="capitalize">{p.band}</span> band
                  {p.band ? <span className="block">{BAND_SHARE[p.band]} of scored buyers</span> : null}
                </span>
              </div>
              <dl className="mt-4 space-y-2">
                {COMPONENTS.map(([label, key, weight, hint]) => {
                  const v = p.components[key] ?? 0;
                  return (
                    <div key={key} className="grid grid-cols-[1fr_auto] gap-x-2 items-baseline">
                      <dt className="text-xs" title={hint}>{label}
                        <span className="text-muted"> /{weight}</span>
                      </dt>
                      <dd className="tnum text-xs">{(v * weight).toFixed(1)}</dd>
                      <div className="col-span-2 h-1 rounded-full bg-sunken mt-1" aria-hidden>
                        <span className="block h-full rounded-full bg-signal" style={{ width: `${v * 100}%` }} />
                      </div>
                    </div>
                  );
                })}
              </dl>
            </>
          )}
        </section>
      </div>

      {/* ---------------------------------------------- orders */}
      <section className="mt-6">
        <h2 className="text-xs text-muted mb-2">
          Order history — {num(history.length)} order{history.length === 1 ? "" : "s"}
          {p.total_price_idr ? ` · ${idr(p.total_price_idr)} total` : ""}
        </h2>
        {history.length === 0 ? (
          <p className="text-muted text-xs">No orders.</p>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Event</Th><Th>Brand</Th><Th>Tier</Th>
                <Th right>Tickets</Th><Th right>Price</Th>
                <Th right>Purchased</Th><Th right>Lead</Th><Th>Status</Th><Th>Gate</Th>
              </tr>
            </thead>
            <tbody>
              {history.map((h) => (
                <tr key={h.order.id}>
                  <Td>{h.event?.name ?? "—"}</Td>
                  <Td>{h.event ? brandLabel(h.event.brand, labels) : "—"}</Td>
                  <Td>{h.tier?.display_name ?? "—"}</Td>
                  <Td right tnum>{h.quantity}</Td>
                  <Td right tnum>{idr(h.tier?.price_idr)}</Td>
                  <Td right tnum>{date(h.order.purchased_at)}</Td>
                  <Td right tnum>
                    {h.event?.event_date
                      ? `${Math.round(
                          (Date.parse(h.event.event_date) - Date.parse(h.order.purchased_at)) / 86400000,
                        )}d`
                      : "—"}
                  </Td>
                  <Td>{h.order.status === "aktif" ? "Active" : "Cancelled"}</Td>
                  <Td>{gate(h.event?.id)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </section>
      {held.length ? (
        <section className="mt-6">
          <h2 className="text-xs text-muted mb-2">
            Tickets held on someone else&apos;s order — {num(held.length)}
          </h2>
          <Table>
            <thead>
              <tr><Th>Event</Th><Th>Brand</Th><Th>Tier</Th><Th>Bought by</Th><Th right>Purchased</Th><Th>Status</Th><Th>Gate</Th></tr>
            </thead>
            <tbody>
              {held.map((h, i) => (
                <tr key={`${h.order.id}:${i}`}>
                  <Td>{h.event?.name ?? "—"}</Td>
                  <Td>{h.event ? brandLabel(h.event.brand, labels) : "—"}</Td>
                  <Td>{h.tier?.display_name ?? "—"}</Td>
                  <Td>{h.buyer ? <Link href={`/people/${h.order.person_id}`} className="underline">{h.buyer}</Link> : "—"}</Td>
                  <Td right tnum>{date(h.order.purchased_at)}</Td>
                  <Td>{h.order.status === "aktif" ? "Active" : "Cancelled"}</Td>
                  <Td>{gate(h.event?.id)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </section>
      ) : null}
    </>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <>
      <dt className="text-muted text-xs">{label}</dt>
      <dd>{children}</dd>
    </>
  );
}
