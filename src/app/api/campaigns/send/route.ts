import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getOrders, getPeople, getTemplates, getTickets, getTiers, selectAll } from "@/lib/data";
import { normalizePhone } from "@/lib/artatix/phone";
import { filterPeople } from "@/lib/filter";
import { estimateCost } from "@/lib/cost";
import { chunk } from "@/lib/chunk";
import { latestTierByPerson } from "@/lib/campaign";
import {
  emailConfigured, mergeFields, sendEmail, sendEmailBatch, sendWhatsApp, waConfigured, waParams,
  type SendResult,
} from "@/lib/send";
import type { Filters, Person, Template } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 300;

const WA_CONCURRENCY = 20; // well under Cloud API's 80 msg/s default

export async function POST(req: Request) {
  try {
    const { filter, templateId, channel, name, dryRun = true, eventName = "", testTo } =
      (await req.json()) as {
        filter: Filters; templateId: string; channel: "wa" | "email";
        name: string; dryRun?: boolean; eventName?: string; testTo?: string;
      };

    const [people, templates, orders, tickets, tiers] = await Promise.all([
      getPeople(), getTemplates(), getOrders(), getTickets(), getTiers(),
    ]);
    const template = templates.find((t) => t.id === templateId);
    if (!template) return NextResponse.json({ error: "Unknown template" }, { status: 400 });
    if (template.channel !== channel) {
      return NextResponse.json({ error: "That template is for the other channel." }, { status: 400 });
    }

    const willSend = !dryRun || Boolean(testTo);
    if (willSend) {
      if (channel === "wa" && !waConfigured) {
        return NextResponse.json({
          error: "WhatsApp is not connected. Set WHATSAPP_TOKEN and " +
                 "WHATSAPP_PHONE_NUMBER_ID, then send again.",
        }, { status: 409 });
      }
      if (channel === "email" && !emailConfigured) {
        return NextResponse.json({
          error: "Email is not connected. Set RESEND_API_KEY and EMAIL_FROM, then send again.",
        }, { status: 409 });
      }
      if (channel === "wa" && (template.meta_status !== "approved" || !template.meta_template_id)) {
        return NextResponse.json({
          error: `Template "${template.name}" needs a Meta template name and "approved" status before it can be sent.`,
        }, { status: 409 });
      }
    }

    const tierOf = latestTierByPerson(orders, tickets, tiers);
    const varsFor = (p: Person) => ({
      name: p.full_name.split(" ")[0], event: eventName, tier: tierOf.get(p.id) ?? "",
    });

    // One test message to the operator, merged with the first matching person.
    if (testTo) {
      const sample = filterPeople(people, { ...filter, reachable: channel })[0];
      const vars = sample ? varsFor(sample) : { name: "Tester", event: eventName, tier: "" };
      try {
        await deliverOne(channel, template, testTo.trim(), vars, name);
        return NextResponse.json({ test: true, to: testTo });
      } catch (e) {
        return NextResponse.json({ error: `Test send failed: ${(e as Error).message}` }, { status: 502 });
      }
    }

    const db = await createClient();
    const optedOut = db ? await optedOutIds(db, channel) : new Set<string>();

    // The audience is who matched; recipients are who may actually be messaged.
    const audience = filterPeople(people, filter);
    const reachable = filterPeople(people, { ...filter, reachable: channel })
      .filter((p) => (channel === "email" ? p.email : p.phone_e164));
    const recipients = reachable.filter((p) => !optedOut.has(p.id));

    const cost = estimateCost({ recipients: recipients.length, channel, category: template.category });

    let campaignId: string | null = null;
    if (db) {
      const { data } = await db.from("campaigns").insert({
        name, channel, template_id: template.id, filter,
        status: dryRun ? "draft" : "sending", dry_run: dryRun,
        recipients: recipients.length, est_cost_idr: cost.idr,
      }).select("id").single();
      campaignId = data?.id ?? null;
    }

    let results: SendResult[];
    if (dryRun) {
      results = recipients.map((p) => ({ person_id: p.id, status: "dry_run" }));
    } else if (channel === "email") {
      results = [];
      // One Resend call per 100: a failed batch fails those 100, not the send.
      for (const group of chunk(recipients, 100)) {
        try {
          const ids = await sendEmailBatch(group.map((p) => emailFor(template, p.email!, varsFor(p), name)));
          group.forEach((p, i) => results.push({ person_id: p.id, status: "sent", provider_id: ids[i] }));
        } catch (e) {
          group.forEach((p) => results.push({ person_id: p.id, status: "failed", error: (e as Error).message }));
        }
      }
    } else {
      results = await pool(recipients, WA_CONCURRENCY, async (p) => {
        try {
          const id = await sendWhatsApp(p.phone_e164, template.meta_template_id!,
            template.language ?? "id", waParams(template.body, varsFor(p)));
          return { person_id: p.id, status: "sent", provider_id: id };
        } catch (e) {
          return { person_id: p.id, status: "failed", error: (e as Error).message };
        }
      });
    }

    const sent = results.filter((r) => r.status === "sent").length;
    const failed = results.filter((r) => r.status === "failed").length;

    // Log every send: person, channel, template, status, cost (PRD §9.1).
    if (db && campaignId) {
      for (const rows of chunk(results, 500)) {
        await db.from("campaign_recipients").upsert(
          rows.map((r) => ({
            campaign_id: campaignId,
            person_id: r.person_id,
            channel,
            status: r.status === "dry_run" ? "queued" : r.status,
            provider_id: r.provider_id ?? null,
            error: r.error ?? null,
            cost_idr: r.status === "sent" ? cost.unitIdr : 0,
            sent_at: r.status === "sent" ? new Date().toISOString() : null,
          })),
          { onConflict: "campaign_id,person_id" },
        );
      }
      await db.from("campaigns").update({
        status: dryRun ? "draft" : sent === 0 && failed > 0 ? "failed" : "sent",
        sent_at: dryRun ? null : new Date().toISOString(),
      }).eq("id", campaignId);
      await db.from("audit_log").insert({
        action: "campaign_send",
        detail: { campaignId, channel, template: template.name, dryRun, sent, failed },
        row_count: results.length,
      });
    }

    return NextResponse.json({
      campaignId,
      dryRun,
      audience: audience.length,
      recipients: recipients.length,
      optedOut: reachable.length - recipients.length,
      cost,
      sent,
      failed,
      errors: [...new Set(results.filter((r) => r.error).map((r) => r.error))].slice(0, 20),
      persisted: Boolean(db),
    });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}

function emailFor(t: Template, to: string, vars: Record<string, string>, campaignName: string) {
  return { to, subject: mergeFields(t.subject || campaignName, vars), body: mergeFields(t.body, vars) };
}

async function deliverOne(
  channel: "wa" | "email", t: Template, to: string, vars: Record<string, string>, campaignName: string,
) {
  if (channel === "email") return sendEmail(emailFor(t, to, vars, campaignName));
  const phone = normalizePhone(to);
  if (!phone) throw new Error(`"${to}" is not a valid phone number`);
  return sendWhatsApp(phone, t.meta_template_id!, t.language ?? "id", waParams(t.body, vars));
}

/** A person's latest consent event for the channel decides; a withdrawal excludes them. */
async function optedOutIds(db: NonNullable<Awaited<ReturnType<typeof createClient>>>, channel: string) {
  type Row = { person_id: string; channel: string; granted: boolean; created_at: string };
  const rows = (await selectAll<Row>(db, "consent_events", "id"))
    .filter((r) => r.channel === channel)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  const seen = new Set<string>();
  const out = new Set<string>();
  for (const row of rows) {
    if (seen.has(row.person_id)) continue;
    seen.add(row.person_id);
    if (!row.granted) out.add(row.person_id);
  }
  return out;
}

async function pool<T, R>(items: T[], size: number, fn: (x: T) => Promise<R>) {
  const out = new Array<R>(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  }));
  return out;
}
