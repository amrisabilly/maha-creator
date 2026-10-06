"use client";
import { EventMatchSelect } from "@/components/event-match-select";
import { AudienceExtraFilters, type SentCampaign } from "@/components/audience-extra-filters";
import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { filterPeople } from "@/lib/filter";
import { useAudience } from "@/components/use-audience";
import type { AudienceSummary } from "@/lib/audience";
import { estimateCost, needsTypedConfirmation } from "@/lib/cost";
import { mergeFields } from "@/lib/message";
import {
  AGE_BANDS, BANDS, BAND_LABEL, brandLabel, SEGMENTS, SEGMENT_LABEL,
  type AgeBand, type Band, type EventRow, type EventSetup, type Filters, type Person, type Segment, type Template,
} from "@/lib/types";
import { idr, num } from "@/components/ui";

function toggle<T>(list: T[] | undefined, v: T): T[] | undefined {
  const next = list?.includes(v) ? list.filter((x) => x !== v) : [...(list ?? []), v];
  return next.length ? next : undefined;
}

export function Composer({
  people, templates, events, setup, initial, tierOf, scored, summary: initialSummary, remote, campaigns = [],
}: {
  people: Person[]; templates: Template[]; events: EventRow[]; initial: Filters;
  setup: Pick<EventSetup, "categories" | "types">;
  tierOf: Record<string, string>; scored: boolean;
  summary: AudienceSummary; remote: boolean; campaigns?: SentCampaign[];
}) {
  const [testTo, setTestTo] = useState("");
  const [testMsg, setTestMsg] = useState<string | null>(null);
  const [f, setF] = useState<Filters>(initial);
  const [channel, setChannel] = useState<"wa" | "email">("wa");
  const [templateId, setTemplateId] = useState("");
  const [name, setName] = useState("");
  const [eventName, setEventName] = useState(events[0]?.name ?? "");
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const requestKeys = useRef(new Map<string, string>());
  const keyFor = (payload: unknown) => {
    const signature = JSON.stringify(payload);
    let key = requestKeys.current.get(signature);
    if (!key) {
      try { key = sessionStorage.getItem(`mahaCampaignRequest:${signature}`) ?? undefined; } catch {}
    }
    if (!key) { key = crypto.randomUUID(); requestKeys.current.set(signature, key); }
    requestKeys.current.set(signature,key);
    try { sessionStorage.setItem(`mahaCampaignRequest:${signature}`,key); } catch {}
    return key;
  };
  const clearRequestKeys = () => {
    for (const signature of requestKeys.current.keys()) {
      try { sessionStorage.removeItem(`mahaCampaignRequest:${signature}`); } catch {}
    }
    requestKeys.current.clear();
  };

  const eventIds = useMemo(()=>events.map((e)=>e.id),[events]);
  const current = useAudience(people,initialSummary,f,remote,eventIds);
  const brands = current.summary.brands;
  const audience = current.people;
  const reach = current.summary;
  const count = (group: string,value: string)=>current.summary.facets[group]?.[value] ?? 0;
  const labels = Object.fromEntries(setup.categories.map((c) => [c.key, c.label]));
  const facets = {
    brand:(value: string)=>count("brands",value),exBrand:(value: string)=>count("excludeBrands",value),
    event:(value: string)=>count("events",value),exEvent:(value: string)=>count("excludeEvents",value),
    band:(value: string)=>count("bands",value),age:(value: string)=>count("ageBands",value),
    segment:(value: string)=>count("segments",value),
  };

  const template = templates.find((t) => t.id === templateId);
  const channelTemplates = templates.filter((t) => t.channel === channel);

  // Reachable (has a phone / an email for this channel), not total.
  const recipients = channel === "wa" ? reach.wa : reach.email;
  const cost = estimateCost({ recipients, channel, category: template?.category });
  const mustType = needsTypedConfirmation(cost.idr);
  const confirmed = !mustType || typed.trim().toUpperCase() === "SEND";

  const sample = filterPeople(audience, { ...f, reachable: channel })[0];
  // Once a real send has gone out, the same audience is still loaded and the
  // button would happily send it all over again. Close the flow instead.
  const sentAlready = Boolean(result && !result.dryRun && !result.test);
  const sampleVars = {
    name: sample?.full_name.split(" ")[0] ?? "there",
    event: eventName,
    tier: sample?.latest_tier_name ?? (sample && tierOf[sample.id]) ?? "",
  };
  const preview = template ? mergeFields(template.body, sampleVars) : "";

  async function sendTest() {
    setBusy(true); setTestMsg(null);
    const payload = { filter: f, templateId, channel, name: name || "Untitled", eventName, testTo };
    try {
    const res = await fetch("/api/campaigns/send", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": keyFor(payload) },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    setTestMsg(res.ok ? `Test queued for ${testTo}. Check Campaigns for its delivery status.` : json.error);
    } catch { setTestMsg("Connection lost. Retry to check the same test send."); }
    finally { setBusy(false); }
  }

  async function send(dryRun: boolean) {
    setBusy(true); setError(null); setResult(null);
    const payload = { filter: f, templateId, channel, name: name || "Untitled", dryRun, eventName, confirmation: typed.trim().toUpperCase() };
    try {
    const res = await fetch("/api/campaigns/send", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": keyFor(payload) },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok) setError(json.error);
    else setResult(json);
    } catch { setError("Connection lost. Retry to check the same campaign."); }
    finally { setBusy(false); }
  }

  return (
    <div className="grid lg:grid-cols-[1fr_360px] gap-8 items-start">
      <div>
        {/* -------------------------------------------- 1. audience */}
        <Step n={1} title="Build the audience">
          <div className="grid sm:grid-cols-2 gap-4 text-xs">
            {setup.types.length ? (
              <>
                <Group label="Event type">
                  {setup.types.map((t) => (
                    <Check key={t.id} label={t.name} on={!!f.types?.includes(t.id)} count={count("types", t.id)}
                      onChange={() => setF({ ...f, types: toggle(f.types, t.id) })} />
                  ))}
                </Group>
                <Group label="Never attended type">
                  {setup.types.map((t) => (
                    <Check key={t.id} label={t.name} on={!!f.excludeTypes?.includes(t.id)} count={count("excludeTypes", t.id)}
                      onChange={() => setF({ ...f, excludeTypes: toggle(f.excludeTypes, t.id) })} />
                  ))}
                </Group>
              </>
            ) : (
              <Group label="Event type">
                <a href="/settings#event-setup" className="text-signal underline">Set up event types</a>
                <span className="text-muted">Festival, Nightlife… then tick them on each series.</span>
              </Group>
            )}
            <Group label="Attended (category)">
              {brands.map((b) => (
                <Check key={b} label={brandLabel(b, labels)} on={!!f.brands?.includes(b)} count={facets.brand(b)}
                  onChange={() => setF({ ...f, brands: toggle(f.brands, b) })} />
              ))}
            </Group>
            <Group label="Never attended (category)">
              {brands.map((b) => (
                <Check key={b} label={brandLabel(b, labels)} on={!!f.excludeBrands?.includes(b)} count={facets.exBrand(b)}
                  onChange={() => setF({ ...f, excludeBrands: toggle(f.excludeBrands, b) })} />
              ))}
            </Group>
            <Group label="Bought this event">
              <EventMatchSelect value={f.eventMatch ?? "any"}
                onChange={(eventMatch) => setF({ ...f, eventMatch })} />
              {events.map((e) => (
                <Check key={e.id} label={e.name} on={!!f.events?.includes(e.id)} count={facets.event(e.id)}
                  onChange={() => setF({ ...f, events: toggle(f.events, e.id) })} />
              ))}
            </Group>
            <Group label="Did not buy this event">
              {events.map((e) => (
                <Check key={e.id} label={e.name} on={!!f.excludeEvents?.includes(e.id)} count={facets.exEvent(e.id)}
                  onChange={() => setF({ ...f, excludeEvents: toggle(f.excludeEvents, e.id) })} />
              ))}
            </Group>
            <AudienceExtraFilters f={f} setF={setF} count={count} campaigns={campaigns} />
            {scored ? (
              <Group label="Buying power">
                {BANDS.map((b) => (
                  <Check key={b} label={BAND_LABEL[b]} on={!!f.bands?.includes(b)} count={facets.band(b)}
                    onChange={() => setF({ ...f, bands: toggle(f.bands, b) as Band[] })} />
                ))}
              </Group>
            ) : null}
            <Group label="Age">
              {AGE_BANDS.map((b) => (
                <Check key={b} label={b} on={!!f.ageBands?.includes(b)} count={facets.age(b)}
                  onChange={() => setF({ ...f, ageBands: toggle(f.ageBands, b) as AgeBand[] })} />
              ))}
            </Group>
            <Group label="Behaviour">
              {SEGMENTS.filter((s) => !s.startsWith("reachable")).map((s) => (
                <Check key={s} label={SEGMENT_LABEL[s]} on={!!f.segments?.includes(s)} count={facets.segment(s)}
                  onChange={() => setF({ ...f, segments: toggle(f.segments, s) as Segment[] })} />
              ))}
            </Group>
          </div>
        </Step>

        {/* -------------------------------------------- 2. channel */}
        <Step n={2} title="Pick the channel">
          <div className="flex gap-2">
            {(["wa", "email"] as const).map((c) => {
              const n = c === "wa" ? reach.wa : reach.email;
              return (
                <button key={c} type="button"
                  onClick={() => { setChannel(c); setTemplateId(""); }}
                  className={`border px-3 py-2 text-left flex-1 ${
                    channel === c ? "border-ink" : "border-line text-muted hover:border-ink"}`}>
                  <span className="block">{c === "wa" ? "WhatsApp" : "Email"}</span>
                  <span className="block text-xs tnum">
                    {num(n)} reachable
                    <span className="text-muted"> of {num(reach.total)} matched</span>
                  </span>
                </button>
              );
            })}
          </div>
          {reach.total > recipients ? (
            <p className="text-xs text-muted mt-2">
              {num(reach.total - recipients)} people match your filters but have no{" "}
              {channel === "wa" ? "phone number" : "email address"}, so they cannot be included.
            </p>
          ) : null}
        </Step>

        {/* -------------------------------------------- 3. content */}
        <Step n={3} title="Choose the template">
          <label className="block text-xs text-muted mb-1" htmlFor="campaign-name">Campaign name</label>
          <input id="campaign-name" value={name} onChange={(e) => setName(e.target.value)}
                 placeholder="Carnaval 2026 presale" className="mb-3 max-w-sm" />

          <label className="block text-xs text-muted mb-1" htmlFor="template">Template</label>
          <select id="template" value={templateId} onChange={(e) => setTemplateId(e.target.value)}
                  className="max-w-sm">
            <option value="">Choose…</option>
            {channelTemplates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.category}{t.meta_status ? `, ${t.meta_status}` : ""})
              </option>
            ))}
          </select>

          {events.length ? (
            <>
              <label className="block text-xs text-muted mb-1 mt-3" htmlFor="event">
                Event for the {"{{event}}"} field
              </label>
              <select id="event" value={eventName} onChange={(e) => setEventName(e.target.value)}
                      className="max-w-sm">
                {events.map((e) => <option key={e.id} value={e.name}>{e.name}</option>)}
              </select>
            </>
          ) : null}

          {template && template.channel === "wa" && template.category === "marketing" ? (
            <p className="text-xs text-muted mt-2">
              Marketing templates cost about seven times a utility template. If this message is
              genuinely transactional, template it as utility instead.
            </p>
          ) : null}
        </Step>

        {/* -------------------------------------------- 4. review */}
        <Step n={4} title="Review and send">
          {!template ? <p className="text-muted text-xs">Choose a template first.</p> : (
            <>
              <div className="card p-4 mb-3">
                <div className="text-xs text-muted mb-1">
                  Preview{sample ? ` — merged with ${sample.full_name}` : ""}
                </div>
                {template.subject ? (
                  <div className="mb-1">
                    <span className="text-muted text-xs">Subject: </span>
                    {mergeFields(template.subject, sampleVars)}
                  </div>
                ) : null}
                <p className="whitespace-pre-wrap">{preview}</p>
              </div>

              <div className="flex flex-wrap items-end gap-2 mb-4">
                <div className="flex-1 min-w-48 max-w-xs">
                  <label className="block text-xs text-muted mb-1" htmlFor="test-to">
                    Send a test to yourself first
                  </label>
                  <input id="test-to" value={testTo} onChange={(e) => setTestTo(e.target.value)}
                         placeholder={channel === "wa" ? "+62812…" : "you@mahacreators.com"} />
                </div>
                <button type="button" disabled={busy || current.loading || Boolean(current.error) || sentAlready || !testTo.trim()} onClick={sendTest}
                        className="rounded-full border border-line min-h-10 px-5 text-xs font-medium hover:border-muted disabled:opacity-40">
                  Send test
                </button>
                {testMsg ? <p className="text-xs w-full">{testMsg}</p> : null}
              </div>

              {mustType ? (
                <div className="mb-3">
                  <label className="block text-xs mb-1" htmlFor="confirm">
                    This send costs {idr(cost.idr)}. Type SEND to confirm.
                  </label>
                  <input id="confirm" value={typed} onChange={(e) => setTyped(e.target.value)}
                         className="max-w-32" />
                </div>
              ) : null}

              {sentAlready ? (
                <div className="flex flex-wrap gap-4 text-xs">
                  <span className="text-muted">
                    This campaign is queued. Follow its progress in the send history.
                  </span>
                  {result?.campaignId ? (
                    <Link href={`/campaigns/${result.campaignId}`} className="underline">
                      See who it reached
                    </Link>
                  ) : null}
                  <button type="button" className="underline"
                          onClick={() => { clearRequestKeys(); setResult(null); setTyped(""); setTestMsg(null); }}>
                    Compose another send
                  </button>
                </div>
              ) : (
                <div className="flex gap-2">
                  <button type="button" disabled={busy || current.loading || Boolean(current.error) || !recipients} onClick={() => send(true)}
                          className="rounded-full border border-line min-h-10 px-5 text-xs font-medium hover:border-muted disabled:opacity-40">
                    Dry run
                  </button>
                  <button type="button" disabled={busy || current.loading || Boolean(current.error) || !recipients || !confirmed}
                          onClick={() => send(false)}
                          className="border border-signal text-signal px-3 py-1.5 hover:bg-signal hover:text-paper disabled:opacity-40">
                    Send to {num(recipients)}
                  </button>
                </div>
              )}
            </>
          )}

          {busy ? <p className="text-muted mt-3">Sending…</p> : null}
          {error ? <p className="text-danger mt-3">{error}</p> : null}
          {result ? (
            <div className="card p-4 mt-3 text-xs">
              <p className="font-medium mb-1">
                {result.dryRun ? "Dry run complete — nothing was sent" : "Campaign queued"}
              </p>
              <p className="tnum">
                audience {num(result.audience as number)} · recipients {num(result.recipients as number)}
                {result.optedOut ? ` · opted out ${num(result.optedOut as number)}` : ""}
                {!result.dryRun ? ` · sent ${num(result.sent as number)} · failed ${num(result.failed as number)}` : ""}
              </p>
              {!result.persisted ? (
                <p className="text-muted mt-1">
                  Not logged: no database is connected, so there is no delivery record.
                </p>
              ) : null}
              {(result.errors as string[])?.length ? (
                <ul className="mt-1 text-signal">
                  {(result.errors as string[]).map((e, i) => <li key={i}>{e}</li>)}
                </ul>
              ) : null}
            </div>
          ) : null}
        </Step>
      </div>

      {/* ---------------------------------------------- live cost */}
      <aside className="card p-4 sticky top-4">
        <h2 className="text-xs text-muted mb-2">Estimate</h2>
        <dl className="space-y-1">
          <Line k="Matched" v={num(reach.total)} />
          <Line k="Reachable on this channel" v={num(recipients)} />
          <Line k="Rate per message" v={idr(cost.unitIdr)} />
          <Line k="Estimated cost" v={idr(cost.idr)} strong />
        </dl>
        <p className="text-xs text-muted mt-3">
          {channel === "wa"
            ? "WhatsApp marketing templates get no volume discount. Long content is far cheaper by email."
            : "Email carries long-form content at a fraction of WhatsApp's cost."}
        </p>
        <p className="text-xs text-muted mt-2 tnum">
          at USD 1 = {idr(cost.rate)}
        </p>
      </aside>
    </div>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="border-b border-line pb-5 mb-5">
      <h2 className="mb-3">
        <span className="text-muted tnum">{n}.</span> {title}
      </h2>
      {children}
    </section>
  );
}

function Line({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-xs text-muted">{k}</dt>
      <dd className={`tnum ${strong ? "text-signal" : ""}`}>{v}</dd>
    </div>
  );
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <fieldset>
      <legend className="text-muted mb-1">{label}</legend>
      <div className="flex flex-col gap-0.5">{children}</div>
    </fieldset>
  );
}

function Check({ label, on, count, onChange }: {
  label: string; on: boolean; count?: number; onChange: () => void;
}) {
  return (
    <label className={`flex items-center gap-2 cursor-pointer ${count === 0 && !on ? "opacity-40" : ""}`}>
      <input type="checkbox" checked={on} onChange={onChange} className="w-3 h-3 accent-[var(--signal)]" />
      <span className={`truncate ${on ? "text-ink" : "text-muted"}`}>{label}</span>
      {count === undefined ? null : <span className="ml-auto tnum text-muted shrink-0">{num(count)}</span>}
    </label>
  );
}
