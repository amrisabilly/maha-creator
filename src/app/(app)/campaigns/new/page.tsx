import { getEvents, getOrders, getPeople, getPricingStatus, getTemplates, getTickets, getTiers, isDemo } from "@/lib/data";
import { latestTierByPerson } from "@/lib/campaign";
import { emailConfigured, waConfigured } from "@/lib/send";
import type { Filters } from "@/lib/types";
import { DemoBanner, PageHeader } from "@/components/ui";
import { Composer } from "@/components/composer";

export default async function NewCampaignPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string }>;
}) {
  const [people, templates, events, sp, orders, tickets, tiers, pricing] = await Promise.all([
    getPeople(), getTemplates(), getEvents(), searchParams, getOrders(), getTickets(), getTiers(),
    getPricingStatus(),
  ]);
  const tierOf = Object.fromEntries(latestTierByPerson(orders, tickets, tiers));

  // The people screen can hand over an audience it already built.
  let initial: Filters = {};
  if (sp.filter) {
    try { initial = JSON.parse(sp.filter) as Filters; } catch {}
  }

  const missing = [
    !waConfigured ? "WhatsApp" : null,
    !emailConfigured ? "email" : null,
  ].filter(Boolean);

  return (
    <>
      <PageHeader title="New campaign" />
      {isDemo ? <DemoBanner /> : null}
      {missing.length ? (
        <p className="card px-4 py-3 mb-4 text-xs">
          <span className="text-signal font-medium">
            {missing.join(" and ")} not connected.
          </span>{" "}
          Dry runs work and show the real audience, recipient count and cost. Actual sending
          needs the provider credentials in <code>Settings</code>.
        </p>
      ) : null}
      <Composer people={people} templates={templates} events={events} initial={initial}
                tierOf={tierOf} scored={pricing.complete} />
    </>
  );
}
