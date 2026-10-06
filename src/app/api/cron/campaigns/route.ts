import "server-only";
import { createClient } from "@supabase/supabase-js";
import { handleCampaignCron } from "@/lib/campaign-cron";
import { drainCampaignQueue } from "@/lib/campaign-worker";

export const runtime = "nodejs";
// Runs every minute: passes start for up to 40 s, and a pass already started
// may take up to ~55 s (five 10 s provider timeouts), so 120 s covers the
// worst case while each pass stays inside its 2 minute lease.
export const maxDuration = 120;
const BUDGET_MS = 40_000;

export async function GET(request: Request) {
  return handleCampaignCron(request, {
    secret: process.env.CRON_SECRET,
    enabled: process.env.CAMPAIGN_WORKER_ENABLED,
  }, async () => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new Error("Worker database configuration is missing");
    const db = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    // Bounded passes under the existing lease/idempotency rules.
    return drainCampaignQueue(db, BUDGET_MS);
  });
}

// Next otherwise implements HEAD by calling GET, which would send messages.
export function HEAD() {
  return new Response(null, { status: 405, headers: { Allow: "GET" } });
}
