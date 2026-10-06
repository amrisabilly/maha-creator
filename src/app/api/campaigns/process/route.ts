import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { AccessError, requireStaff } from "@/lib/staff-access";
import { isUuid } from "@/lib/campaign-request";
import { processCampaignQueue } from "@/lib/campaign-worker";

export const runtime = "nodejs";
export const maxDuration = 300;

/** Optional interactive processing; the standalone worker also resumes jobs. */
export async function POST(req: Request) {
  try {
    const db = await requireStaff(await createClient());
    const { campaignId } = await req.json();
    if (!isUuid(campaignId)) return NextResponse.json({ error: "Invalid campaign ID" }, { status: 400 });
    const result = await processCampaignQueue(db, campaignId);
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Worker operation failed" },
      { status: error instanceof AccessError ? error.status : 500 });
  }
}
