import { test } from "node:test";
import assert from "node:assert/strict";
import { parseIndonesianDate } from "./date.ts";

test("parses the Artatix timestamp shape", () => {
  const d = parseIndonesianDate("31 Okt 2025, 20.08");
  assert.equal(d?.toISOString(), "2025-10-31T13:08:00.000Z"); // 20:08 WIB
});

test("accepts a zero-padded and an unpadded day", () => {
  assert.equal(parseIndonesianDate("05 Okt 2025, 22.52")?.toISOString(), "2025-10-05T15:52:00.000Z");
  assert.equal(parseIndonesianDate("5 Okt 2025, 22.52")?.toISOString(), "2025-10-05T15:52:00.000Z");
});

test("knows all twelve Indonesian month abbreviations", () => {
  const months = ["Jan","Feb","Mar","Apr","Mei","Jun","Jul","Agu","Sep","Okt","Nov","Des"];
  months.forEach((m, i) => {
    // Midday avoids the WIB->UTC day rollover confusing the month check.
    const d = parseIndonesianDate(`10 ${m} 2025, 12.00`);
    assert.equal(d?.getUTCMonth(), i, `${m} should be month ${i + 1}`);
  });
});

test("is case-insensitive on the month", () => {
  assert.ok(parseIndonesianDate("10 okt 2025, 01.00"));
  assert.ok(parseIndonesianDate("10 OKT 2025, 01.00"));
});

test("accepts a colon time separator too", () => {
  assert.equal(
    parseIndonesianDate("31 Okt 2025, 20:08")?.toISOString(),
    parseIndonesianDate("31 Okt 2025, 20.08")?.toISOString(),
  );
});

test("accepts a timestamp with seconds — some exports carry them", () => {
  assert.equal(
    parseIndonesianDate("09 Okt 2024, 07.06.05")?.toISOString(),
    "2024-10-09T00:06:05.000Z", // 07:06:05 WIB
  );
  // seconds are otherwise ignored — the minute-only form still means :00 seconds
  assert.equal(
    parseIndonesianDate("09 Okt 2024, 07.06.00")?.toISOString(),
    parseIndonesianDate("09 Okt 2024, 07.06")?.toISOString(),
  );
});

test("rejects junk rather than guessing", () => {
  for (const bad of ["", "-", "not a date", "31 Xyz 2025, 20.08", "31 Feb 2025, 10.00", null, undefined]) {
    assert.equal(parseIndonesianDate(bad as string), null, `should reject ${JSON.stringify(bad)}`);
  }
});
