-- Event types (nightlife, festival, concert…) group series for segmentation.
-- The owner names them; none are preset. A series (event_categories) can carry
-- several types, e.g. a festival with a nightlife after-party, and every
-- edition of the series inherits them.
create table public.event_types (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (length(trim(name)) between 1 and 40 and name = trim(name)),
  created_at timestamptz not null default now()
);
create unique index event_types_name_ci on public.event_types (lower(name));

create table public.category_types (
  category_key text not null references public.event_categories (key) on update cascade on delete cascade,
  type_id      uuid not null references public.event_types (id) on delete cascade,
  primary key (category_key, type_id)
);
create index category_types_type on public.category_types (type_id);

alter table public.event_types enable row level security;
alter table public.category_types enable row level security;
do $$
declare t text;
begin
  foreach t in array array['event_types', 'category_types'] loop
    execute format('create policy %s_read on public.%I for select to authenticated using ((select public.app_role()) in (''admin'',''operator'',''viewer''))', t, t);
    execute format('create policy %s_insert on public.%I for insert to authenticated with check ((select public.app_role()) = ''admin'')', t, t);
    execute format('create policy %s_update on public.%I for update to authenticated using ((select public.app_role()) = ''admin'') with check ((select public.app_role()) = ''admin'')', t, t);
    execute format('create policy %s_delete on public.%I for delete to authenticated using ((select public.app_role()) = ''admin'')', t, t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;

-- Audience filters gain `types` (attended a series of any of these types) and
-- `excludeTypes` (attended none). A person's types follow the series they
-- bought into. Everything else is unchanged from fast_audience_queries.
drop function public.audience_summary(jsonb);
drop function public.search_people(jsonb);
drop function public.audience_conditions(jsonb);

create function public.audience_conditions(filters jsonb default '{}')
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
  (f.q = '' or position(f.q in lower((d.p).full_name||' '||coalesce((d.p).email,'')||' '||(d.p).phone_e164)) > 0),
  (cardinality(f.ages) = 0 or (d.p).age_band = any(f.ages)),
  (cardinality(f.genders) = 0 or (d.p).gender = any(f.genders)),
  (cardinality(f.provinces) = 0 or (d.p).province_code = any(f.provinces)),
  (cardinality(f.bands) = 0 or (d.p).band = any(f.bands)),
  (cardinality(f.brands) = 0 or (d.p).brands && f.brands),
  not ((d.p).brands && f.ex_brands),
  (cardinality(f.events) = 0 or (d.p).event_ids && f.events),
  not ((d.p).event_ids && f.ex_events),
  not exists (select 1 from unnest(f.segments) sg where coalesce((d.p).segments->>sg,'false') <> 'true'),
  ((f.reach <> 'wa' or (d.p).phone_e164 is not null) and (f.reach <> 'email' or (d.p).email is not null)),
  (cardinality(f.types) = 0 or d.type_ids && f.types),
  not (d.type_ids && f.ex_types)
from d cross join f
$$;

create function public.search_people(filters jsonb default '{}') returns setof public.people_directory
language sql stable security invoker set search_path = public, pg_temp as $$
select (c.p).* from public.audience_conditions(filters) c
where c.c_q and c.c_age and c.c_gender and c.c_prov and c.c_band and c.c_brand and c.c_exbrand
  and c.c_event and c.c_exevent and c.c_seg and c.c_reach and c.c_type and c.c_extype
order by (c.p).id
$$;

create function public.audience_summary(filters jsonb default '{}') returns jsonb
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
      select e.name as value, count(*) filter (where e.name = any((x.p).event_ids)) as n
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

revoke execute on function public.audience_conditions(jsonb) from public, anon;
revoke execute on function public.search_people(jsonb) from public, anon;
revoke execute on function public.audience_summary(jsonb) from public, anon;
grant execute on function public.audience_conditions(jsonb) to authenticated;
grant execute on function public.search_people(jsonb) to authenticated;
grant execute on function public.audience_summary(jsonb) to authenticated;
