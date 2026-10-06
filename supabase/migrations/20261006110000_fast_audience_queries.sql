-- audience_summary took ~1.4 s on 1,350 people, and it runs on the dashboard,
-- the People page, the campaign composer and every filter change. It called
-- audience_matches() — which re-parses the filter JSON — once per person per
-- facet, and once per person per brand and per event for the brand/event
-- facets: tens of thousands of calls. Here the filter is parsed once, each
-- person is tested against each condition once (one boolean per condition),
-- and every facet is "all conditions except its own", read off those
-- booleans. search_people gets the same single-parse predicate. Results are
-- identical to audience_matches(); it stays for any other caller.

create or replace function public.audience_conditions(filters jsonb default '{}')
returns table (p public.people_directory, c_q boolean, c_age boolean, c_gender boolean, c_prov boolean,
  c_band boolean, c_brand boolean, c_exbrand boolean, c_event boolean, c_exevent boolean,
  c_seg boolean, c_reach boolean)
language sql stable security invoker set search_path = public, pg_temp as $$
with f as (
  select lower(coalesce(trim(filters->>'q'),'')) as q,
    public.filter_values(filters->'ageBands') as ages, public.filter_values(filters->'genders') as genders,
    public.filter_values(filters->'provinces') as provinces, public.filter_values(filters->'bands') as bands,
    public.filter_values(filters->'brands') as brands, public.filter_values(filters->'excludeBrands') as ex_brands,
    public.filter_values(filters->'events') as events, public.filter_values(filters->'excludeEvents') as ex_events,
    public.filter_values(filters->'segments') as segments, coalesce(filters->>'reachable','') as reach
)
select p,
  (f.q = '' or position(f.q in lower(p.full_name||' '||coalesce(p.email,'')||' '||p.phone_e164)) > 0),
  (cardinality(f.ages) = 0 or p.age_band = any(f.ages)),
  (cardinality(f.genders) = 0 or p.gender = any(f.genders)),
  (cardinality(f.provinces) = 0 or p.province_code = any(f.provinces)),
  (cardinality(f.bands) = 0 or p.band = any(f.bands)),
  (cardinality(f.brands) = 0 or p.brands && f.brands),
  not (p.brands && f.ex_brands),
  (cardinality(f.events) = 0 or p.event_ids && f.events),
  not (p.event_ids && f.ex_events),
  not exists (select 1 from unnest(f.segments) sg where coalesce(p.segments->>sg,'false') <> 'true'),
  ((f.reach <> 'wa' or p.phone_e164 is not null) and (f.reach <> 'email' or p.email is not null))
from public.people_directory p cross join f
$$;

create or replace function public.search_people(filters jsonb default '{}') returns setof public.people_directory
language sql stable security invoker set search_path = public, pg_temp as $$
select (c.p).* from public.audience_conditions(filters) c
where c.c_q and c.c_age and c.c_gender and c.c_prov and c.c_band and c.c_brand and c.c_exbrand
  and c.c_event and c.c_exevent and c.c_seg and c.c_reach
order by (c.p).id
$$;

