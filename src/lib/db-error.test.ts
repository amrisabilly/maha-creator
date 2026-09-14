import { test } from "node:test";
import assert from "node:assert/strict";
import { friendlyDbError } from "./db-error.ts";

test("translates a foreign key violation into something an operator can read", () => {
  const msg = friendlyDbError({ code: "23503", message: 'violates foreign key constraint "people_regency_code_fkey"' }).message;
  assert.doesNotMatch(msg, /fkey|constraint|foreign key/i);
  assert.match(msg, /doesn't have set up yet|setup gap/i);
});

test("translates a unique violation", () => {
  const msg = friendlyDbError({ code: "23505", message: "duplicate key value" }).message;
  assert.doesNotMatch(msg, /duplicate key/i);
  assert.match(msg, /already there|reconcile/i);
});

test("translates a permission error", () => {
  const msg = friendlyDbError({ code: "42501", message: "permission denied" }).message;
  assert.match(msg, /permission|admin/i);
});

test("passes a plain application Error through unchanged", () => {
  const original = new Error("Pick an event first");
  assert.equal(friendlyDbError(original), original);
});

test("falls back to the raw message for an unknown Postgres code", () => {
  const msg = friendlyDbError({ code: "99999", message: "something specific happened" }).message;
  assert.equal(msg, "something specific happened");
});

test("never crashes on a non-error value", () => {
  assert.doesNotThrow(() => friendlyDbError(null));
  assert.doesNotThrow(() => friendlyDbError(undefined));
  assert.doesNotThrow(() => friendlyDbError("a plain string"));
});
