import { test } from "node:test";
import assert from "node:assert/strict";
import type { SupabaseClient } from "@supabase/supabase-js";
import { drainCampaignQueue, processCampaignQueue } from "./campaign-worker.ts";
import { DeliveryRejected } from "./send.ts";

const row = { id:"recipient",campaign_id:"campaign",lease_token:"lease",payload:{channel:"email",to:"synthetic@example.test",subject:"Hi",body:"Hello"} };
function fake(failAt = "", rows = [row]) {
  const calls: {name:string;args:Record<string,unknown>}[] = [];
  const db = {rpc:async(name:string,args:Record<string,unknown>)=>{
    calls.push({name,args});
    return {data:name === "claim_campaign_recipients" ? rows : null,error:name === failAt ? new Error("Database unavailable") : null};
  }} as unknown as SupabaseClient;
  return {db,calls};
}
test("worker uses the durable recipient ID as provider dedup key and records each result",async()=>{
  const {db,calls} = fake();
  const result = await processCampaignQueue(db,"campaign",async(payload,key)=>{
    assert.equal(payload.to,"synthetic@example.test");
    assert.equal(key,"campaign-recipient/recipient");
    return "provider-id";
  });
  assert.equal(result.sent,1);
  assert.equal(calls[1].args.outcome,"sent");
  assert.equal(calls[1].args.token,"lease");
  assert.equal(calls.at(-1)?.name,"finalize_campaign_jobs");
});
test("a network error is recorded as unknown, not safe to resend",async()=>{
  const {db,calls} = fake();
  const result = await processCampaignQueue(db,null,async()=>{throw new Error("Connection reset");});
  assert.equal(result.unknown,1);
  assert.equal(calls[1].args.outcome,"unknown");
});
test("explicit provider rejection is recorded as failed",async()=>{
  const {db,calls} = fake();
  const result = await processCampaignQueue(db,null,async()=>{throw new DeliveryRejected("Invalid address");});
  assert.equal(result.failed,1);
  assert.equal(calls[1].args.outcome,"failed");
});
test("claim failure prevents any provider calls",async()=>{
  const {db} = fake("claim_campaign_recipients");
  let delivered = 0;
  await assert.rejects(processCampaignQueue(db,null,async()=>{delivered++;return "id";}),/Database unavailable/);
  assert.equal(delivered,0);
});
test("a result persistence failure stops before sending another recipient",async()=>{
  const {db,calls} = fake("finish_campaign_recipient",[row,{...row,id:"second"}]);
  let delivered = 0;
  await assert.rejects(processCampaignQueue(db,null,async()=>{delivered++;return "id";}),/Database unavailable/);
  assert.equal(delivered,1);
  assert.equal(calls.some((call)=>call.name === "finalize_campaign_jobs"),false);
});

test("drain repeats passes until the queue is empty", async () => {
  const sizes = [5, 5, 2, 0];
  let calls = 0;
  const result = await drainCampaignQueue({} as SupabaseClient, 40_000, async () => {
    const processed = sizes[calls++];
    return { processed, sent: processed, failed: 0, unknown: 0 };
  });
  assert.equal(calls, 4);
  assert.deepEqual(result, { processed: 12, sent: 12, failed: 0, unknown: 0, passes: 4 });
});

test("drain starts no new pass once its time budget is spent", async () => {
  let clock = 0, calls = 0;
  const result = await drainCampaignQueue({} as SupabaseClient, 10_000, async () => {
    calls++; clock += 4_000;
    return { processed: 5, sent: 4, failed: 1, unknown: 0 };
  }, () => clock);
  assert.equal(calls, 3);  // starts at 0, 4 s and 8 s; not at 12 s
  assert.equal(result.failed, 3);
});
