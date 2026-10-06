import { timingSafeEqual } from "node:crypto";

type CronConfig = { secret?: string; enabled?: string };
type WorkerResult = { processed: number; sent: number; failed: number; unknown: number };

/** Authenticate before constructing the privileged client or claiming any rows. */
export async function handleCampaignCron(
  request: Request,
  config: CronConfig,
  runOnce: () => Promise<WorkerResult>,
) {
  const supplied = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${config.secret ?? ""}`);
  const headers = { "Cache-Control": "no-store" };
  if (!config.secret || supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    return Response.json({ error: "Unauthorized" }, { status: 401, headers });
  }
  if (config.enabled !== "true") {
    return Response.json({ skipped: "Campaign worker is disabled" }, { headers });
  }
  try {
    return Response.json(await runOnce(), { headers });
  } catch {
    // Database/provider errors can contain destinations or credentials.
    return Response.json({ error: "Campaign worker pass failed" }, { status: 500, headers });
  }
}
