import { getEvents, getEventSetup, getPeople, getPeoplePage, getAudienceSummary, getPricingStatus, isDemo } from "@/lib/data";
import { AGE_BANDS, BANDS, SEGMENTS,
  type AgeBand, type Band, type Filters, type Segment } from "@/lib/types";
import { DemoBanner, PageHeader } from "@/components/ui";
import { PeopleView } from "@/components/people-view";

/** Dashboard tiles link here with a filter already applied. */
function filtersFrom(sp: Record<string, string | string[] | undefined>): Filters {
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k]![0] : sp[k]) as string | undefined;
  const f: Filters = {};
  const age = one("age");
  if (age && (AGE_BANDS as string[]).includes(age)) f.ageBands = [age as AgeBand];
  const band = one("band");
  if (band && (BANDS as string[]).includes(band)) f.bands = [band as Band];
  const brand = one("brand");
  if (brand) f.brands = [brand];
  const event = one("event");
  if (event) f.events = [event];
  const notEvent = one("notEvent");
  if (notEvent) f.excludeEvents = [notEvent];
  const notBrand = one("notBrand");
  if (notBrand) f.excludeBrands = [notBrand];
  const segment = one("segment");
  if (segment && (SEGMENTS as readonly string[]).includes(segment)) {
    f.segments = [segment as Segment];
  }
  const reachable = one("reachable");
  if (reachable === "wa" || reachable === "email") f.reachable = reachable;
  const type = one("type");
  if (type) f.types = [type];
  const q = one("q");
  if (q) f.q = q;
  return f;
}

export default async function PeoplePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const initial = filtersFrom(await searchParams);
  const [people, summary, events, pricing, setup] = await Promise.all([
    isDemo ? getPeople() : getPeoplePage(initial), getAudienceSummary(initial), getEvents(), getPricingStatus(), getEventSetup(),
  ]);
  return (
    <>
      <PageHeader title="People" />
      {isDemo ? <DemoBanner /> : null}
      <PeopleView people={people} initial={initial} events={events} setup={setup}
                  scored={pricing.complete} summary={summary} remote={!isDemo} />
    </>
  );
}
