import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getPeople, getTemplates } from "@/lib/data";
import { filterPeople } from "@/lib/filter";
import { estimateCost } from "@/lib/cost";
import {
  emailConfigured, mergeFields, sendEmail, sendWhatsApp, waConfigured,
  type SendResult,
} from "@/lib/send";
import type { Filters } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const { filter, templateId, channel, name, dryRun = true, eventName = "" } =
      (await req.json()) as {
        filter: Filters; templateId: string; channel: "wa" | "email";
        name: string; dryRun?: boolean; eventName?: string;
      };

    const [people, templates] = await Promise.all([getPeople(), getTemplates()]);
    const template = templates.find((t) => t.id === templateId);
    if (!template) return NextResponse.json({ error: "Unknown template" }, { status: 400 });

    // The audience is who matched; recipients are who may actually be messaged.
    // Consent is enforced here, at the query, not in the UI (PRD §9.1) — so the
    // gap between these two numbers stays visible in the delivery report.
    const audience = filterPeople(people, filter);
    const recipients = filterPeople(people, { ...filter, reachable: channel })
      .filter((p) => (channel === "email" ? p.email : p.phone_e164));

    const cost = estimateCost({
      recipients: recipients.length,
      channel,
      category: template.category,
    });

    if (!dryRun) {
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
      if (channel === "wa" && template.meta_status !== "approved") {
        return NextResponse.json({
          error: `Template "${template.name}" is not approved by Meta yet, so it cannot be sent.`,
        }, { status: 409 });
      }
    }

    const db = await createClient();
    let campaignId: string | null = null;
    if (db) {
      const { data } = await db.from("campaigns").insert({
        name, channel, template_id: template.id, filter,
        status: dryRun ? "draft" : "sending", dry_run: dryRun,
        recipients: recipients.length, est_cost_idr: cost.idr,
      }).select("id").single();
      campaignId = data?.id ?? null;
    }

    const results: SendResult[] = [];
    for (const p of recipients) {
      const vars = { name: p.full_name.split(" ")[0], event: eventName, tier: "" };
      if (dryRun) {
        results.push({ person_id: p.id, status: "dry_run" });
        continue;
      }
      try {
        const providerId = channel === "wa"
          ? await sendWhatsApp(p.phone_e164, template.meta_template_id!, template.language ?? "id",
              [vars.name, vars.event].filter(Boolean))
          : await sendEmail(p.email!, mergeFields(template.subject ?? name, vars),
              mergeFields(template.body, vars));
        results.push({ person_id: p.id, status: "sent", provider_id: providerId });
      } catch (e) {
        results.push({ person_id: p.id, status: "failed", error: (e as Error).message });
      }
    }

    // Log every send: person, channel, template, status, cost (PRD §9.1).
    if (db && campaignId) {
      await db.from("campaign_recipients").upsert(
        results.map((r) => ({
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
      await db.from("campaigns").update({
        status: dryRun ? "draft" : "sent",
        sent_at: dryRun ? null : new Date().toISOString(),
      }).eq("id", campaignId);
      await db.from("audit_log").insert({
        action: "campaign_send",
        detail: { campaignId, channel, template: template.name, dryRun },
        row_count: results.length,
      });
    }

    return NextResponse.json({
      campaignId,
      dryRun,
      audience: audience.length,
      recipients: recipients.length,
      cost,
      sent: results.filter((r) => r.status === "sent").length,
      failed: results.filter((r) => r.status === "failed").length,
      errors: results.filter((r) => r.error).slice(0, 20).map((r) => r.error),
      persisted: Boolean(db),
    });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
