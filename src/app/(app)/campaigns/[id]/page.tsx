import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { chunk } from "@/lib/chunk";
import { getCampaignResults } from "@/lib/data";
import { PageHeader, Table, Td, Th, date, idr, num } from "@/components/ui";
import { CampaignProgress } from "@/components/campaign-progress";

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

  const rows: { id: string; person_id: string | null; status: string; error: string | null;
    provider_id: string | null; sent_at: string | null }[] = [];
  for (let from = 0; ; from += 1000) {
    const { data,error } = await db.from("campaign_recipients")
      .select("id,person_id,status,error,provider_id,sent_at").eq("campaign_id",id).order("id").range(from,from+999);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  const { data: role } = await db.rpc("app_role");
  const { data: auth } = await db.auth.getUser();
  const canProcess = role === "admin" || (role === "operator" && auth.user?.id === campaign.created_by);

  const people = new Map<string, { full_name: string; phone_e164: string; email: string | null }>();
  for (const ids of chunk(rows.map((r) => r.person_id).filter((id): id is string => !!id))) {
    const { data: batch } = await db
      .from("people").select("id, full_name, phone_e164, email").in("id", ids);
    for (const p of batch ?? []) people.set(p.id, p);
  }

  const count = (s: string) => rows.filter((r) => r.status === s).length;
  const result = campaign.dry_run ? null : (await getCampaignResults()).get(id) ?? null;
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
          {result ? (
            <>
              <tr>
                <Td>Bought within 14 days</Td>
                <Td right tnum>
                  {num(result.converted)} of {num(result.reached)} reached
                  <span className="text-muted"> ({Math.round((result.converted / Math.max(result.reached, 1)) * 100)}%)</span>
                </Td>
              </tr>
              <tr><Td>Their orders · tickets</Td><Td right tnum>{num(result.orders)} · {num(result.tickets)}</Td></tr>
              <tr><Td>Their revenue</Td><Td right tnum>{idr(result.revenue)}</Td></tr>
            </>
          ) : null}
        </tbody>
      </Table>

      {campaign.status === "sending" && canProcess ? <CampaignProgress campaignId={id} /> : null}
      {count("unknown") > 0 ? (
        <p className="text-xs text-danger my-4">Some delivery outcomes are unknown. Check the provider records before sending those messages again.</p>
      ) : null}

      {result ? (
        <p className="text-xs text-muted mt-3">
          Counts recipients with an order in the 14 days after this campaign reached them, from the sales files imported so far.{" "}
          <Link href={`/people?campaign=${id}`} className="underline">See everyone it reached</Link> — add &ldquo;Did not buy this event&rdquo; to get a follow-up list.
        </p>
      ) : null}

      <h2 className="text-xs text-muted mt-8 mb-2">Recipients</h2>
      {sorted.length ? (
        <Table>
          <thead>
            <tr><Th>Person</Th><Th>Contact</Th><Th>Status</Th><Th>Detail</Th><Th right>Sent</Th></tr>
          </thead>
          <tbody>
            {sorted.map((r) => {
              const p = r.person_id ? people.get(r.person_id) : undefined;
              return (
                <tr key={r.id}>
                  <Td>
                    {r.person_id ? <Link href={`/people/${r.person_id}`} className="underline">
                      {p?.full_name ?? "Deleted person"}
                    </Link> : "Operator test"}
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
