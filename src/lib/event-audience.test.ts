import { test } from "node:test";
import assert from "node:assert/strict";
import { eventAudienceMemberships } from "./event-audience.ts";

test("analysis includes companions, deduplicates tickets and preserves cross-event membership", () => {
  const audience = eventAudienceMemberships("lok", [
    { person_id: "buyer", event_id: "lok" },
    { person_id: "buyer", event_id: "lok" },
    { person_id: "companion", event_id: "lok" },
    { person_id: "companion", event_id: "cos" },
    { person_id: "other", event_id: "cos" },
  ]);
  assert.deepEqual([...audience.keys()], ["buyer", "companion"]);
  assert.deepEqual([...audience.get("companion")!], ["lok", "cos"]);
  assert.deepEqual([...audience.get("buyer")!], ["lok"]);
  assert.equal(eventAudienceMemberships("missing", []).size, 0);
});

test("analysis audience is not truncated at the database page size", () => {
  const rows = Array.from({ length: 8204 }, (_, i) => ({ person_id: `person-${i}`, event_id: "lok" }));
  assert.equal(eventAudienceMemberships("lok", rows).size, 8204);
});

test("loader pages membership, scopes demographics, includes companions and propagates errors", async () => {
  const { createClient } = await import("@supabase/supabase-js");
  const { getEventAudience } = await import("./event-audience.ts");
  const calls: URL[] = [];
  let fail = false;
  const db = createClient("https://synthetic.supabase.test", "synthetic-key", {
    global: { fetch: async (input) => {
      const url = new URL(String(input));
      calls.push(url);
      const from = Number(url.searchParams.get("offset") ?? 0);
      let data: unknown[] = [];
      if (url.pathname.endsWith("/orders")) {
        assert.equal(url.searchParams.get("status"), "eq.aktif");
        data = Array.from({ length: 1205 }, (_, i) => ({ person_id: `person-${i}`, event_id: "lok" })).slice(from, from + 1000);
      } else if (url.pathname.endsWith("/tickets")) {
        assert.equal(url.searchParams.get("orders.status"), "eq.aktif");
        data = [{ holder_person_id: "companion", orders: { event_id: "lok" } },
          { holder_person_id: "person-0", orders: { event_id: "cos" } }];
      } else if (url.pathname.endsWith("/people_enriched")) {
        if (fail) return Response.json({ message: "Synthetic failure", code: "57014" }, { status: 500 });
        assert.ok(!url.searchParams.get("select")!.includes("nik_hash"));
        const ids = url.searchParams.get("id")!.slice(4, -1).split(",");
        assert.ok(ids.length <= 100);
        data = ids.map(id => ({ id, phone_e164: null, email: "synthetic@example.test", age_band: null,
          gender: null, province_code: null, province_name: null }));
      } else assert.fail(`Unexpected query: ${url.pathname}`);
      return Response.json(data);
    } },
  });
  const result = await getEventAudience(db, "lok");
  assert.equal(result.length, 1206);
  assert.deepEqual(result.find(p => p.id === "person-0")?.event_ids, ["lok", "cos"]);
  assert.ok(result.some(p => p.id === "companion"));
  assert.equal(calls.filter(u => u.pathname.endsWith("/orders")).length, 2);
  assert.equal(calls.filter(u => u.pathname.endsWith("/people_enriched")).length, 13);
  fail = true;
  await assert.rejects(getEventAudience(db, "lok"), { message: "Synthetic failure" });
});
