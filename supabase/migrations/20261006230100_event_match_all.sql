-- Match any selected event by default; match all when explicitly requested.
-- Keep invoker security and existing RLS. No data is changed.
create or replace function public.audience_conditions(filters jsonb default '{}')
returns table (p public.people_directory, type_ids text[], c_q boolean, c_age boolean, c_gender boolean, c_prov boolean,
  c_band boolean, c_brand boolean, c_exbrand boolean, c_event boolean, c_exevent boolean,
  c_seg boolean, c_reach boolean, c_type boolean, c_extype boolean)
language sql stable security invoker set search_path = public, pg_temp as $$
with f as (
  select lower(coalesce(trim(filters->>'q'),'')) as q,
    public.filter_values(filters->'ageBands') as ages, public.filter_values(filters->'genders') as genders,
    public.filter_values(filters->'provinces') as provinces, public.filter_values(filters->'bands') as bands,
    public.filter_values(filters->'brands') as brands, public.filter_values(filters->'excludeBrands') as ex_brands,
    public.filter_values(filters->'events') as events, public.filter_values(filters->'excludeEvents') as ex_events,
    public.filter_values(filters->'segments') as segments, coalesce(filters->>'reachable','') as reach,
    public.filter_values(filters->'types') as types, public.filter_values(filters->'excludeTypes') as ex_types
),
d as (
  select p, coalesce((select array_agg(distinct ct.type_id::text) from public.category_types ct
                      where ct.category_key = any(p.brands)), '{}'::text[]) as type_ids
  from public.people_directory p
)
select d.p, d.type_ids,
  (f.q = '' or position(f.q in lower((d.p).full_name||' '||coalesce((d.p).email,'')||' '||coalesce((d.p).phone_e164,''))) > 0),
  (cardinality(f.ages) = 0 or (d.p).age_band = any(f.ages)),
  (cardinality(f.genders) = 0 or (d.p).gender = any(f.genders)),
  (cardinality(f.provinces) = 0 or (d.p).province_code = any(f.provinces)),
  (cardinality(f.bands) = 0 or (d.p).band = any(f.bands)),
  (cardinality(f.brands) = 0 or (d.p).brands && f.brands),
  not ((d.p).brands && f.ex_brands),
  (cardinality(f.events) = 0 or case when filters->>'eventMatch' = 'all'
    then (d.p).event_ids @> f.events else (d.p).event_ids && f.events end),
  not ((d.p).event_ids && f.ex_events),
  not exists (select 1 from unnest(f.segments) sg where coalesce((d.p).segments->>sg,'false') <> 'true'),
  ((f.reach <> 'wa' or (d.p).phone_e164 is not null) and (f.reach <> 'email' or (d.p).email is not null)),
  (cardinality(f.types) = 0 or d.type_ids && f.types),
  not (d.type_ids && f.ex_types)
from d cross join f
$$;

