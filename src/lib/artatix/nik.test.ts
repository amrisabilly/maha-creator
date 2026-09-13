import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeNik, hashNik } from "./nik.ts";

const SALT = "test-salt";
const NOW = new Date("2026-09-12T00:00:00Z");

// 34 04 02 | 15 | 02 | 04 | 0001  -> Sleman, born 15 Feb 2004, male
const MALE = "3404021502040001";
// same, day + 40 -> female
const FEMALE = "3404025502040001";

test("decodes a male KTP", () => {
  const r = decodeNik(MALE, SALT, NOW);
  assert.equal(r.ok, true);
  assert.partialDeepStrictEqual(r, {
    dob: "2004-02-15",
    gender: "M",
    provinceCode: "34",
    regencyCode: "3404",
  });
});

test("reads female from the +40 day offset", () => {
  const r = decodeNik(FEMALE, SALT, NOW);
  assert.equal(r.ok, true);
  assert.partialDeepStrictEqual(r, { dob: "2004-02-15", gender: "F" });
});

test("pivots the two-digit year on the current year", () => {
  // yy=04 <= 26 -> 2004
  assert.partialDeepStrictEqual(decodeNik(MALE, SALT, NOW), { dob: "2004-02-15" });
  // yy=95 > 26 -> 1995
  assert.partialDeepStrictEqual(decodeNik("3404021502950001", SALT, NOW), { dob: "1995-02-15" });
});

test("rejects the all-zero placeholder seen in real exports", () => {
  const r = decodeNik("0000000000000000", SALT, NOW);
  assert.equal(r.ok, false);
  assert.match((r as { reason: string }).reason, /province/);
});

test("rejects a wrong length", () => {
  assert.equal(decodeNik("340402150204000", SALT, NOW).ok, false);   // 15
  assert.equal(decodeNik("34040215020400012", SALT, NOW).ok, false); // 17
});

test("rejects non-digits", () => {
  const r = decodeNik("34040215020400X1", SALT, NOW);
  assert.equal(r.ok, false);
  assert.match((r as { reason: string }).reason, /non-digit/);
});

test("rejects an impossible birth date", () => {
  // month 13
  assert.equal(decodeNik("3404021513040001", SALT, NOW).ok, false);
  // 31 February
  assert.equal(decodeNik("3404023102040001", SALT, NOW).ok, false);
});

test("rejects an implausible age instead of storing it", () => {
  const r = decodeNik("3404021502150001", SALT, NOW); // born 2015 -> age 11
  assert.equal(r.ok, false);
  assert.match((r as { reason: string }).reason, /age/);
});

test("no failure reason ever contains the number itself", () => {
  for (const nik of ["0000000000000000", "34040215020400X1", "3404021513040001", "3404021502150001"]) {
    const r = decodeNik(nik, SALT, NOW);
    assert.equal(r.ok, false);
    const reason = (r as { reason: string }).reason;
    assert.doesNotMatch(reason, /\d{6,}/, `reason leaked digits: ${reason}`);
    assert.ok(!reason.includes(nik));
  }
});

test("the hash is stable, salted, and not the raw value", () => {
  const a = hashNik(MALE, SALT);
  assert.equal(a, hashNik(MALE, SALT));
  assert.notEqual(a, hashNik(MALE, "other-salt"));
  assert.match(a, /^[0-9a-f]{64}$/);
  assert.ok(!a.includes(MALE));
});

test("a decoded result never carries the raw NIK", () => {
  const r = decodeNik(MALE, SALT, NOW);
  assert.doesNotMatch(JSON.stringify(r), /3404021502040001/);
});

test("refuses to hash without a salt", () => {
  assert.throws(() => hashNik(MALE, ""), /NIK_HASH_SALT/);
});
