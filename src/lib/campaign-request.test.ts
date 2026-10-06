import { test } from "node:test";
import assert from "node:assert/strict";
import { campaignRequestHash,parseCampaignRequest,parseFilters } from "./campaign-request.ts";

const request = {channel:"email",templateId:"template",name:"Campaign"};
test("campaign requests default to dry runs",()=>{
  assert.equal(parseCampaignRequest(request).dryRun,true);
});
test("string booleans and malformed audience filters are refused",()=>{
  assert.throws(()=>parseCampaignRequest({...request,dryRun:"false"}),/boolean/);
  assert.throws(()=>parseFilters({genders:"F"}),/Invalid/);
  assert.throws(()=>parseFilters({segments:["made_up"]}),/Unknown/);
  assert.throws(()=>parseFilters({admin:true}),/Unknown/);
});
test("equivalent filter order produces a stable request fingerprint",()=>{
  const a = parseCampaignRequest({...request,filter:{brands:["b","a"],genders:["F"]}});
  const b = parseCampaignRequest({...request,filter:{genders:["F"],brands:["a","b","a"]}});
  assert.equal(campaignRequestHash(a),campaignRequestHash(b));
  assert.notEqual(campaignRequestHash(a),campaignRequestHash({...a,name:"Changed"}));
});
test("search text and demo event IDs are passed as data",()=>{
  assert.deepEqual(parseFilters({q:"' OR true --",events:["e1"]}),{events:["e1"],q:"' OR true --"});
});

test("event match mode survives request parsing and rejects unsupported modes", () => {
  assert.deepEqual(parseFilters({ events: ["lok", "cos"], eventMatch: "all" }),
    { eventMatch: "all", events: ["cos", "lok"] });
  assert.throws(() => parseFilters({ eventMatch: "either" }), /event matching mode/);
  const any = parseCampaignRequest({ ...request, filter: { events: ["lok", "cos"], eventMatch: "any" } });
  const all = parseCampaignRequest({ ...request, filter: { events: ["lok", "cos"], eventMatch: "all" } });
  assert.notEqual(campaignRequestHash(any), campaignRequestHash(all));
});