create or replace function public.audience_summary(filters jsonb default '{}') returns jsonb
language sql stable security invoker set search_path = public, pg_temp as $$
with c as materialized (select * from public.audience_conditions(filters)),
x as materialized (
  select p, type_ids,
    c_q and c_age and c_gender and c_prov and c_band and c_brand and c_exbrand and c_event and c_exevent and c_seg and c_reach and c_type and c_extype as hit,
    c_q and c_gender and c_prov and c_band and c_brand and c_exbrand and c_event and c_exevent and c_seg and c_reach and c_type and c_extype as but_age,
    c_q and c_age and c_prov and c_band and c_brand and c_exbrand and c_event and c_exevent and c_seg and c_reach and c_type and c_extype as but_gender,
    c_q and c_age and c_gender and c_prov and c_brand and c_exbrand and c_event and c_exevent and c_seg and c_reach and c_type and c_extype as but_band,
    c_q and c_age and c_gender and c_prov and c_band and c_exbrand and c_event and c_exevent and c_seg and c_reach and c_type and c_extype as but_brand,
    c_q and c_age and c_gender and c_prov and c_band and c_brand and c_event and c_exevent and c_seg and c_reach and c_type and c_extype as but_exbrand,
    c_q and c_age and c_gender and c_prov and c_band and c_brand and c_exbrand and c_exevent and c_seg and c_reach and c_type and c_extype as but_event,
    c_q and c_age and c_gender and c_prov and c_band and c_brand and c_exbrand and c_event and c_seg and c_reach and c_type and c_extype as but_exevent,
    c_q and c_age and c_gender and c_prov and c_band and c_brand and c_exbrand and c_event and c_exevent and c_reach and c_type and c_extype as but_seg,
    c_q and c_age and c_gender and c_prov and c_band and c_brand and c_exbrand and c_event and c_exevent and c_seg and c_reach and c_extype as but_type,
    c_q and c_age and c_gender and c_prov and c_band and c_brand and c_exbrand and c_event and c_exevent and c_seg and c_reach and c_type as but_extype
  from c
),
brand_names as (select distinct unnest((p).brands) as name from x),
event_names as (select id::text as name from public.events),
type_names as (select id::text as name from public.event_types)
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
      select e.name as value, count(*) filter (where e.name = any((x.p).event_ids)
        and (coalesce(filters->>'eventMatch','any') <> 'all'
          or (x.p).event_ids @> public.filter_values(filters->'events'))) as n
      from event_names e cross join x where x.but_event group by 1) counts), '{}'::jsonb),
    'excludeEvents', coalesce((select jsonb_object_agg(value,n) from (
      select e.name as value, count(*) filter (where not e.name = any((x.p).event_ids)) as n
      from event_names e cross join x where x.but_exevent group by 1) counts), '{}'::jsonb),
    'types', coalesce((select jsonb_object_agg(value,n) from (
      select t.name as value, count(*) filter (where t.name = any(x.type_ids)) as n
      from type_names t cross join x where x.but_type group by 1) counts), '{}'::jsonb),
    'excludeTypes', coalesce((select jsonb_object_agg(value,n) from (
      select t.name as value, count(*) filter (where not t.name = any(x.type_ids)) as n
      from type_names t cross join x where x.but_extype group by 1) counts), '{}'::jsonb),
    'segments', coalesce((select jsonb_object_agg(value,n) from (
      select sg.key as value, count(*) as n from x cross join lateral jsonb_each((x.p).segments) sg
      where x.but_seg and sg.value = 'true'::jsonb group by 1) counts), '{}'::jsonb)
  )
)
$$;

create or replace function public.audience_matches(p public.people_directory,f jsonb) returns boolean
language sql stable security invoker set search_path = public, pg_temp as $$
select
  (coalesce(trim(f->>'q'),'') = '' or position(lower(trim(f->>'q')) in lower(p.full_name||' '||coalesce(p.email,'')||' '||p.phone_e164)) > 0)
  and (coalesce(jsonb_array_length(f->'ageBands'),0)=0 or p.age_band=any(public.filter_values(f->'ageBands')))
  and (coalesce(jsonb_array_length(f->'genders'),0)=0 or p.gender=any(public.filter_values(f->'genders')))
  and (coalesce(jsonb_array_length(f->'provinces'),0)=0 or p.province_code=any(public.filter_values(f->'provinces')))
  and (coalesce(jsonb_array_length(f->'bands'),0)=0 or p.band=any(public.filter_values(f->'bands')))
  and (coalesce(jsonb_array_length(f->'brands'),0)=0 or p.brands && public.filter_values(f->'brands'))
  and not (p.brands && public.filter_values(f->'excludeBrands'))
  and (coalesce(jsonb_array_length(f->'events'),0)=0 or case when f->>'eventMatch' = 'all' then p.event_ids @> public.filter_values(f->'events') else p.event_ids && public.filter_values(f->'events') end)
  and not (p.event_ids && public.filter_values(f->'excludeEvents'))
  and not exists (select 1 from jsonb_array_elements_text(f->'segments') sg where coalesce(p.segments->>sg,'false') <> 'true')
  and (coalesce(f->>'reachable','') <> 'wa' or p.phone_e164 is not null)
  and (coalesce(f->>'reachable','') <> 'email' or p.email is not null)
$$;


-- Versioned entry points fail closed if the application deploys before this migration.
create function public.search_people_all_events(filters jsonb default '{}')
returns setof public.people_directory language sql stable security invoker
set search_path = public, pg_temp as $$
  select * from public.search_people(filters || '{"eventMatch":"all"}'::jsonb)
$$;
create function public.audience_summary_all_events(filters jsonb default '{}')
returns jsonb language sql stable security invoker set search_path = public, pg_temp as $$
  select public.audience_summary(filters || '{"eventMatch":"all"}'::jsonb)
$$;
revoke execute on function public.search_people_all_events(jsonb) from public, anon;
revoke execute on function public.audience_summary_all_events(jsonb) from public, anon;
grant execute on function public.search_people_all_events(jsonb) to authenticated;
grant execute on function public.audience_summary_all_events(jsonb) to authenticated;
