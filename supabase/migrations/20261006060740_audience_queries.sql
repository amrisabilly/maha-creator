-- Public reads expose only product fields, never NIK hashes/import ownership.
create view public.people_directory with (security_invoker = true) as
select p.id,p.full_name,p.phone_e164,p.email,p.dob,p.gender,p.province_code,p.province_name,
  p.regency_code,p.regency_name,p.demographics_source,p.wa_opt_in,p.email_opt_in,p.needs_review,
  p.age,p.age_band,p.last_seen_at,
  coalesce(st.order_count,0) as order_count,coalesce(st.event_count,0) as event_count,
  coalesce(st.brand_count,0) as brand_count,coalesce(st.brands,'{}'::text[]) as brands,
  coalesce((select array_agg(distinct o.event_id::text) from public.orders o
    where o.person_id=p.id and o.status='aktif'),'{}'::text[]) as event_ids,
  st.first_order_at,st.last_order_at,st.avg_price_idr,coalesce(st.total_price_idr,0) as total_price_idr,
  st.median_lead_days,bp.score,bp.band,
  jsonb_build_object('monetary_pct',bp.monetary_pct,'tier_pct',coalesce(bp.tier_pct,0),
    'frequency_pct',coalesce(bp.frequency_pct,0),'recency_decay',coalesce(bp.recency_decay,0),
    'lead_pct',coalesce(bp.lead_pct,0)) as components,
  coalesce(to_jsonb(s)-'person_id'-'brands','{}'::jsonb) as segments,
  (select tt.display_name from public.orders o join public.tickets t on t.order_id=o.id
    join public.ticket_tiers tt on tt.id=t.tier_id where o.person_id=p.id and o.status='aktif'
    order by o.purchased_at desc,o.id,tt.rank desc nulls last,t.ticket_code limit 1) as latest_tier_name
from public.people_enriched p left join public.person_stats st on st.person_id=p.id
left join public.person_segments s on s.person_id=p.id
left join public.buying_power_banded bp on bp.person_id=p.id;

create function public.filter_values(value jsonb) returns text[] language sql immutable security invoker
set search_path = public, pg_temp as $$ select coalesce(array_agg(v),'{}'::text[]) from jsonb_array_elements_text(value) v $$;

create function public.audience_matches(p public.people_directory,f jsonb) returns boolean
language sql stable security invoker set search_path = public, pg_temp as $$
select
  (coalesce(trim(f->>'q'),'') = '' or position(lower(trim(f->>'q')) in lower(p.full_name||' '||coalesce(p.email,'')||' '||p.phone_e164)) > 0)
  and (coalesce(jsonb_array_length(f->'ageBands'),0)=0 or p.age_band=any(public.filter_values(f->'ageBands')))
  and (coalesce(jsonb_array_length(f->'genders'),0)=0 or p.gender=any(public.filter_values(f->'genders')))
  and (coalesce(jsonb_array_length(f->'provinces'),0)=0 or p.province_code=any(public.filter_values(f->'provinces')))
  and (coalesce(jsonb_array_length(f->'bands'),0)=0 or p.band=any(public.filter_values(f->'bands')))
  and (coalesce(jsonb_array_length(f->'brands'),0)=0 or p.brands && public.filter_values(f->'brands'))
  and not (p.brands && public.filter_values(f->'excludeBrands'))
  and (coalesce(jsonb_array_length(f->'events'),0)=0 or p.event_ids && public.filter_values(f->'events'))
  and not (p.event_ids && public.filter_values(f->'excludeEvents'))
  and not exists (select 1 from jsonb_array_elements_text(f->'segments') sg where coalesce(p.segments->>sg,'false') <> 'true')
  and (coalesce(f->>'reachable','') <> 'wa' or p.phone_e164 is not null)
  and (coalesce(f->>'reachable','') <> 'email' or p.email is not null)
$$;

create function public.search_people(filters jsonb default '{}') returns setof public.people_directory
language sql stable security invoker set search_path = public, pg_temp as $$
select p.* from public.people_directory p where public.audience_matches(p,filters) order by p.id
$$;

