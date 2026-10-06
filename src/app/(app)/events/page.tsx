import Link from "next/link";
import { getEvents, getEventTotals, getPricingStatus, getTiers, isDemo } from "@/lib/data";
import { BRAND_LABEL } from "@/lib/types";
import { DemoBanner, PageHeader, date, idr, num } from "@/components/ui";
import { TierPrices } from "@/components/tier-prices";
import { NewEventPanel } from "@/components/new-event-panel";
import { EventActions } from "@/components/event-actions";
import { EventSection } from "@/components/event-section";
import { ArrowUpRightIcon } from "@/components/icons";
import { createClient } from "@/lib/supabase/server";

export default async function EventsPage() {
  const db = await createClient();
  const [events, tiers, totals, pricing, role] = await Promise.all([
    getEvents(), getTiers(), getEventTotals(), getPricingStatus(),
    db ? db.rpc("app_role").then(({ data }) => data) : null,
  ]);
  const canEdit = role === "admin" || role === "operator";

  const brands = [...new Set(events.map((e) => e.brand))].sort();

  const totalsByEvent = new Map(totals.map((t)=>[t.event_id,t]));

  return (
    <>
      <PageHeader title="Events">
        <span className="text-xs tnum">
          {pricing.tiers_priced} of {pricing.tiers_total} tiers priced
        </span>
      </PageHeader>
      {isDemo ? <DemoBanner /> : null}

      <div className="mb-6">
        {canEdit ? <NewEventPanel brands={brands} /> : null}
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

      <div className="space-y-3">
        {events.map((e) => {
          const evTiers = tiers.filter((t) => t.event_id === e.id);
          const { buyers = 0, tickets: ticketCount = 0, revenue = 0 } = totalsByEvent.get(e.id) ?? {};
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
                <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
                  <p className="text-xs text-muted tnum whitespace-nowrap">
                    <Link href={`/people?event=${e.id}`} className="underline hover:text-ink">
                      {num(buyers)} buyers
                    </Link>
                    {" "}· {num(ticketCount)} tickets · {idr(revenue)}
                  </p>
                  <Link href={`/events/${e.id}`}
                        className="inline-flex items-center gap-1.5 rounded-full min-h-9 px-4 text-xs font-medium
                                   bg-signal text-on-signal hover:bg-signal/85 transition-colors whitespace-nowrap">
                    View analytics
                    <ArrowUpRightIcon className="w-3.5 h-3.5" />
                  </Link>
                </div>
              }
              actions={<EventActions event={e} brands={brands} canEdit={canEdit} canDelete={role === "admin"} />}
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
