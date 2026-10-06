import Link from "next/link";
import { categoryLabels, getDataHealth, getEvents, getEventSetup, getAudienceSummary, getEventTotals, getPricingStatus, isDemo } from "@/lib/data";
import { analyzeTypes } from "@/lib/type-analysis";
import { TypeBreakdown } from "@/components/type-breakdown";
import { DataHealthPanel } from "@/components/data-health";
import { brandLabel, BANDS, AGE_BANDS, BAND_LABEL } from "@/lib/types";
import { DemoBanner, PageHeader, PillButton, RadialTicks, Stat, date, idr, num } from "@/components/ui";
import { ArrowUpRightIcon, CalendarIcon, SearchIcon } from "@/components/icons";

const pct = (n: number, of: number) => Math.round((n / Math.max(of, 1)) * 100);

/** A label, a thin track and a count — one row of a distribution. */
function BarRow({ label, value, max, href, tone = "bg-signal" }: {
  label: string; value: number; max: number; href?: string; tone?: string;
}) {
  const body = (
    <>
      <span className="w-20 text-xs">{label}</span>
      <span className="flex-1 h-1.5 rounded-full bg-sunken" aria-hidden>
        <span className={`block h-full rounded-full ${tone}`} style={{ width: `${(value / Math.max(max, 1)) * 100}%` }} />
      </span>
      <span className="tnum w-12 text-right text-xs">{num(value)}</span>
    </>
  );
  const cls = "flex items-center gap-3 px-3 min-h-9 rounded-full";
  return href ? <Link href={href} className={`${cls} hover:bg-sunken`}>{body}</Link> : <div className={cls}>{body}</div>;
}

