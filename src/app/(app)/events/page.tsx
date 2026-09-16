import Link from "next/link";
import { getEvents, getOrders, getPricingStatus, getTickets, getTiers, isDemo } from "@/lib/data";
import { BRAND_LABEL } from "@/lib/types";
import { DemoBanner, PageHeader, date, idr, num } from "@/components/ui";
import { TierPrices } from "@/components/tier-prices";
import { NewEventPanel } from "@/components/new-event-panel";
import { EventActions } from "@/components/event-actions";
import { EventSection } from "@/components/event-section";

export default async function EventsPage() {
  const [events, tiers, orders, tickets, pricing] = await Promise.all([
    getEvents(), getTiers(), getOrders(), getTickets(), getPricingStatus(),
  ]);

  const brands = [...new Set(events.map((e) => e.brand))].sort();

  const priceById = new Map(tiers.map((t) => [t.id, t.price_idr ?? 0]));
  const ordersByEvent = new Map<string, typeof orders>();
  for (const o of orders) {
    const list = ordersByEvent.get(o.event_id) ?? [];
    list.push(o);
    ordersByEvent.set(o.event_id, list);
  }
  const ticketsByOrder = new Map<string, typeof tickets>();
  for (const t of tickets) {
    const list = ticketsByOrder.get(t.order_id) ?? [];
    list.push(t);
    ticketsByOrder.set(t.order_id, list);
  }

  return (
    <>
      <PageHeader title="Events">
        <span className="text-xs tnum">
          {pricing.tiers_priced} of {pricing.tiers_total} tiers priced
        </span>
      </PageHeader>
      {isDemo ? <DemoBanner /> : null}

      <div className="mb-6">
        <NewEventPanel brands={brands} />
      </div>

      {!pricing.complete ? (
        <p className="card px-4 py-3 mb-6 text-xs">
          <span className="text-signal font-medium">
            Buying power is disabled until all tiers have a price.
          </span>{" "}
          {pricing.tiers_priced} of {pricing.tiers_total} priced. Artatix does not export
          prices, so they have to be entered here.
        </p>
      ) : null}

      <div className="space-y-8">
        {events.map((e) => {
          const evOrders = ordersByEvent.get(e.id) ?? [];
          const evTiers = tiers.filter((t) => t.event_id === e.id);
          let ticketCount = 0, revenue = 0;
          for (const o of evOrders) {
            for (const t of ticketsByOrder.get(o.id) ?? []) {
              ticketCount++;
              revenue += priceById.get(t.tier_id ?? "") ?? 0;
            }
          }
          const buyers = new Set(evOrders.map((o) => o.person_id)).size;
          const unpriced = evTiers.filter((t) => t.price_idr == null).length;

          return (
            <EventSection
              key={e.id}
              title={
                <h2 className="font-medium">
                  {e.name}
                  <span className="text-muted font-normal text-xs">
                    {" "}· {BRAND_LABEL[e.brand] ?? e.brand}
                    {e.city ? ` · ${e.city}` : ""} · {date(e.event_date)}
                    {evTiers.length ? ` · ${evTiers.length} tiers` : ""}
                  </span>
                  {unpriced ? (
                    <span className="text-signal font-normal text-xs"> · {unpriced} need a price</span>
                  ) : null}
                </h2>
              }
              meta={
                <p className="text-xs text-muted tnum whitespace-nowrap pt-0.5">
                  <Link href={`/people?event=${e.id}`} className="underline hover:text-ink">
                    {num(buyers)} buyers
                  </Link>
                  {" "}· {num(ticketCount)} tickets · {idr(revenue)}
                </p>
              }
              actions={<EventActions event={e} brands={brands} />}
            >
              {evTiers.length ? <TierPrices tiers={evTiers} /> : (
                <p className="text-muted text-xs">No tiers imported yet.</p>
              )}
            </EventSection>
          );
        })}
      </div>
    </>
  );
}
