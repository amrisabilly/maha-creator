// Run independently of the web request lifecycle. No customer addresses in logs.
import { createClient } from "@supabase/supabase-js";
import { setTimeout } from "node:timers/promises";
import { processCampaignQueue } from "../src/lib/campaign-worker.ts";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error("Worker requires the Supabase URL and server-only SUPABASE_SERVICE_ROLE_KEY");
const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const once = process.argv.includes("--once");
let stopped = false;
process.on("SIGINT", () => { stopped = true; });
process.on("SIGTERM", () => { stopped = true; });
do {
  try {
    const result = await processCampaignQueue(db);
    if (result.processed) console.log(JSON.stringify(result));
  } catch (error) {
    console.error("Campaign worker failed:", error instanceof Error ? error.message : "Database operation failed");
    if (once) process.exitCode = 1;
  }
  if (!once && !stopped) await setTimeout(1_000);
} while (!once && !stopped);
