import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { isDemo } from "@/lib/data";
import { DemoBanner, Empty, PageHeader, Table, Td, Th, date, idr, num } from "@/components/ui";

export default async function CampaignsPage() {
  const db = await createClient();
  const { data: campaigns } = db
    ? await db.from("campaigns").select("*").order("created_at", { ascending: false })
    : { data: [] };

  return (
    <>
      <PageHeader title="Campaigns">
        <Link href="/campaigns/new" className="border border-ink px-3 py-1.5 text-ink hover:bg-ink hover:text-paper">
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
        <Table>
          <thead>
            <tr>
              <Th>Campaign</Th><Th>Channel</Th><Th>Status</Th>
              <Th right>Recipients</Th><Th right>Cost</Th><Th right>Sent</Th>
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
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </>
  );
}
