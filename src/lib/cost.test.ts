import { test } from "node:test";
import assert from "node:assert/strict";
import { estimateCost, needsTypedConfirmation, WA_MARKETING_USD } from "./cost.ts";

test("reproduces the PRD's worked example: 858 contacts is about Rp 380,000", () => {
  const c = estimateCost({ recipients: 858, channel: "wa", category: "marketing", rate: 16500 });
  assert.equal(c.usd.toFixed(2), "23.17");
  assert.ok(Math.abs(c.idr - 380_000) < 10_000, `got ${c.idr}`);
});

test("marketing messages get no volume discount", () => {
  const small = estimateCost({ recipients: 10, channel: "wa", rate: 16500 });
  const large = estimateCost({ recipients: 100_000, channel: "wa", rate: 16500 });
  assert.equal(small.unitUsd, large.unitUsd);
  assert.equal(small.unitUsd, WA_MARKETING_USD);
});

test("utility templates are about seven times cheaper", () => {
  const m = estimateCost({ recipients: 1000, channel: "wa", category: "marketing", rate: 16500 });
  const u = estimateCost({ recipients: 1000, channel: "wa", category: "utility", rate: 16500 });
  assert.ok(Math.abs(m.usd / u.usd - 7) < 0.001);
});

test("email is far cheaper than WhatsApp, so long content should default to it", () => {
  const wa = estimateCost({ recipients: 1000, channel: "wa", rate: 16500 });
  const email = estimateCost({ recipients: 1000, channel: "email", rate: 16500 });
  assert.ok(email.usd < wa.usd / 10);
});

test("zero recipients costs nothing", () => {
  assert.equal(estimateCost({ recipients: 0, channel: "wa" }).idr, 0);
});

test("a big spend requires a typed confirmation", () => {
  assert.equal(needsTypedConfirmation(10_000), false);
  assert.equal(needsTypedConfirmation(1_000_000), true);
});
