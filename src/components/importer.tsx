"use client";
import { useState } from "react";
import Link from "next/link";
import type { EventRow } from "@/lib/types";
import { num } from "@/components/ui";

type Preview = {
  filename: string;
  headerRow: number;
  preamble: { sessionName: string | null; exportedAtRaw: string | null; channel: string | null; status: string | null };
  stats: { rows_total: number; rows_imported: number; rows_failed: number; nik_decoded: number; people_in_file: number };
  tiers: { raw_label: string; display_name: string }[];
  sessions: string[];
  errors: { row: number; reason: string }[];
  demographics_failures: { row: number; reason: string }[];
};

export function Importer({ events }: { events: EventRow[] }) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [eventId, setEventId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ newPeople: number; matchedPeople: number } | null>(null);

  async function choose(f: File | null) {
    setFile(f); setPreview(null); setDone(null); setError(null);
    if (!f) return;
    setBusy(true);
    const body = new FormData();
    body.set("file", f);
    const res = await fetch("/api/import/preview", { method: "POST", body });
    const json = await res.json();
    setBusy(false);
    if (!res.ok) setError(json.error);
    else setPreview(json);
  }

  async function commit() {
    if (!file || !eventId) return;
    setBusy(true); setError(null);
    const body = new FormData();
    body.set("file", file);
    const res = await fetch(`/api/import/commit?eventId=${eventId}`, { method: "POST", body });
    const json = await res.json();
    setBusy(false);
    if (!res.ok) setError(json.error);
    else setDone(json);
  }

  const skipped = preview ? preview.errors.length : 0;

  return (
    <div className="max-w-3xl">
      <label
        className="block border border-dashed border-line bg-raised p-8 text-center cursor-pointer hover:border-ink"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); choose(e.dataTransfer.files[0] ?? null); }}
      >
        <input type="file" accept=".xlsx" className="hidden"
               onChange={(e) => choose(e.target.files?.[0] ?? null)} />
        <span className="text-muted">
          {file ? file.name : "Drop an Artatix .xlsx export here, or click to choose"}
        </span>
      </label>

      {busy ? <p className="text-muted mt-4">Working…</p> : null}

      {error ? (
        <p className="border border-line bg-raised px-3 py-2 mt-4 text-signal">{error}</p>
      ) : null}

      {preview && !done ? (
        <>
          <section className="mt-6">
            <h2 className="text-xs text-muted mb-2">What the file says</h2>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 border border-line bg-raised p-3">
              <Row k="Session">{preview.preamble.sessionName ?? "—"}</Row>
              <Row k="Exported">{preview.preamble.exportedAtRaw ?? "—"}</Row>
              <Row k="Transactions">{preview.preamble.channel ?? "—"}</Row>
              <Row k="Status filter">{preview.preamble.status ?? "—"}</Row>
              <Row k="Header row"><span className="tnum">{preview.headerRow}</span></Row>
            </dl>
          </section>

          <section className="mt-4 grid grid-cols-2 md:grid-cols-4 gap-2">
            <Tile label="Rows" value={num(preview.stats.rows_total)} />
            <Tile label="Will import" value={num(preview.stats.rows_imported)} />
            <Tile label="Buyers in file" value={num(preview.stats.people_in_file)} />
            <Tile label="NIKs decoded"
                  value={`${preview.stats.nik_decoded} / ${preview.stats.rows_total}`} />
          </section>

          <section className="mt-4">
            <h2 className="text-xs text-muted mb-2">
              Tiers detected ({preview.tiers.length})
              {preview.sessions.length ? ` · sessions: ${preview.sessions.join(", ")}` : ""}
            </h2>
            <ul className="border border-line divide-y divide-line">
              {preview.tiers.map((t) => (
                <li key={t.raw_label} className="px-3 py-1.5 flex justify-between gap-4">
                  <span className="text-muted">{t.raw_label}</span>
                  <span>{t.display_name}</span>
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted mt-1">
              Prices are not in the export. Set them on the{" "}
              <Link href="/events" className="underline">events</Link> screen — buying power stays
              disabled until every tier has one.
            </p>
          </section>

          {preview.demographics_failures.length ? (
            <section className="mt-4">
              <h2 className="text-xs text-muted mb-2">
                Demographics not derived ({preview.demographics_failures.length}) — these buyers
                still import, just without age, gender or region
              </h2>
              <ul className="border border-line divide-y divide-line max-h-40 overflow-auto">
                {preview.demographics_failures.map((e) => (
                  <li key={e.row} className="px-3 py-1 text-xs">
                    <span className="tnum text-muted">Row {e.row}</span> — {e.reason}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {skipped ? (
            <section className="mt-4">
              <h2 className="text-xs text-signal mb-2">Rows that will not import ({skipped})</h2>
              <ul className="border border-line divide-y divide-line max-h-40 overflow-auto">
                {preview.errors.map((e) => (
                  <li key={e.row} className="px-3 py-1 text-xs">
                    <span className="tnum text-muted">Row {e.row}</span> — {e.reason}
                  </li>
                ))}
              </ul>
              <a
                className="underline text-xs text-muted mt-1 inline-block"
                download={`${preview.filename}-errors.csv`}
                href={`data:text/csv;charset=utf-8,${encodeURIComponent(
                  "row,reason\n" + preview.errors.map((e) => `${e.row},"${e.reason}"`).join("\n"),
                )}`}
              >
                Download the error list
              </a>
            </section>
          ) : null}

          <section className="mt-6 border-t border-line pt-4">
            <label className="block text-xs text-muted mb-1" htmlFor="event">Import into</label>
            <select id="event" value={eventId} onChange={(e) => setEventId(e.target.value)}
                    className="max-w-sm">
              <option value="">Choose an event…</option>
              {events.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
            </select>
            <button
              type="button"
              disabled={!eventId || busy}
              onClick={commit}
              className="mt-3 block border border-ink px-3 py-1.5 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-ink hover:text-paper"
            >
              Import {num(preview.stats.rows_imported)} rows
            </button>
          </section>
        </>
      ) : null}

      {done ? (
        <section className="mt-6 border border-line bg-raised p-3">
          <h2 className="font-medium mb-2">Import complete</h2>
          <p className="tnum">
            {num(done.newPeople)} new {done.newPeople === 1 ? "person" : "people"},{" "}
            {num(done.matchedPeople)} matched to someone already in the database.
          </p>
          <Link href="/people" className="underline text-xs mt-2 inline-block">View people</Link>
        </section>
      ) : null}
    </div>
  );
}

function Row({ k, children }: { k: string; children: React.ReactNode }) {
  return (<><dt className="text-muted text-xs">{k}</dt><dd>{children}</dd></>);
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="border border-line bg-raised p-3">
      <div className="text-xs text-muted">{label}</div>
      <div className="text-lg tnum mt-1">{value}</div>
    </div>
  );
}
