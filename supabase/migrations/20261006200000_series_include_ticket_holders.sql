-- A companion holding a ticket on someone else's order attended the series
-- too. brands (and brand_count) now include series of held tickets, not only
-- of orders placed, so "Never attended Carnaval of Screams" no longer lists
-- the 99 companions of COS group orders. Same columns as before.
create or replace view public.people_directory with (security_invoker = true) as
select p.id,p.full_name,p.phone_e164,p.email,p.dob,p.gender,p.province_code,p.province_name,
  p.regency_code,p.regency_name,p.demographics_source,p.wa_opt_in,p.email_opt_in,p.needs_review,
  p.age,p.age_band,p.last_seen_at,
  coalesce(st.order_count,0) as order_count,coalesce(st.event_count,0) as event_count,
  cardinality(sr.brands)::bigint as brand_count, sr.brands,
  coalesce((select array_agg(distinct ev) from (
      select o.event_id::text as ev from public.orders o where o.person_id=p.id and o.status='aktif'
      union
      select o.event_id::text from public.tickets t join public.orders o on o.id=t.order_id
      where t.holder_person_id=p.id and o.status='aktif') held),'{}'::text[]) as event_ids,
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
left join public.buying_power_banded bp on bp.person_id=p.id
cross join lateral (
  select coalesce(array_agg(distinct b order by b), '{}'::text[]) as brands from (
    select unnest(st.brands) as b
    union
    select e.brand from public.tickets t join public.orders o on o.id=t.order_id join public.events e on e.id=o.event_id
    where t.holder_person_id=p.id and o.status='aktif') x where b is not null
) sr;
