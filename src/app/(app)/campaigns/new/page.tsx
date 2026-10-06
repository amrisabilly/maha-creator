import { getEvents, getEventSetup, getPeople, getPeoplePage, getAudienceSummary, getPricingStatus, getSentCampaigns, getTemplates, isDemo } from "@/lib/data";
import { parseFilters } from "@/lib/campaign-request";
import { emailConfigured, waConfigured } from "@/lib/send";
import type { Filters } from "@/lib/types";
import { DemoBanner, PageHeader } from "@/components/ui";
import { Composer } from "@/components/composer";

export default async function NewCampaignPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string }>;
}) {
  // The people screen can hand over an audience it already built.
  let initial: Filters = {};
  const sp = await searchParams;
  if (sp.filter) {
    try { initial = parseFilters(JSON.parse(sp.filter)); } catch {}
  }
  const [people, templates, events, pricing, summary, setup, campaigns] = await Promise.all([
    isDemo ? getPeople() : getPeoplePage(initial), getTemplates(), getEvents(), getPricingStatus(), getAudienceSummary(initial), getEventSetup(),
    getSentCampaigns(),
  ]);
  const tierOf = Object.fromEntries(people.map((p)=>[p.id,p.latest_tier_name ?? ""]));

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
      <Composer people={people} templates={templates} events={events} setup={setup} initial={initial}
                tierOf={tierOf} scored={pricing.complete} summary={summary} remote={!isDemo} campaigns={campaigns} />
    </>
  );
}