export default async function Dashboard() {
  const [summary, events, pricing, totals, health, setup] = await Promise.all([
    getAudienceSummary(), getEvents(), getPricingStatus(), getEventTotals(), getDataHealth(), getEventSetup(),
  ]);
  const labels = categoryLabels(setup);
  const byType = analyzeTypes({ setup, events, totals, peopleByType: summary.facets.types ?? {} });

  const { wa, email, noAge, total } = summary;
  const bandCounts = BANDS.map((b) => [b, summary.facets.bands[b] ?? 0] as const);
  const ageCounts = AGE_BANDS.map((b) => [b, summary.facets.ageBands[b] ?? 0] as const);
  const bandMax = Math.max(...bandCounts.map(([, n]) => n), 1);
  const ageMax = Math.max(...ageCounts.map(([, n]) => n), noAge, 1);
  const totalsBy = new Map(totals.map((t) => [t.event_id, t]));
  const today = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });

  return (
    <>
      <PageHeader title="Welcome back" eyebrow={today}>
        <form action="/people" role="search" className="relative">
          <SearchIcon className="w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2 text-muted pointer-events-none" />
          <label htmlFor="dash-search" className="sr-only">Search people</label>
          <input id="dash-search" name="q" type="search" placeholder="Search people…"
                 className="!rounded-full !pl-10 !py-2.5 w-64 max-w-full" />
        </form>
        <PillButton href="/import">Import export</PillButton>
      </PageHeader>
      {isDemo ? <DemoBanner /> : null}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-4">
        <Stat label="People" value={num(total)} href="/people" hint="Deduplicated across every import" />
        <Stat label="Reachable on WhatsApp" value={num(wa)} href="/people?reachable=wa"
          hint={`${pct(wa, total)}% of the database`} />
        <Stat label="Reachable by email" value={num(email)} href="/people?reachable=email"
          hint={`${pct(email, total)}% of the database`} />
        <Stat label="Events" value={num(events.length)} href="/events"
          hint={`${pricing.tiers_priced} of ${pricing.tiers_total} tiers priced`} />
      </div>

      <DataHealthPanel health={health} />
      <TypeBreakdown data={byType} totalPeople={summary.total} />

      <div className="grid md:grid-cols-2 xl:grid-cols-12 gap-4 mb-4">
        <section className="card p-5 xl:col-span-4">
          <h2 className="text-sm font-medium mb-4">Reachability</h2>
          <div className="flex items-center gap-6">
            <RadialTicks value={wa / Math.max(total, 1)} center={`${pct(wa, total)}%`} caption="on WhatsApp"
                         label={`${pct(wa, total)}% of people are reachable on WhatsApp`} />
            <dl className="flex-1 space-y-3 text-xs">
              {[["WhatsApp", wa, "bg-signal"], ["Email", email, "bg-muted"], ["Total people", total, "bg-line"]].map(([k, n, dot]) => (
                <div key={k as string} className="flex items-center justify-between gap-2">
                  <dt className="flex items-center gap-2"><span className={`w-2 h-2 rounded-full ${dot}`} />{k}</dt>
                  <dd className="tnum">{num(n as number)}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section className="card p-5 xl:col-span-4">
          <h2 className="text-sm font-medium mb-3">Buying power</h2>
          {/* Half-priced tiers produce half-real bands; the person page refuses
              to show a score until pricing is complete, and so does this. */}
          {!pricing.complete ? (
            <p className="text-xs text-muted leading-relaxed">
              Locked until every tier has a price — {pricing.tiers_priced} of {pricing.tiers_total} done.{" "}
              <Link href="/events" className="text-signal underline">Enter the missing prices</Link>.
            </p>
          ) : (
            <div className="flex flex-col gap-0.5">
              {bandCounts.map(([band, n]) => (
                <BarRow key={band} label={BAND_LABEL[band]} value={n} max={bandMax} href={`/people?band=${band}`} />
              ))}
              <p className="text-xs text-muted mt-2 leading-relaxed">
                Bands are relative: core is the top 10% of scored buyers, strong the next 20%, then 30%, 25% and the bottom 15%.
                People who only held a ticket someone else bought aren&apos;t scored.
              </p>
            </div>
          )}
        </section>

        <section className="card p-5 md:col-span-2 xl:col-span-4">
          <h2 className="text-sm font-medium mb-3">Age</h2>
          <div className="flex flex-col gap-0.5">
            {ageCounts.map(([band, n]) => (
              <BarRow key={band} label={band} value={n} max={ageMax} tone="bg-muted"
                      href={`/people?age=${encodeURIComponent(band)}`} />
            ))}
            <BarRow label="Not derived" value={noAge} max={ageMax} tone="bg-line" />
          </div>
        </section>
      </div>

      <div className="grid xl:grid-cols-12 gap-4">
        <section className="card p-5 xl:col-span-7">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-medium">Events</h2>
            <Link href="/events" className="text-xs text-muted hover:text-ink">All events</Link>
          </div>
          <ul className="flex flex-col">
            {events.map((e) => {
              const t = totalsBy.get(e.id);
              return (
                <li key={e.id}>
                  <Link href={`/events/${e.id}`}
                        className="group flex items-center gap-4 px-2 py-2.5 -mx-2 rounded-2xl hover:bg-sunken">
                    <span className="w-10 h-10 shrink-0 rounded-full border border-line flex items-center justify-center text-muted">
                      <CalendarIcon className="w-[18px] h-[18px]" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{e.name}</span>
                      <span className="block text-xs text-muted truncate">
                        {brandLabel(e.brand, labels)} · {date(e.event_date)}
                      </span>
                    </span>
                    <span className="text-right shrink-0">
                      <span className="block tnum">{num(t?.buyers ?? 0)} <span className="text-xs text-muted">buyers</span></span>
                      <span className="block text-xs text-signal tnum">{idr(t?.revenue ?? 0)}</span>
                    </span>
                    <ArrowUpRightIcon className="w-4 h-4 text-muted group-hover:text-ink shrink-0" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="card p-5 xl:col-span-5">
          <h2 className="text-sm font-medium mb-1">Top regions</h2>
          {(() => {
            const unknown = summary.noRegion ?? summary.regions.find(([name]) => name === "Unknown")?.[1] ?? 0;
            return (
              <p className="text-xs text-muted mb-3">
                Known for {num(total - unknown)} of {num(total)} people ({Math.round(((total - unknown) / Math.max(total, 1)) * 100)}%).
                Regions come from the NIK (Artatix) or the city asked at checkout.
              </p>
            );
          })()}
          <ol className="flex flex-col gap-0.5">
            {summary.regions.filter(([name]) => name !== "Unknown").map(([name, n], i) => (
              <li key={name} className="flex items-center gap-3 px-1 min-h-9">
                <span className="w-6 text-xs text-muted tnum">{String(i + 1).padStart(2, "0")}</span>
                <span className="flex-1 truncate">{name}</span>
                <span className="tnum text-xs">{num(n)}</span>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </>
  );
}