create or replace function public.audience_summary(filters jsonb default '{}') returns jsonb
language sql stable security invoker set search_path = public, pg_temp as $$
with c as materialized (select * from public.audience_conditions(filters)),
-- "rest" = every condition except the facet's own, so a facet's counts show
-- what ticking one more box in that group would give.
x as materialized (
  select p,
    c_q and c_age and c_gender and c_prov and c_band and c_brand and c_exbrand and c_event and c_exevent and c_seg and c_reach as hit,
    c_q and c_gender and c_prov and c_band and c_brand and c_exbrand and c_event and c_exevent and c_seg and c_reach as but_age,
    c_q and c_age and c_prov and c_band and c_brand and c_exbrand and c_event and c_exevent and c_seg and c_reach as but_gender,
    c_q and c_age and c_gender and c_prov and c_brand and c_exbrand and c_event and c_exevent and c_seg and c_reach as but_band,
    c_q and c_age and c_gender and c_prov and c_band and c_exbrand and c_event and c_exevent and c_seg and c_reach as but_brand,
    c_q and c_age and c_gender and c_prov and c_band and c_brand and c_event and c_exevent and c_seg and c_reach as but_exbrand,
    c_q and c_age and c_gender and c_prov and c_band and c_brand and c_exbrand and c_exevent and c_seg and c_reach as but_event,
    c_q and c_age and c_gender and c_prov and c_band and c_brand and c_exbrand and c_event and c_seg and c_reach as but_exevent,
    c_q and c_age and c_gender and c_prov and c_band and c_brand and c_exbrand and c_event and c_exevent and c_reach as but_seg
  from c
),
brand_names as (select distinct unnest((p).brands) as name from x),
event_names as (select id::text as name from public.events)
select jsonb_build_object(
  'total', (select count(*) from x where hit),
  'wa', (select count(*) from x where hit and (p).phone_e164 is not null),
  'email', (select count(*) from x where hit and (p).email is not null),
  'databaseTotal', (select count(*) from x),
  'noAge', (select count(*) from x where hit and (p).age_band is null),
  'brands', coalesce((select jsonb_agg(name order by name) from brand_names), '[]'::jsonb),
  'provinces', coalesce((select jsonb_agg(jsonb_build_object('code',code,'name',name) order by name) from (
    select (p).province_code as code, max(coalesce((p).province_name,(p).province_code)) as name from x
    where (p).province_code is not null group by (p).province_code) pr), '[]'::jsonb),
  'regions', coalesce((select jsonb_agg(jsonb_build_array(name,n)) from (
    select coalesce((p).province_name,(p).province_code,'Unknown') as name, count(*) as n from x where hit
    group by 1 order by n desc, name limit 8) regions), '[]'::jsonb),
  'facets', jsonb_build_object(
    'ageBands', coalesce((select jsonb_object_agg(value,n) from (
      select (p).age_band as value, count(*) as n from x where but_age and (p).age_band is not null group by 1) counts), '{}'::jsonb),
    'genders', coalesce((select jsonb_object_agg(value,n) from (
      select (p).gender as value, count(*) as n from x where but_gender and (p).gender is not null group by 1) counts), '{}'::jsonb),
    'bands', coalesce((select jsonb_object_agg(value,n) from (
      select (p).band as value, count(*) as n from x where but_band and (p).band is not null group by 1) counts), '{}'::jsonb),
    'brands', coalesce((select jsonb_object_agg(value,n) from (
      select b.name as value, count(*) filter (where b.name = any((x.p).brands)) as n
      from brand_names b cross join x where x.but_brand group by 1) counts), '{}'::jsonb),
    'excludeBrands', coalesce((select jsonb_object_agg(value,n) from (
      select b.name as value, count(*) filter (where not b.name = any((x.p).brands)) as n
      from brand_names b cross join x where x.but_exbrand group by 1) counts), '{}'::jsonb),
    'events', coalesce((select jsonb_object_agg(value,n) from (
      select e.name as value, count(*) filter (where e.name = any((x.p).event_ids)) as n
      from event_names e cross join x where x.but_event group by 1) counts), '{}'::jsonb),
    'excludeEvents', coalesce((select jsonb_object_agg(value,n) from (
      select e.name as value, count(*) filter (where not e.name = any((x.p).event_ids)) as n
      from event_names e cross join x where x.but_exevent group by 1) counts), '{}'::jsonb),
    'segments', coalesce((select jsonb_object_agg(value,n) from (
      select sg.key as value, count(*) as n from x cross join lateral jsonb_each((x.p).segments) sg
      where x.but_seg and sg.value = 'true'::jsonb group by 1) counts), '{}'::jsonb)
  )
)
$$;

revoke execute on function public.audience_conditions(jsonb) from public, anon;
grant execute on function public.audience_conditions(jsonb) to authenticated;
