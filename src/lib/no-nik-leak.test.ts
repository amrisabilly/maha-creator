// PRD §11: the raw NIK is never persisted, never logged, never in an error
// payload. This test fails the build if that ever stops being true.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "../..");

function walk(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === "node_modules" || e.name === ".next" || e.name === ".git") continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(ts|tsx|sql|json|mjs)$/.test(e.name)) out.push(p);
  }
  return out;
}

// Test files hold synthetic NIKs on purpose; everything else must not.
const files = walk(ROOT).filter((f) => !/\.test\.tsx?$/.test(f));

test("no 16-digit literal anywhere in source, migrations or config", () => {
  for (const f of files) {
    const text = fs.readFileSync(f, "utf8");
    // Line-by-line so the failure names the offender.
    text.split("\n").forEach((line, i) => {
      const m = /(?<!\d)\d{16}(?!\d)/.exec(line);
      assert.equal(m, null, `possible NIK at ${path.relative(ROOT, f)}:${i + 1}`);
    });
  }
});

test("no database column is defined to hold a raw identity number", () => {
  for (const f of files.filter((f) => f.endsWith(".sql"))) {
    const sql = fs.readFileSync(f, "utf8");
    assert.doesNotMatch(sql, /^\s*(nik|ktp|no_identitas|id_number)\s+text/im,
      `${path.relative(ROOT, f)} declares a raw identity column`);
  }
  // nik_hash is the only permitted spelling.
  const core = fs.readFileSync(path.join(ROOT, "supabase/migrations/0001_core.sql"), "utf8");
  assert.match(core, /nik_hash\s+text/);
});

test("the raw NIK field is confined to the parser and the importer", () => {
  const allowed = new Set(["src/lib/artatix/parse.ts", "src/lib/import.ts"]);
  for (const f of files.filter((f) => /\.tsx?$/.test(f))) {
    const rel = path.relative(ROOT, f);
    if (allowed.has(rel)) continue;
    const text = fs.readFileSync(f, "utf8");
    assert.doesNotMatch(text, /\bidNumber\b/,
      `${rel} touches the raw identity number; it must stay inside ${[...allowed].join(" and ")}`);
  }
});

test("decodeNik's own module never returns or logs the input", () => {
  const nik = fs.readFileSync(path.join(ROOT, "src/lib/artatix/nik.ts"), "utf8");
  assert.doesNotMatch(nik, /console\./);
  // The only place `nik` flows out is into the hash.
  assert.doesNotMatch(nik, /reason:\s*[`"'].*\$\{\s*nik\s*\}/);
});
