import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getPeople, getTemplates, selectAll } from "@/lib/data";
import { normalizePhone } from "@/lib/artatix/phone";
import { filterPeople } from "@/lib/filter";
import { estimateCost, needsTypedConfirmation } from "@/lib/cost";
import { emailConfigured, mergeFields, waConfigured, waParams } from "@/lib/send";
import { AccessError, requireStaff } from "@/lib/staff-access";
import { campaignRequestHash, isUuid, parseCampaignRequest } from "@/lib/campaign-request";
import type { DeliveryPayload } from "@/lib/campaign-worker";
import type { Person } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(req: Request) {
  try {
    const request = parseCampaignRequest(await req.json());
    const { filter, templateId, channel, name, dryRun, eventName, testTo, confirmation } = request;
    const willSend = !dryRun || Boolean(testTo);
    const db = await createClient();
    if (willSend || db) await requireStaff(db);

    const requestKey = req.headers.get("Idempotency-Key");
    if (willSend && !isUuid(requestKey)) {
      return NextResponse.json({ error: "A valid Idempotency-Key is required for real sends." }, { status: 400 });
    }
    // Retry lookup happens before rebuilding an audience that may have changed.
    if (willSend && db) {
      const { data: auth } = await db.auth.getUser();
      const existing = await db.from("campaigns").select("id, request_hash, recipients, status")
        .eq("created_by", auth.user!.id).eq("request_key", requestKey!).maybeSingle();
      if (existing.error) throw existing.error;
      if (existing.data) {
        if (existing.data.request_hash !== campaignRequestHash(request)) {
          return NextResponse.json({ error: "This request key was already used for different content." }, { status: 409 });
        }
        return NextResponse.json({ campaignId: existing.data.id, queued: existing.data.status === "sending",
          test: Boolean(testTo), dryRun: false, recipients: existing.data.recipients, persisted: true,
          replayed: true, sent: 0, failed: 0 }, { status: 202 });
      }
    }

    const [people, templates] = await Promise.all([getPeople(filter), getTemplates()]);
    const template = templates.find((t) => t.id === templateId);
    if (!template || template.channel !== channel) {
      return NextResponse.json({ error: "Pick a template for this channel." }, { status: 400 });
    }
    if (willSend) {
      if ((channel === "wa" && !waConfigured) || (channel === "email" && !emailConfigured)) {
        return NextResponse.json({ error: "This delivery channel is not connected." }, { status: 409 });
      }
      if (channel === "wa" && (template.meta_status !== "approved" || !template.meta_template_id)) {
        return NextResponse.json({ error: "The WhatsApp template must have an approved Meta template name." }, { status: 409 });
      }
    }

    const varsFor = (p?: Person) => ({
      name: p?.full_name.split(" ")[0] ?? "Tester", event: eventName, tier: p?.latest_tier_name ?? "",
    });
    const payloadFor = (to: string, p?: Person): DeliveryPayload => {
      const vars = varsFor(p);
      if (channel === "email") {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) throw new Error("Invalid email destination");
        return { channel, to, subject: mergeFields(template.subject || name, vars), body: mergeFields(template.body, vars) };
      }
      const phone = normalizePhone(to);
      if (!phone) throw new Error("Invalid WhatsApp destination");
      return { channel, to: phone, templateName: template.meta_template_id!,
        language: template.language ?? "id", params: waParams(template.body, vars) };
    };

    const audience = filterPeople(people, filter);
    const reachable = filterPeople(people, { ...filter, reachable: channel });
    const optedOut = db ? await optedOutIds(db, channel) : new Set<string>();
    const recipients = reachable.filter((p) => !optedOut.has(p.id));
    const cost = estimateCost({ recipients: testTo ? 1 : recipients.length, channel, category: template.category });
    if (willSend && !testTo && needsTypedConfirmation(cost.idr) && confirmation.toUpperCase() !== "SEND") {
      return NextResponse.json({ error: "Type SEND to confirm this campaign's estimated cost." }, { status: 400 });
    }

    let campaignId: string | null = null;
    if (willSend && db) {
      const rows = testTo
        ? [{ person_id: null, payload: payloadFor(testTo, reachable[0]) }]
        : recipients.map((p) => ({ person_id: p.id, payload: payloadFor(channel === "email" ? p.email! : p.phone_e164, p) }));
      const queued = await db.rpc("enqueue_campaign", {
        job: { name: testTo ? name + " (test)" : name, channel, template_id: template.id, filter,
          est_cost_idr: cost.idr, unit_cost_idr: cost.unitIdr },
        recipients_json: rows, idempotency_key: requestKey, content_hash: campaignRequestHash(request),
      });
      if (queued.error) throw queued.error;
      campaignId = queued.data as string;
    }
    // Dry runs are calculations only: no recipient payload can be claimed by a worker.
    return NextResponse.json({
      campaignId, dryRun: !willSend, queued: willSend, test: Boolean(testTo), audience: audience.length,
      recipients: testTo ? 1 : recipients.length, optedOut: reachable.length - recipients.length,
      cost, sent: 0, failed: 0, errors: [], persisted: Boolean(campaignId),
    }, { status: willSend ? 202 : 200 });
  } catch (error) {
    const status = error instanceof AccessError ? error.status : 400;
    const message = error instanceof Error ? error.message : "Campaign request failed";
    return NextResponse.json({ error: message }, { status });
  }
}

async function optedOutIds(db: NonNullable<Awaited<ReturnType<typeof createClient>>>, channel: string) {
  type Row = { id: string; person_id: string; channel: string; granted: boolean; created_at: string };
  const rows = (await selectAll<Row>(db, "consent_events", "id"))
    .filter((r) => r.channel === channel)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || b.id.localeCompare(a.id));
  const seen = new Set<string>(), out = new Set<string>();
  for (const row of rows) {
    if (seen.has(row.person_id)) continue;
    seen.add(row.person_id);
    if (!row.granted) out.add(row.person_id);
  }
  return out;
}
