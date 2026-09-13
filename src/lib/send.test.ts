import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeFields } from "./send.ts";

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
