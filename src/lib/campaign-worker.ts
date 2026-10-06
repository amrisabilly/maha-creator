import type { SupabaseClient } from "@supabase/supabase-js";
import { setTimeout } from "node:timers/promises";
import { DeliveryRejected, sendEmail, sendWhatsApp } from "./send.ts";

export type DeliveryPayload =
  | { channel: "email"; to: string; subject: string; body: string }
  | { channel: "wa"; to: string; templateName: string; language: string; params: string[] };
type QueueRow = { id: string; campaign_id: string; lease_token: string; payload: DeliveryPayload };

export async function deliverPayload(payload: DeliveryPayload, key: string) {
  if (payload.channel === "email") {
    await setTimeout(550);
    return sendEmail(payload, key);
  }
  return sendWhatsApp(payload.to, payload.templateName, payload.language, payload.params);
}

/** A small, bounded unit of work, callable repeatedly by the standalone worker. */
export async function processCampaignQueue(
  db: SupabaseClient, jobId: string | null = null,
  deliver: (payload: DeliveryPayload, key: string) => Promise<string | undefined> = deliverPayload,
) {
  const claimed = await db.rpc("claim_campaign_recipients", { job_id: jobId, batch_size: 5 });
  if (claimed.error) throw claimed.error;
  const rows = (claimed.data ?? []) as QueueRow[];
  let sent = 0, failed = 0, unknown = 0;
  for (const row of rows) {
    let outcome = "sent", provider: string | null = null, failure: string | null = null;
    try {
      provider = await deliver(row.payload, `campaign-recipient/${row.id}`) ?? null;
      if (!provider) throw new Error("Provider returned no delivery identifier");
      sent++;
    } catch (error) {
      // A network error might follow provider acceptance. Do not assume it is
      // safe to send again, especially on WhatsApp which has no send dedup key.
      outcome = error instanceof DeliveryRejected ? "failed" : "unknown";
      failure = error instanceof Error ? error.message : "Delivery outcome could not be confirmed";
      if (outcome === "failed") failed++; else unknown++;
    }
    const saved = await db.rpc("finish_campaign_recipient", {
      recipient_id: row.id, token: row.lease_token, outcome, provider, failure,
    });
    if (saved.error) throw saved.error;
  }
  const finalized = await db.rpc("finalize_campaign_jobs", { job_id: jobId });
  if (finalized.error) throw finalized.error;
  return { processed: rows.length, sent, failed, unknown };
}