create function public.audience_summary(filters jsonb default '{}') returns jsonb
language sql stable security invoker set search_path = public, pg_temp as $$
with base as materialized (select p from public.people_directory p),
matching as (select p from base where public.audience_matches(p,filters)),
brand_names as (select distinct unnest((p).brands) as name from base),
event_names as (select id::text as name from public.events)
select jsonb_build_object(
  'total',(select count(*) from matching),'wa',(select count(*) from matching where (p).phone_e164 is not null),
  'email',(select count(*) from matching where (p).email is not null),'databaseTotal',(select count(*) from base),
  'noAge',(select count(*) from matching where (p).age_band is null),
  'brands',coalesce((select jsonb_agg(name order by name) from brand_names),'[]'::jsonb),
  'provinces',coalesce((select jsonb_agg(jsonb_build_object('code',code,'name',name) order by name) from (
    select (p).province_code as code,max(coalesce((p).province_name,(p).province_code)) as name from base
    where (p).province_code is not null group by (p).province_code) pr),'[]'::jsonb),
  'regions',coalesce((select jsonb_agg(jsonb_build_array(name,n)) from (
    select coalesce((p).province_name,(p).province_code,'Unknown') as name,count(*) as n from matching
    group by 1 order by n desc,name limit 8) regions),'[]'::jsonb),
  'facets',jsonb_build_object(
    'ageBands',coalesce((select jsonb_object_agg(value,n) from (
      select (p).age_band as value,count(*) as n from base where public.audience_matches(p,filters-'ageBands')
      and (p).age_band is not null group by 1) counts),'{}'::jsonb),
    'genders',coalesce((select jsonb_object_agg(value,n) from (
      select (p).gender as value,count(*) as n from base where public.audience_matches(p,filters-'genders')
      and (p).gender is not null group by 1) counts),'{}'::jsonb),
    'bands',coalesce((select jsonb_object_agg(value,n) from (
      select (p).band as value,count(*) as n from base where public.audience_matches(p,filters-'bands')
      and (p).band is not null group by 1) counts),'{}'::jsonb),
    'brands',coalesce((select jsonb_object_agg(value,n) from (
      select b.name as value,count(*) filter (where b.name=any((p).brands)) as n
      from brand_names b cross join base where public.audience_matches(p,filters-'brands') group by 1) counts),'{}'::jsonb),
    'excludeBrands',coalesce((select jsonb_object_agg(value,n) from (
      select b.name as value,count(*) filter (where not b.name=any((p).brands)) as n
      from brand_names b cross join base where public.audience_matches(p,filters-'excludeBrands') group by 1) counts),'{}'::jsonb),
    'events',coalesce((select jsonb_object_agg(value,n) from (
      select e.name as value,count(*) filter (where e.name=any((p).event_ids)) as n
      from event_names e cross join base where public.audience_matches(p,filters-'events') group by 1) counts),'{}'::jsonb),
    'excludeEvents',coalesce((select jsonb_object_agg(value,n) from (
      select e.name as value,count(*) filter (where not e.name=any((p).event_ids)) as n
      from event_names e cross join base where public.audience_matches(p,filters-'excludeEvents') group by 1) counts),'{}'::jsonb),
    'segments',coalesce((select jsonb_object_agg(value,n) from (
      select sg.key as value,count(*) as n from base cross join lateral jsonb_each((p).segments) sg
      where public.audience_matches(p,filters-'segments') and sg.value='true'::jsonb group by 1) counts),'{}'::jsonb)
  )
)
$$;

create view public.event_totals with (security_invoker = true) as
select e.id as event_id,count(distinct o.person_id) as buyers,count(t.ticket_code) as tickets,
  coalesce(sum(tt.price_idr),0) as revenue
from public.events e left join public.orders o on o.event_id=e.id and o.status='aktif'
left join public.tickets t on t.order_id=o.id left join public.ticket_tiers tt on tt.id=t.tier_id group by e.id;
revoke all on public.people_directory,public.event_totals from public, anon;
grant select on public.people_directory,public.event_totals to authenticated;
revoke execute on function public.filter_values(jsonb) from public,anon;
revoke execute on function public.audience_matches(public.people_directory,jsonb) from public,anon;
revoke execute on function public.search_people(jsonb) from public,anon;
revoke execute on function public.audience_summary(jsonb) from public,anon;
grant execute on function public.filter_values(jsonb) to authenticated;
grant execute on function public.audience_matches(public.people_directory,jsonb) to authenticated;
grant execute on function public.search_people(jsonb) to authenticated;
grant execute on function public.audience_summary(jsonb) to authenticated;
