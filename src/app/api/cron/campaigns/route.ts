import "server-only";
import { createClient } from "@supabase/supabase-js";
import { handleCampaignCron } from "@/lib/campaign-cron";
import { processCampaignQueue } from "@/lib/campaign-worker";

export const runtime = "nodejs";
// Five sequential provider requests have 10s timeouts. Stay below the 2m lease.
export const maxDuration = 60;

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
    // Exactly one bounded pass, with the existing lease/idempotency rules.
    return processCampaignQueue(db);
  });
}

// Next otherwise implements HEAD by calling GET, which would send messages.
export function HEAD() {
  return new Response(null, { status: 405, headers: { Allow: "GET" } });
}
