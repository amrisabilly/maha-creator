import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizePhone } from "./phone.ts";

test("keeps an Indonesian number exported without the plus", () => {
  assert.equal(normalizePhone("6288220047866"), "+6288220047866");
});

test("converts the local 08xx form", () => {
  assert.equal(normalizePhone("088220047866"), "+6288220047866");
  assert.equal(normalizePhone("08822 004 7866"), "+6288220047866");
});

test("leaves a non-Indonesian number alone", () => {
  // The sample export contains a UK number; prepending +62 would corrupt it.
  assert.equal(normalizePhone("447123456789"), "+447123456789");
  assert.equal(normalizePhone("+447123456789"), "+447123456789");
});

test("strips punctuation and spacing", () => {
  assert.equal(normalizePhone(" +62 (882) 200-47866 "), "+6288220047866");
});

test("rejects anything too short or empty to be a number", () => {
  for (const bad of ["", "-", "12345", null, undefined]) {
    assert.equal(normalizePhone(bad as string), null);
  }
});
