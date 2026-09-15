import { test } from "node:test";
import assert from "node:assert/strict";
import { latestTierByPerson } from "./campaign.ts";
import { mergeFields, waParams } from "./send.ts";

test("substitutes the documented merge fields", () => {
  const out = mergeFields("Hai {{name}}, presale {{event}} tier {{tier}} dibuka.", {
    name: "Sari", event: "Carnaval of Screams 2026", tier: "The Sun",
  });
  assert.equal(out, "Hai Sari, presale Carnaval of Screams 2026 tier The Sun dibuka.");
});

test("leaves an unknown field visible rather than sending an empty gap", () => {
  assert.equal(mergeFields("Hai {{name}}, {{unknown}}", { name: "Sari" }), "Hai Sari, {{unknown}}");
});

test("handles a template with no fields", () => {
  assert.equal(mergeFields("Gerbang buka 17.00", {}), "Gerbang buka 17.00");
});

test("waParams follows the order the fields appear in the body", () => {
  const vars = { name: "Ayu", event: "COS 25", tier: "VIP" };
  assert.deepEqual(waParams("Tiket {{tier}} untuk {{event}}, {{name}}!", vars), ["VIP", "COS 25", "Ayu"]);
  // Meta rejects an empty parameter, so a missing value becomes a dash
  assert.deepEqual(waParams("Halo {{name}} {{tier}}", { name: "Ayu", tier: "" }), ["Ayu", "-"]);
  assert.deepEqual(waParams("No fields", vars), []);
});

test("latestTierByPerson picks the tier of the most recent order", () => {
  const map = latestTierByPerson(
    [
      { id: "o1", person_id: "p", purchased_at: "2024-01-01T00:00:00Z" },
      { id: "o2", person_id: "p", purchased_at: "2025-01-01T00:00:00Z" },
      { id: "o3", person_id: "q", purchased_at: "2025-01-01T00:00:00Z" },
    ],
    [
      { order_id: "o1", tier_id: "t1" },
      { order_id: "o2", tier_id: "t2" },
      { order_id: "o3", tier_id: null },
    ],
    [{ id: "t1", display_name: "Presale" }, { id: "t2", display_name: "VIP" }],
  );
  assert.equal(map.get("p"), "VIP");
  assert.equal(map.get("q"), undefined);
});
