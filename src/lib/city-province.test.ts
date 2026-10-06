import { test } from "node:test";
import assert from "node:assert/strict";
import { provinceFromCity } from "./city-province.ts";

test("cities, regencies, nicknames and province names map to a province code", () => {
  for (const [input, code] of [
    ["Semarang", "33"], ["KOTA SEMARANG", "33"], ["Kab. Semarang", "33"], ["Solo", "33"],
    ["jogja", "34"], ["Kabupaten Sleman", "34"], ["Yogyakarta", "34"], ["DIY", "34"],
    ["Jakarta Selatan", "31"], ["Jaksel", "31"], ["Tangerang Selatan", "36"], ["Bekasi", "32"],
    ["Surabaya", "35"], ["Semarang, Jawa Tengah", "33"], ["Bau-Bau", "74"], ["Padang Panjang", "13"],
  ] as const) assert.equal(provinceFromCity(input), code, input);
});

test("unknown or empty text gives null rather than a guess", () => {
  for (const input of ["", "-", null, "Atlantis", "Banjarmasinnn"]) assert.equal(provinceFromCity(input), null, String(input));
});

test("whole words only: Banjar is not Banjarmasin", () => {
  assert.equal(provinceFromCity("Banjar"), "32");
  assert.equal(provinceFromCity("Banjarmasin"), "63");
});
