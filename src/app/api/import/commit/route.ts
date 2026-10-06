import { NextResponse } from "next/server";
import { planFromRequest } from "@/lib/import-request";
import { applyPlan } from "@/lib/apply";
import { createClient } from "@/lib/supabase/server";
import { friendlyDbError } from "@/lib/db-error";
import { AccessError, requireStaff } from "@/lib/staff-access";
import { isUuid } from "@/lib/campaign-request";

export const runtime = "nodejs";
// One database round trip per buyer: a large export takes minutes, not seconds.
export const maxDuration = 300;

export async function POST(req: Request) {
  try {
    const db = await createClient();
    if (!db) {
      return NextResponse.json({
        error: "No database is connected, so there is nowhere to import to. " +
               "Apply supabase/migrations and set NEXT_PUBLIC_SUPABASE_URL first.",
      }, { status: 409 });
    }

    const { data: auth } = await db.auth.getUser();
    if (!auth.user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
    await requireStaff(db);

    const url = new URL(req.url);
    const eventId = url.searchParams.get("eventId");
    if (!isUuid(eventId)) return NextResponse.json({ error: "Pick an event first" }, { status: 400 });

    const { filename, parsed, plan } = await planFromRequest(req);
    const result = await applyPlan(db, plan, {
      eventId,
      filename,
      sessionName: parsed.preamble.sessionName,
      exportChannel: parsed.preamble.channel,
      exportStatus: parsed.preamble.status,
      importedBy: auth.user.id,
    });
    // An event created without a show date takes it from the data: the last day tickets were sold.
    const filled = await db.rpc("fill_event_date_from_sales", { target: eventId });
    if (filled.error) throw filled.error;
    // A city asked at checkout fills the region of people imported before it was asked.
    const withRegion = plan.people.filter((p) => p.province_code && p.demographics_source !== "nik")
      .map((p) => ({ phone_e164: p.phone_e164, email: p.email, province_code: p.province_code }));
    if (withRegion.length) {
      const regions = await db.rpc("fill_missing_provinces", { rows: withRegion });
      if (regions.error) throw regions.error;
    }
    // Demographics that may be a companion's are dropped rather than queued for review.
    const cleared = await db.rpc("clear_ambiguous_people");
    if (cleared.error) throw cleared.error;

    return NextResponse.json({
      ...result,
      errors: plan.errors,
      demographics_failures: plan.demographics_failures,
    });
  } catch (e) {
    return NextResponse.json({ error: friendlyDbError(e).message }, { status: e instanceof AccessError ? e.status : 400 });
  }
}
