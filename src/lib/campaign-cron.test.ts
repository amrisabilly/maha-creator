import { test } from "node:test";
import assert from "node:assert/strict";
import { handleCampaignCron } from "./campaign-cron.ts";

const secret = "synthetic-cron-secret";
const result = { processed: 5, sent: 3, failed: 1, unknown: 1 };
function request(authorization?: string) {
  return new Request("https://example.test/api/cron/campaigns", {
    headers: authorization ? { authorization } : {},
  });
}

test("cron fails closed before work for missing, empty, or incorrect credentials", async () => {
  for (const [configured, supplied] of [
    [undefined, "Bearer undefined"], ["", "Bearer "], [secret, undefined],
    [secret, "Bearer wrong"], [secret, `Bearer ${secret.toUpperCase()}`],
  ]) {
    let calls = 0;
    const response = await handleCampaignCron(request(supplied), { secret: configured, enabled: "true" }, async () => {
      calls++; return result;
    });
    assert.equal(response.status, 401);
    assert.equal(calls, 0);
    assert.equal(response.headers.get("cache-control"), "no-store");
  }
});

test("cron is disabled by default even with a valid secret", async () => {
  for (const enabled of [undefined, "false", "TRUE"]) {
    let calls = 0;
    const response = await handleCampaignCron(request(`Bearer ${secret}`), { secret, enabled }, async () => {
      calls++; return result;
    });
    assert.equal(response.status, 200);
    assert.equal(calls, 0);
    assert.ok((await response.json()).skipped);
  }
});

test("authorized enabled cron awaits exactly one pass and returns only its counters", async () => {
  let calls = 0;
  const response = await handleCampaignCron(request(`Bearer ${secret}`), { secret, enabled: "true" }, async () => {
    calls++; await Promise.resolve(); return result;
  });
  assert.equal(calls, 1);
  assert.deepEqual(await response.json(), result);
});

test("cron reports failure without exposing database errors or retrying", async () => {
  let calls = 0;
  const response = await handleCampaignCron(request(`Bearer ${secret}`), { secret, enabled: "true" }, async () => {
    calls++; throw new Error("sensitive provider/database details");
  });
  assert.equal(calls, 1);
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), { error: "Campaign worker pass failed" });
});
