import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { chunk } from "@/lib/chunk";
import { PageHeader, Table, Td, Th, date, idr, num } from "@/components/ui";

/**
 * Every send writes a row per recipient; without this screen that record was
 * written and never read, so a failure list vanished with the browser tab.
 * Failures sort first — they are the reason anyone opens this page.
 */
export default async function CampaignPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = await createClient();
  if (!db) notFound();

  const { data: campaign } = await db.from("campaigns").select("*").eq("id", id).maybeSingle();
  if (!campaign) notFound();

  const { data } = await db.from("campaign_recipients").select("*").eq("campaign_id", id);
  const rows = data ?? [];

  const people = new Map<string, { full_name: string; phone_e164: string; email: string | null }>();
  for (const ids of chunk(rows.map((r) => r.person_id))) {
    const { data: batch } = await db
      .from("people").select("id, full_name, phone_e164, email").in("id", ids);
    for (const p of batch ?? []) people.set(p.id, p);
  }

  const count = (s: string) => rows.filter((r) => r.status === s).length;
  const sorted = [...rows].sort((a, b) =>
    Number(b.status === "failed") - Number(a.status === "failed"));

  return (
    <>
      <PageHeader title={campaign.name}>
        <Link href="/campaigns" className="text-xs underline text-muted hover:text-ink">
          ← All campaigns
        </Link>
      </PageHeader>

      <Table>
        <tbody>
          <tr><Td>Channel</Td><Td right>{campaign.channel === "wa" ? "WhatsApp" : "Email"}</Td></tr>
          <tr><Td>Status</Td><Td right>{campaign.dry_run ? "Dry run — nothing was sent" : campaign.status}</Td></tr>
          <tr><Td>Sent</Td><Td right tnum>{date(campaign.sent_at)}</Td></tr>
          <tr><Td>Recipients</Td><Td right tnum>{num(campaign.recipients)}</Td></tr>
          <tr><Td>Delivered to provider</Td><Td right tnum>{num(count("sent"))}</Td></tr>
          <tr>
            <Td>Failed</Td>
            <Td right tnum>
              <span className={count("failed") ? "text-danger" : ""}>{num(count("failed"))}</span>
            </Td>
          </tr>
          <tr><Td>Estimated cost</Td><Td right tnum>{idr(campaign.est_cost_idr)}</Td></tr>
        </tbody>
      </Table>

      <h2 className="text-xs text-muted mt-8 mb-2">Recipients</h2>
      {sorted.length ? (
        <Table>
          <thead>
            <tr><Th>Person</Th><Th>Contact</Th><Th>Status</Th><Th>Detail</Th><Th right>Sent</Th></tr>
          </thead>
          <tbody>
            {sorted.map((r) => {
              const p = people.get(r.person_id);
              return (
                <tr key={r.id}>
                  <Td>
                    <Link href={`/people/${r.person_id}`} className="underline">
                      {p?.full_name ?? "Deleted person"}
                    </Link>
                  </Td>
                  <Td>{campaign.channel === "wa" ? p?.phone_e164 : p?.email ?? "—"}</Td>
                  <Td><span className={r.status === "failed" ? "text-danger" : ""}>{r.status}</span></Td>
                  <Td>{r.error ?? r.provider_id ?? "—"}</Td>
                  <Td right tnum>{date(r.sent_at)}</Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      ) : (
        <p className="text-muted text-xs">No recipient records — this campaign never ran.</p>
      )}
    </>
  );
}
