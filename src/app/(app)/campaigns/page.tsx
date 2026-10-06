import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getCampaignResults, isDemo } from "@/lib/data";
import { DemoBanner, Empty, PageHeader, Table, Td, Th, date, idr, num } from "@/components/ui";

export default async function CampaignsPage() {
  const db = await createClient();
  const { data: campaigns } = db
    ? await db.from("campaigns").select("*").order("created_at", { ascending: false })
    : { data: [] };
  const results = campaigns?.length ? await getCampaignResults() : new Map();

  return (
    <>
      <PageHeader title="Campaigns">
        <Link href="/campaigns/new" className="inline-flex items-center rounded-full min-h-10 px-5 text-xs font-medium bg-ink text-paper hover:bg-ink/85">
          New campaign
        </Link>
      </PageHeader>
      {isDemo ? <DemoBanner /> : null}

      {!campaigns?.length ? (
        <Empty>
          No campaigns yet. <Link href="/campaigns/new" className="underline">Compose one</Link> —
          you can dry run it without sending anything.
        </Empty>
      ) : (
        <>
        <p className="text-xs text-muted mb-3">
          &ldquo;Bought within 14 days&rdquo; counts recipients who placed an order within 14 days after the campaign reached them.
          Orders arrive with each sales import, so these figures grow after you import new files. Dry runs and failed sends don&apos;t count.
        </p>
        <Table>
          <thead>
            <tr>
              <Th>Campaign</Th><Th>Channel</Th><Th>Status</Th>
              <Th right>Recipients</Th><Th right>Cost</Th><Th right>Sent</Th>
              <Th right>Bought within 14 days</Th><Th right>Their revenue</Th>
            </tr>
          </thead>
          <tbody>
            {campaigns.map((c) => (
              <tr key={c.id}>
                <Td>
                  <Link href={`/campaigns/${c.id}`} className="underline">{c.name}</Link>
                </Td>
                <Td>{c.channel === "wa" ? "WhatsApp" : "Email"}</Td>
                <Td>{c.dry_run ? "Dry run" : c.status}</Td>
                <Td right tnum>{num(c.recipients)}</Td>
                <Td right tnum>{idr(c.est_cost_idr)}</Td>
                <Td right tnum>{date(c.sent_at)}</Td>
                {(() => {
                  const r = results.get(c.id);
                  if (!r) return <><Td right tnum><span className="text-muted">—</span></Td><Td right tnum><span className="text-muted">—</span></Td></>;
                  return (
                    <>
                      <Td right tnum>{num(r.converted)} <span className="text-muted">of {num(r.reached)} ({Math.round((r.converted / Math.max(r.reached, 1)) * 100)}%)</span></Td>
                      <Td right tnum>{idr(r.revenue)}</Td>
                    </>
                  );
                })()}
              </tr>
            ))}
          </tbody>
        </Table>
        </>
      )}
    </>
  );
}
