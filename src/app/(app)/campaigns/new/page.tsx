import { getEvents, getPeople, getTemplates, isDemo } from "@/lib/data";
import { emailConfigured, waConfigured } from "@/lib/send";
import type { Filters } from "@/lib/types";
import { DemoBanner, PageHeader } from "@/components/ui";
import { Composer } from "@/components/composer";

export default async function NewCampaignPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string }>;
}) {
  const [people, templates, events, sp] = await Promise.all([
    getPeople(), getTemplates(), getEvents(), searchParams,
  ]);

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
        <p className="border border-line bg-raised px-3 py-2 mb-4 text-xs">
          <span className="text-signal font-medium">
            {missing.join(" and ")} not connected.
          </span>{" "}
          Dry runs work and show the real audience, recipient count and cost. Actual sending
          needs the provider credentials in <code>Settings</code>.
        </p>
      ) : null}
      <Composer people={people} templates={templates} events={events} initial={initial} />
    </>
  );
}
