import Link from "next/link";
import { getEvents, getPeople, getPricingStatus, isDemo } from "@/lib/data";
import { BRAND_LABEL, BANDS, AGE_BANDS, BAND_LABEL } from "@/lib/types";
import { DemoBanner, PageHeader, PillButton, Stat, Table, Td, Th, num, date } from "@/components/ui";

export default async function Dashboard() {
  const [people, events, pricing] = await Promise.all([getPeople(), getEvents(), getPricingStatus()]);

  const wa = people.filter((p) => !!p.phone_e164).length;
  const email = people.filter((p) => !!p.email).length;
  const bandCounts = BANDS.map((b) => [b, people.filter((p) => p.band === b).length] as const);
  const ageCounts = AGE_BANDS.map((b) => [b, people.filter((p) => p.age_band === b).length] as const);
  const noAge = people.filter((p) => p.age_band === null).length;

  const regions = Object.entries(
    people.reduce<Record<string, number>>((a, p) => {
      const k = p.province_name ?? p.province_code ?? "Unknown";
      a[k] = (a[k] ?? 0) + 1;
      return a;
    }, {}),
  ).sort((a, b) => b[1] - a[1]).slice(0, 8);

  const max = Math.max(...bandCounts.map(([, n]) => n), 1);
  const ageMax = Math.max(...ageCounts.map(([, n]) => n), 1);

  return (
    <>
      <PageHeader title="Dashboard">
        <PillButton href="/import">Import export →</PillButton>
      </PageHeader>
      {isDemo ? <DemoBanner /> : null}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
        <Stat label="People" value={num(people.length)} href="/people" />
        <Stat label="Reachable on WhatsApp" value={num(wa)} href="/people?reachable=wa"
          hint={`${Math.round((wa / Math.max(people.length, 1)) * 100)}% of the database`} />
        <Stat label="Reachable by email" value={num(email)} href="/people?reachable=email"
          hint={`${Math.round((email / Math.max(people.length, 1)) * 100)}% of the database`} />
        <Stat label="Events" value={num(events.length)} href="/events" />
      </div>

      {!pricing.complete ? (
        <div className="card px-4 py-3 mb-6 text-xs">
          <span className="text-signal font-medium">Buying power is disabled.</span>{" "}
          {pricing.tiers_priced} of {pricing.tiers_total} tiers priced —{" "}
          <Link href="/events" className="underline">enter the missing prices</Link> to unlock scoring.
        </div>
      ) : null}

      <div className="grid md:grid-cols-2 gap-4 mb-6">
        <section className="card p-4">
          <h2 className="text-xs text-muted mb-3">Buying power</h2>
          {/* Half-priced tiers produce half-real bands, and the person page already
              refuses to show a score until pricing is complete. Match it here. */}
          {!pricing.complete ? (
            <p className="text-xs text-muted">
              Locked until every tier has a price — {pricing.tiers_priced} of{" "}
              {pricing.tiers_total} done.{" "}
              <Link href="/events" className="underline">Enter the missing prices</Link>.
            </p>
          ) : (
          <div className="flex flex-col gap-1">
            {bandCounts.map(([band, n]) => (
              <Link key={band} href={`/people?band=${band}`}
                 className="flex items-center gap-3 px-2 py-1.5 rounded-lg hover:bg-line/50">
                <span className="w-20 text-xs">{BAND_LABEL[band]}</span>
                <span className="flex-1 h-1.5 rounded-full bg-line" aria-hidden>
                  <span className="block h-full rounded-full bg-signal" style={{ width: `${(n / max) * 100}%` }} />
                </span>
                <span className="tnum w-10 text-right text-xs">{num(n)}</span>
              </Link>
            ))}
          </div>
          )}
        </section>

        <section className="card p-4">
          <h2 className="text-xs text-muted mb-3">Age</h2>
          <div className="flex flex-col gap-1">
            {ageCounts.map(([band, n]) => (
              <Link key={band} href={`/people?age=${encodeURIComponent(band)}`}
                 className="flex items-center gap-3 px-2 py-1.5 rounded-lg hover:bg-line/50">
                <span className="w-20 text-xs">{band}</span>
                <span className="flex-1 h-1.5 rounded-full bg-line" aria-hidden>
                  <span className="block h-full rounded-full bg-ink/30" style={{ width: `${(n / ageMax) * 100}%` }} />
                </span>
                <span className="tnum w-10 text-right text-xs">{num(n)}</span>
              </Link>
            ))}
            <div className="flex items-center gap-3 px-2 py-1.5 text-muted">
              <span className="w-20 text-xs">Not derived</span>
              <span className="flex-1" />
              <span className="tnum w-10 text-right text-xs">{num(noAge)}</span>
            </div>
          </div>
        </section>
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        <section>
          <h2 className="text-xs text-muted mb-3">Top regions</h2>
          <Table>
            <tbody>
              {regions.map(([name, n]) => (
                <tr key={name}>
                  <Td>{name}</Td>
                  <Td right tnum>{num(n)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </section>

        <section>
          <h2 className="text-xs text-muted mb-3">Events</h2>
          <Table>
            <thead>
              <tr><Th>Event</Th><Th>Brand</Th><Th right>Date</Th></tr>
            </thead>
            <tbody>
              {events.map((e) => (
                <tr key={e.id}>
                  <Td><Link className="underline" href={`/people?brand=${e.brand}`}>{e.name}</Link></Td>
                  <Td>{BRAND_LABEL[e.brand] ?? e.brand}</Td>
                  <Td right tnum>{date(e.event_date)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </section>
      </div>
    </>
  );
}
