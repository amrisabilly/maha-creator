// Phase 2 acceptance check: run a real Artatix export through the full import
// pipeline and print aggregates only — never a name, phone, email or NIK.
//
//   npm run verify:import -- ~/Downloads/data-pemilik-tiket-....xlsx
import fs from "node:fs";
import { parseArtatixWorkbook } from "../src/lib/artatix/parse.ts";
import { planImport } from "../src/lib/import.ts";

const file = process.argv[2];
if (!file) {
  console.error("usage: npm run verify:import -- <export.xlsx>");
  process.exit(1);
}

const parsed = parseArtatixWorkbook(fs.readFileSync(file));
const plan = planImport(parsed, "verify-only-salt");

console.log(`header row: ${parsed.headerRow}    data rows: ${parsed.rows.length}`);
console.log("preamble:", parsed.preamble);

console.log("\nstats:", plan.stats);

console.log(`\nNIK decoded ${plan.stats.nik_decoded}/${plan.stats.rows_total}` +
  `, not decoded ${plan.demographics_failures.length}`);
for (const f of plan.demographics_failures) console.log(`  - row ${f.row}: ${f.reason}`);

if (plan.errors.length) {
  console.log(`\nrows that failed to import (${plan.errors.length}):`);
  for (const e of plan.errors) console.log(`  - row ${e.row}: ${e.reason}`);
} else {
  console.log("\nno rows failed to import");
}

const gender = { M: 0, F: 0, unknown: 0 };
const provinces: Record<string, number> = {};
for (const p of plan.people) {
  gender[p.gender ?? "unknown"]++;
  if (p.province_code) provinces[p.province_code] = (provinces[p.province_code] ?? 0) + 1;
}
console.log("\npeople:", plan.people.length, "| gender:", gender);
console.log("provinces:", provinces);

console.log("\ntiers:");
for (const t of plan.tiers) console.log(`  ${t.raw_label}  ->  ${t.display_name}`);
console.log("sessions:", plan.sessions);
console.log(`\norders: ${plan.orders.length}   tickets: ${plan.tickets.length}`);
