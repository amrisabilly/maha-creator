"use client";
import { useState } from "react";
import Link from "next/link";
import type { EventRow, EventSetup } from "@/lib/types";
import { Spinner, idr, num } from "@/components/ui";
import { EventForm } from "@/components/event-form";
import { GoogleDrivePicker } from "@/components/google-drive-picker";
import { Toast } from "@/components/toast";

type Preview = {
  filename: string;
  /** Which ticketing platform the export came from — told apart by its columns. */
  format: "artatix" | "yesplis";
  eventName: string | null;
  headerRow: number;
  cityColumn?: string | null;
  regionsFromCity?: number;
  preamble: { sessionName: string | null; exportedAtRaw: string | null; channel: string | null; status: string | null };
  stats: { rows_total: number; rows_imported: number; rows_failed: number; nik_decoded: number; people_in_file: number };
  tiers: { raw_label: string; display_name: string; price_idr?: number | null }[];
  sessions: string[];
  errors: { row: number; reason: string }[];
  demographics_failures: { row: number; reason: string }[];
};

export function Importer({ events: initialEvents, setup }: { events: EventRow[]; setup: EventSetup }) {
  const [events, setEvents] = useState(initialEvents);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [eventId, setEventId] = useState("");
  const [creatingEvent, setCreatingEvent] = useState(false);
  const [busy, setBusy] = useState<"preview" | "commit" | null>(null);
  const [driveBusy, setDriveBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ newPeople: number; matchedPeople: number } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);


  async function choose(f: File | null) {
    setFile(f); setPreview(null); setDone(null); setError(null);
    if (!f) return;
    setBusy("preview");
    try {
      const body = new FormData();
      body.set("file", f);
      const res = await fetch("/api/import/preview", { method: "POST", body });
      const json = await res.json();
      if (!res.ok) setError(json.error);
      else setPreview(json);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not read the file.");
    } finally {
      setBusy(null);
    }
  }

  async function commit() {
    if (!file || !eventId || busy || driveBusy) return;
    setBusy("commit"); setError(null);
    const body = new FormData();
    body.set("file", file);
    const res = await fetch(`/api/import/commit?eventId=${eventId}`, { method: "POST", body });
    const json = await res.json();
    setBusy(null);
    if (!res.ok) {
      setError(json.error);
    } else {
      setDone(json);
      setNotice(
        `Import complete — ${num(json.newPeople)} new, ${num(json.matchedPeople)} matched`,
      );
    }
  }

  const skipped = preview ? preview.errors.length : 0;

  return (
    <div className="max-w-3xl">
      {/* Pick or create the target event up front — this doesn't need a file
          chosen first, so an operator can set it up before or after dropping
          the export (PRD §10.2). */}
      <section className="card p-4 mb-4">
        <label className="block text-xs text-muted mb-1" htmlFor="event">Import into</label>
        {!creatingEvent ? (
          <div className="flex items-center gap-3">
            <select id="event" value={eventId} onChange={(e) => setEventId(e.target.value)}
                    className="max-w-sm">
              <option value="">Choose an event…</option>
              {events.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
            </select>
            <button type="button" onClick={() => setCreatingEvent(true)}
                    className="text-xs text-signal underline whitespace-nowrap">
              + New event
            </button>
          </div>
        ) : (
          <div className="mt-2">
            <EventForm
              events={events}
              setup={setup}
              onCancel={() => setCreatingEvent(false)}
              onSaved={(ev) => {
                setEvents((prev) => [...prev, ev]);
                setEventId(ev.id);
                setCreatingEvent(false);
              }}
            />
          </div>
        )}
      </section>

      <label
        className={`card border border-dashed border-line p-8 text-center block ${
          busy || driveBusy ? "opacity-60 cursor-not-allowed" : "cursor-pointer hover:border-signal"
        }`}
        onDragOver={(e) => { if (!busy && !driveBusy) e.preventDefault(); }}
        onDrop={(e) => { e.preventDefault(); if (!busy && !driveBusy) void choose(e.dataTransfer.files[0] ?? null); }}
      >
        <input type="file" accept=".xlsx" className="hidden" disabled={!!busy || driveBusy}
               onChange={(e) => void choose(e.target.files?.[0] ?? null)} />
        <span className="text-muted">
          {file ? file.name : "Drop an Artatix .xlsx export here, or click to choose"}
        </span>
      </label>

      <GoogleDrivePicker
        disabled={!!busy || driveBusy}
        onFileSelected={choose}
        onBusyChange={setDriveBusy}
      />

      {busy ? (
        <p className="flex items-center gap-2 text-muted mt-4">
          <Spinner />
          {busy === "preview" ? "Reading the file…" : `Importing ${num(preview?.stats.rows_imported)} rows…`}
        </p>
      ) : null}

      {error ? (
        <p className="card px-4 py-3 mt-4 text-danger">{error}</p>
      ) : null}

      {preview && !done ? (
        <>
          <section className="mt-6">
            <h2 className="text-xs text-muted mb-2">What the file says</h2>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 card p-4">
              <Row k="Source">
                {preview.format === "yesplis" ? "Yesplis attendee list" : "Artatix export"}
                {preview.eventName ? <span className="text-muted"> · {preview.eventName}</span> : null}
              </Row>
              {preview.format === "artatix" ? <Row k="Session">{preview.preamble.sessionName ?? "—"}</Row> : null}
              <Row k="Exported">{preview.preamble.exportedAtRaw ?? "—"}</Row>
              <Row k="Transactions">{preview.preamble.channel ?? "—"}</Row>
              <Row k="Status filter">{preview.preamble.status ?? "—"}</Row>
              <Row k="Header row"><span className="tnum">{preview.headerRow}</span></Row>
              {preview.format === "yesplis" ? (
                <Row k="City question">
                  {preview.cityColumn
                    ? <>&ldquo;{preview.cityColumn}&rdquo; · <span className="tnum">{num(preview.regionsFromCity ?? 0)}</span> people get a region</>
                    : <span className="text-muted">Not in this export — regions stay empty. Add a required &ldquo;Kota&rdquo; question at checkout.</span>}
                </Row>
              ) : null}
            </dl>
          </section>

          <section className="mt-4 grid grid-cols-2 md:grid-cols-4 gap-2">
            <Tile label="Rows" value={num(preview.stats.rows_total)} />
            <Tile label="Will import" value={num(preview.stats.rows_imported)} />
            <Tile label={preview.format === "yesplis" ? "People in file" : "Buyers in file"} value={num(preview.stats.people_in_file)} />
            {preview.format === "yesplis"
              ? <Tile label="Tiers priced" value={`${preview.tiers.filter((t) => t.price_idr != null).length} / ${preview.tiers.length}`} />
              : <Tile label="NIKs decoded" value={`${preview.stats.nik_decoded} / ${preview.stats.rows_total}`} />}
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
                  <span>
                    {t.display_name}
                    {t.price_idr != null ? <span className="tnum text-signal"> · {idr(t.price_idr)}</span> : null}
                  </span>
                </li>
              ))}
            </ul>
            {preview.format === "yesplis" ? (
              <p className="text-xs text-muted mt-1">
                Prices come from the file and are set on import. A price already entered for a tier is kept.
              </p>
            ) : (
              <p className="text-xs text-muted mt-1">
                Prices are not in the export. Set them on the{" "}
                <Link href="/events" className="underline">events</Link> screen — buying power stays
                disabled until every tier has one.
              </p>
            )}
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
            {!eventId ? (
              <p className="text-xs text-muted mb-3">
                Pick or create the event above before importing.
              </p>
            ) : null}
            <button
              type="button"
              disabled={!eventId || !!busy || driveBusy}
              onClick={commit}
              className="inline-flex items-center gap-2 rounded-full bg-ink text-paper px-4 py-2 text-xs font-medium disabled:opacity-40 disabled:cursor-not-allowed hover:opacity-90"
            >
              {busy === "commit" ? <Spinner className="border-paper/30 border-t-paper" /> : null}
              Import {num(preview.stats.rows_imported)} rows
            </button>
          </section>
        </>
      ) : null}

      {notice ? <Toast message={notice} onClose={() => setNotice(null)} /> : null}

      {done ? (
        <section className="mt-6 card p-4">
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
    <div className="card p-4">
      <div className="text-xs text-muted">{label}</div>
      <div className="text-lg tnum mt-1">{value}</div>
    </div>
  );
}
