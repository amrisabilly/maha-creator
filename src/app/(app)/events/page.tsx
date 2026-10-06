import Link from "next/link";
import { categoryLabels, getEvents, getEventSetup, getEventTotals, getPricingStatus, getTiers, isDemo } from "@/lib/data";
import { eventDateRange } from "@/lib/event-input";
import { brandLabel } from "@/lib/types";
import { DemoBanner, PageHeader, idr, num } from "@/components/ui";
import { TierPrices } from "@/components/tier-prices";
import { NewEventPanel } from "@/components/new-event-panel";
import { EventActions } from "@/components/event-actions";
import { EventSection } from "@/components/event-section";
import { ArrowUpRightIcon } from "@/components/icons";
import { createClient } from "@/lib/supabase/server";

export default async function EventsPage() {
  const db = await createClient();
  const [events, tiers, totals, pricing, setup, role] = await Promise.all([
    getEvents(), getTiers(), getEventTotals(), getPricingStatus(), getEventSetup(),
    db ? db.rpc("app_role").then(({ data }) => data) : null,
  ]);
  const canEdit = role === "admin" || role === "operator";

  const labels = categoryLabels(setup);
  const typeName = new Map(setup.types.map((t) => [t.id, t.name]));
  const typesOf = (brand: string) =>
    (setup.categories.find((c) => c.key === brand)?.typeIds ?? []).map((id) => typeName.get(id)).filter(Boolean);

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
        <div className="flex flex-wrap items-center gap-3">
          {canEdit ? <NewEventPanel events={events} setup={setup} /> : null}
          <Link href="/settings#event-setup" className="text-xs text-muted underline hover:text-ink">
            Categories, event types &amp; cities
          </Link>
        </div>
      </div>

      {/* Series with editions: each opens year-over-year analytics for the whole series. */}
      {setup.categories.some((c) => events.some((e) => e.brand === c.key)) ? (
        <div className="flex flex-wrap items-center gap-2 mb-6">
          <span className="text-xs text-muted mr-1">Series analytics</span>
          {setup.categories.filter((c) => events.some((e) => e.brand === c.key)).map((c) => {
            const n = events.filter((e) => e.brand === c.key).length;
            return (
              <Link key={c.key} href={`/series/${c.key}`}
                    className="inline-flex items-center gap-2 rounded-full border border-line min-h-9 px-4 text-xs font-medium hover:border-muted">
                {c.label}
                <span className="text-muted font-normal">{n} edition{n === 1 ? "" : "s"}</span>
                <ArrowUpRightIcon className="w-3.5 h-3.5 text-signal" />
              </Link>
            );
          })}
        </div>
      ) : null}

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
          const { buyers = 0, tickets: ticketCount = 0, revenue = 0, first_sale = null, last_sale = null } = totalsByEvent.get(e.id) ?? {};
          const unpriced = evTiers.filter((t) => t.price_idr == null).length;

          return (
            <EventSection
              key={e.id}
              title={
                <h2 className="font-medium">
                  {e.name}
                  <span className="text-muted font-normal text-xs">
                    {" "}· {brandLabel(e.brand, labels)}
                    {e.city ? ` · ${e.city}` : <span className="text-signal"> · no city</span>} · {eventDateRange(e.event_date, e.end_date) || "date set by first import"}
                    {first_sale ? ` · tickets sold ${eventDateRange(first_sale, last_sale)}` : ""}
                    {evTiers.length ? ` · ${evTiers.length} tiers` : ""}
                  </span>
                  {unpriced ? (
                    <span className="text-signal font-normal text-xs"> · {unpriced} need a price</span>
                  ) : null}
                  {typesOf(e.brand).map((t) => (
                    <span key={t} className="ml-2 align-middle inline-block rounded-full border border-line px-2 py-0.5 text-[11px] font-normal text-muted">{t}</span>
                  ))}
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
              actions={<EventActions event={e} events={events} setup={setup} canEdit={canEdit} canDelete={role === "admin"} />}
            >
              {evTiers.length ? (
                // Keyed on ranks and prices so "Suggest ranks" shows its result once the page revalidates.
                <TierPrices key={evTiers.map((t) => `${t.rank}:${t.price_idr}`).join()} tiers={evTiers} canEdit={canEdit} />
              ) : (
                <p className="text-muted text-xs">No tiers imported yet.</p>
              )}
            </EventSection>
          );
        })}
      </div>
    </>
  );
}
