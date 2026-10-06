-- Analytics plan (docs/analytics-plan.md), phases 1, 2, 3 and 5:
--   * tier ranks that can be suggested from price per person, and a score that uses them;
--   * buying-power bands relative to everyone scored, so the top bands aren't empty;
--   * companions (holding a ticket someone else bought) as a segment;
--   * who was scanned at the gate, per person and as an audience filter;
--   * tickets sold per day, for sales-pace comparisons;
--   * who received a campaign and who bought after it.

-- ---------------------------------------------------------------- 1.1 tier ranks

-- How many people one ticket admits, read from its label: "Berdua" and
-- "Couple (2Pcs)" admit two, "Berempat" and "Circle (4Pcs)" four.
create or replace function public.tier_pax(label text) returns int
language sql immutable set search_path = public, pg_temp as $$
  select case
    when label ~* '(berempat|circle|4 ?pcs)' then 4
    when label ~* '(bertiga|3 ?pcs)' then 3
    when label ~* '(berdua|couple|2 ?pcs)' then 2
    else 1 end
$$;

-- Ranks an event's paid tiers by price per person: cheapest is 1, equal
-- prices share a rank. Free tiers (invitations, giveaways) get no rank, so
-- they don't count as the lowest tier. Replaces the event's existing ranks.
create or replace function public.suggest_tier_ranks(p_event uuid default null) returns int
language plpgsql security invoker set search_path = public, pg_temp as $$
declare n int;
begin
  if public.is_staff() is not true then
    raise insufficient_privilege using message = 'Operator access required';
  end if;
  with r as (
    select id, case when coalesce(price_idr, 0) > 0 then dense_rank() over (
             partition by event_id, coalesce(price_idr, 0) > 0
             order by price_idr::numeric / public.tier_pax(display_name || ' ' || raw_label)) end as rk
    from public.ticket_tiers
    where p_event is null or event_id = p_event)
  update public.ticket_tiers t set rank = r.rk
  from r where r.id = t.id and t.rank is distinct from r.rk;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.suggest_tier_ranks(uuid) from public, anon;
grant execute on function public.suggest_tier_ranks(uuid) to authenticated;

-- ---------------------------------------------------------------- 1.2 score inputs

-- Tier position was rank / number of tiers, so free tiers and duplicate
-- labels pulled everyone down. It's now rank / the event's highest rank.
create or replace view public.person_stats with (security_invoker = true) as
select person_id,
  count(distinct order_id) as order_count,
  count(distinct event_id) as event_count,
  count(distinct brand) as brand_count,
  min(purchased_at) as first_order_at,
  max(purchased_at) as last_order_at,
  avg(price_idr) as avg_price_idr,
  sum(price_idr) as total_price_idr,
  avg(rank::numeric / nullif(max_rank, 0)::numeric) as tier_pct,
  percentile_cont(0.5::double precision) within group (order by lead_days::double precision) as median_lead_days,
  array_agg(distinct brand) as brands
from public.person_orders po
where status = 'aktif'
group by person_id;

-- Top tier: the most recent ticket is in the top quarter of the event's ranks.
-- Upgrader: the most recent ticket sits higher than the first one did.
-- Companion: holds a ticket but never placed an order themselves.
create or replace view public.person_segments with (security_invoker = true) as
with recent as (
  select distinct on (person_id) person_id, rank, max_rank
  from public.person_orders where status = 'aktif' and rank is not null
  order by person_id, purchased_at desc
), earliest as (
  select distinct on (person_id) person_id, rank, max_rank
  from public.person_orders where status = 'aktif' and rank is not null
  order by person_id, purchased_at
)
select p.id as person_id,
  s.order_count = 1 as first_timer,
  s.event_count >= 2 as returner,
  s.event_count >= 3 as loyalist,
  s.brand_count >= 2 as multi_brand,
  s.median_lead_days >= 21::double precision as early_bird,
  s.median_lead_days <= 3::double precision as last_minute,
  coalesce(r.rank::numeric / nullif(r.max_rank, 0)::numeric >= 0.75, false) as top_tier,
  coalesce(r.rank::numeric / nullif(r.max_rank, 0)::numeric > e.rank::numeric / nullif(e.max_rank, 0)::numeric, false) as upgrader,
  coalesce(s.last_order_at < now() - '1 year'::interval, false) as lapsed,
  p.phone_e164 is not null as reachable_wa,
  p.email is not null as reachable_email,
  s.brands,
  s.person_id is null and exists (
    select 1 from public.tickets t join public.orders o on o.id = t.order_id
    where t.holder_person_id = p.id and o.status = 'aktif') as companion
from public.people p
left join public.person_stats s on s.person_id = p.id
left join recent r on r.person_id = p.id
left join earliest e on e.person_id = p.id;

-- Bands were fixed cut-offs (80 / 60 / 40 / 20), but nearly everyone has been
-- to one event, so nobody could reach "strong". They are now relative to
-- everyone scored: core is the top 10%, strong the next 20%, moderate the
-- next 30%, light the next 25%, and dormant the bottom 15%. People are
-- ordered by the unrounded score, so ties at a whole number don't push a
-- large group across a cut-off.
create or replace view public.buying_power_banded
with (security_invoker = false, security_barrier = true) as
with ranked as (
  select person_id, percent_rank() over (order by
    35 * monetary_pct + 20 * tier_pct + 20 * frequency_pct + 15 * recency_decay + 10 * lead_pct) as pct
  from private.buying_power where score is not null
)
select bp.person_id, bp.monetary_pct, bp.tier_pct, bp.frequency_pct, bp.recency_decay, bp.lead_pct, bp.score,
  case when bp.score is null then null
       when r.pct >= 0.9 then 'core' when r.pct >= 0.7 then 'strong'
       when r.pct >= 0.4 then 'moderate' when r.pct >= 0.15 then 'light'
       else 'dormant' end as band
from private.buying_power bp
left join ranked r on r.person_id = bp.person_id
where (select public.app_role()) in ('viewer','operator','admin');
revoke all on public.buying_power_banded from public, anon;
grant select on public.buying_power_banded to authenticated;

-- ---------------------------------------------------------------- 2.1 attendance

-- Finds the scanned events (those with any check-in) quickly.
create index if not exists tickets_checked_in on public.tickets (order_id) where checked_in_at is not null;

-- Events where at least one ticket was scanned at the gate. An event without
-- scanning can't tell attendance from a no-show.
create or replace view public.scanned_events with (security_invoker = true) as
select distinct o.event_id
from public.tickets t join public.orders o on o.id = t.order_id
where t.checked_in_at is not null;
grant select on public.scanned_events to authenticated;

-- people_directory gains, per person, the events they were scanned into and
-- the scanned events where they held a ticket but none of theirs was scanned.
create or replace view public.people_directory with (security_invoker = true) as
select p.id, p.full_name, p.phone_e164, p.email, p.dob, p.gender,
  p.province_code, p.province_name, p.regency_code, p.regency_name,
  p.demographics_source, p.wa_opt_in, p.email_opt_in, p.needs_review,
  p.age, p.age_band, p.last_seen_at,
  coalesce(st.order_count, 0::bigint) as order_count,
  coalesce(st.event_count, 0::bigint) as event_count,
  cardinality(sr.brands)::bigint as brand_count,
  sr.brands,
  coalesce((select array_agg(distinct held.ev) from (
      select o.event_id::text as ev from public.orders o
      where o.person_id = p.id and o.status = 'aktif'
      union
      select o.event_id::text from public.tickets t join public.orders o on o.id = t.order_id
      where t.holder_person_id = p.id and o.status = 'aktif') held), '{}'::text[]) as event_ids,
  st.first_order_at, st.last_order_at, st.avg_price_idr,
  coalesce(st.total_price_idr, 0::numeric) as total_price_idr,
  st.median_lead_days, bp.score, bp.band,
  jsonb_build_object('monetary_pct', bp.monetary_pct, 'tier_pct', coalesce(bp.tier_pct, 0::numeric),
    'frequency_pct', coalesce(bp.frequency_pct, 0::numeric), 'recency_decay', coalesce(bp.recency_decay, 0::numeric),
    'lead_pct', coalesce(bp.lead_pct, 0::double precision)) as components,
  coalesce(to_jsonb(s.*) - 'person_id' - 'brands', '{}'::jsonb) as segments,
  (select tt.display_name from public.orders o
     join public.tickets t on t.order_id = o.id
     join public.ticket_tiers tt on tt.id = t.tier_id
   where o.person_id = p.id and o.status = 'aktif'
   order by o.purchased_at desc, o.id, tt.rank desc nulls last, t.ticket_code
   limit 1) as latest_tier_name,
  att.attended_event_ids,
  att.no_show_event_ids
from public.people_enriched p
left join public.person_stats st on st.person_id = p.id
left join public.person_segments s on s.person_id = p.id
left join public.buying_power_banded bp on bp.person_id = p.id
cross join lateral (
  select coalesce(array_agg(distinct x.b order by x.b), '{}'::text[]) as brands
  from (select unnest(st.brands) as b
        union
        select e.brand from public.tickets t
          join public.orders o on o.id = t.order_id
          join public.events e on e.id = o.event_id
        where t.holder_person_id = p.id and o.status = 'aktif') x
  where x.b is not null) sr
cross join lateral (
  select coalesce(array_agg(h.ev order by h.ev) filter (where h.came), '{}'::text[]) as attended_event_ids,
         coalesce(array_agg(h.ev order by h.ev) filter (where not h.came and h.scanned), '{}'::text[]) as no_show_event_ids
  from (select o.event_id::text as ev,
               bool_or(t.checked_in_at is not null) as came,
               o.event_id in (select se.event_id from public.scanned_events se) as scanned
        from public.tickets t join public.orders o on o.id = t.order_id
        where t.holder_person_id = p.id and o.status = 'aktif'
        group by o.event_id) h) att;

-- ---------------------------------------------------------------- audience filters

-- Two new conditions:
--   attendance  'attended' | 'no_show' | 'unknown', within the selected events
--               (or all events when none are selected). They don't overlap:
--               attended beats no-show, and unknown is neither.
--   campaigns   received (sent, delivered or read) any of these campaigns.
drop function if exists public.audience_conditions(jsonb);
create function public.audience_conditions(filters jsonb default '{}'::jsonb)
returns table(p public.people_directory, type_ids text[], was_attended boolean, was_no_show boolean,
  c_q boolean, c_age boolean, c_gender boolean, c_prov boolean, c_band boolean, c_brand boolean,
  c_exbrand boolean, c_event boolean, c_exevent boolean, c_seg boolean, c_reach boolean,
  c_type boolean, c_extype boolean, c_attend boolean, c_campaign boolean)
language sql stable set search_path = public, pg_temp as $$
with f as (
  select lower(coalesce(trim(filters->>'q'),'')) as q,
    public.filter_values(filters->'ageBands') as ages, public.filter_values(filters->'genders') as genders,
    public.filter_values(filters->'provinces') as provinces, public.filter_values(filters->'bands') as bands,
    public.filter_values(filters->'brands') as brands, public.filter_values(filters->'excludeBrands') as ex_brands,
    public.filter_values(filters->'events') as events, public.filter_values(filters->'excludeEvents') as ex_events,
    public.filter_values(filters->'segments') as segments, coalesce(filters->>'reachable','') as reach,
    public.filter_values(filters->'types') as types, public.filter_values(filters->'excludeTypes') as ex_types,
    coalesce(filters->>'attendance','') as attend, public.filter_values(filters->'campaigns') as campaigns
),
d as (
  select p, coalesce((select array_agg(distinct ct.type_id::text) from public.category_types ct
                      where ct.category_key = any(p.brands)), '{}'::text[]) as type_ids
  from public.people_directory p
),
a as (
  select d.p, d.type_ids,
    case when cardinality(f.events) = 0 then cardinality((d.p).attended_event_ids) > 0
         else (d.p).attended_event_ids && f.events end as was_attended,
    case when cardinality(f.events) = 0 then cardinality((d.p).no_show_event_ids) > 0
         else (d.p).no_show_event_ids && f.events end as noshow_any
  from d cross join f
)
select a.p, a.type_ids, a.was_attended, (not a.was_attended and a.noshow_any),
  (f.q = '' or position(f.q in lower((a.p).full_name||' '||coalesce((a.p).email,'')||' '||coalesce((a.p).phone_e164,''))) > 0),
  (cardinality(f.ages) = 0 or (a.p).age_band = any(f.ages)),
  (cardinality(f.genders) = 0 or (a.p).gender = any(f.genders)),
  (cardinality(f.provinces) = 0 or (a.p).province_code = any(f.provinces)),
  (cardinality(f.bands) = 0 or (a.p).band = any(f.bands)),
  (cardinality(f.brands) = 0 or (a.p).brands && f.brands),
  not ((a.p).brands && f.ex_brands),
  (cardinality(f.events) = 0 or case when filters->>'eventMatch' = 'all'
    then (a.p).event_ids @> f.events else (a.p).event_ids && f.events end),
  not ((a.p).event_ids && f.ex_events),
  not exists (select 1 from unnest(f.segments) sg where coalesce((a.p).segments->>sg,'false') <> 'true'),
  ((f.reach <> 'wa' or (a.p).phone_e164 is not null) and (f.reach <> 'email' or (a.p).email is not null)),
  (cardinality(f.types) = 0 or a.type_ids && f.types),
  not (a.type_ids && f.ex_types),
  case f.attend when 'attended' then a.was_attended
                when 'no_show' then not a.was_attended and a.noshow_any
                when 'unknown' then not a.was_attended and not a.noshow_any
                else true end,
  (cardinality(f.campaigns) = 0 or exists (
    select 1 from public.campaign_recipients cr
    where cr.person_id = (a.p).id and cr.campaign_id::text = any(f.campaigns)
      and cr.status in ('sent','delivered','read')))
from a cross join f
$$;

create or replace function public.search_people(filters jsonb default '{}'::jsonb)
returns setof public.people_directory
language sql stable set search_path = public, pg_temp as $$
select (c.p).* from public.audience_conditions(filters) c
where c.c_q and c.c_age and c.c_gender and c.c_prov and c.c_band and c.c_brand and c.c_exbrand
  and c.c_event and c.c_exevent and c.c_seg and c.c_reach and c.c_type and c.c_extype
  and c.c_attend and c.c_campaign
order by (c.p).id
$$;

create or replace function public.audience_summary(filters jsonb default '{}'::jsonb)
returns jsonb
language sql stable set search_path = public, pg_temp as $$
with c as materialized (select * from public.audience_conditions(filters)),
x as materialized (
  select p, type_ids, was_attended, was_no_show,
    c_q and c_age and c_gender and c_prov and c_band and c_brand and c_exbrand and c_event and c_exevent and c_seg and c_reach and c_type and c_extype and c_attend and c_campaign as hit,
    c_q and c_gender and c_prov and c_band and c_brand and c_exbrand and c_event and c_exevent and c_seg and c_reach and c_type and c_extype and c_attend and c_campaign as but_age,
    c_q and c_age and c_prov and c_band and c_brand and c_exbrand and c_event and c_exevent and c_seg and c_reach and c_type and c_extype and c_attend and c_campaign as but_gender,
    c_q and c_age and c_gender and c_prov and c_brand and c_exbrand and c_event and c_exevent and c_seg and c_reach and c_type and c_extype and c_attend and c_campaign as but_band,
    c_q and c_age and c_gender and c_prov and c_band and c_exbrand and c_event and c_exevent and c_seg and c_reach and c_type and c_extype and c_attend and c_campaign as but_brand,
    c_q and c_age and c_gender and c_prov and c_band and c_brand and c_event and c_exevent and c_seg and c_reach and c_type and c_extype and c_attend and c_campaign as but_exbrand,
    c_q and c_age and c_gender and c_prov and c_band and c_brand and c_exbrand and c_exevent and c_seg and c_reach and c_type and c_extype and c_attend and c_campaign as but_event,
    c_q and c_age and c_gender and c_prov and c_band and c_brand and c_exbrand and c_event and c_seg and c_reach and c_type and c_extype and c_attend and c_campaign as but_exevent,
    c_q and c_age and c_gender and c_prov and c_band and c_brand and c_exbrand and c_event and c_exevent and c_reach and c_type and c_extype and c_attend and c_campaign as but_seg,
    c_q and c_age and c_gender and c_prov and c_band and c_brand and c_exbrand and c_event and c_exevent and c_seg and c_reach and c_extype and c_attend and c_campaign as but_type,
    c_q and c_age and c_gender and c_prov and c_band and c_brand and c_exbrand and c_event and c_exevent and c_seg and c_reach and c_type and c_attend and c_campaign as but_extype,
    c_q and c_age and c_gender and c_prov and c_band and c_brand and c_exbrand and c_event and c_exevent and c_seg and c_reach and c_type and c_extype and c_campaign as but_attend,
    c_q and c_age and c_gender and c_prov and c_band and c_brand and c_exbrand and c_event and c_exevent and c_seg and c_reach and c_type and c_extype and c_attend as but_campaign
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
  'noRegion', (select count(*) from x where hit and (p).province_code is null),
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
      where x.but_seg and sg.value = 'true'::jsonb group by 1) counts), '{}'::jsonb),
    'attendance', jsonb_build_object(
      'attended', (select count(*) from x where but_attend and was_attended),
      'no_show', (select count(*) from x where but_attend and was_no_show),
      'unknown', (select count(*) from x where but_attend and not was_attended and not was_no_show)),
    'campaigns', coalesce((select jsonb_object_agg(value,n) from (
      select cr.campaign_id::text as value, count(distinct cr.person_id) as n
      from x join public.campaign_recipients cr on cr.person_id = (x.p).id
      where x.but_campaign and cr.status in ('sent','delivered','read') group by 1) counts), '{}'::jsonb)
  )
)
$$;

revoke execute on function public.audience_conditions(jsonb) from public, anon;
grant execute on function public.audience_conditions(jsonb) to authenticated;

-- ---------------------------------------------------------------- 3.2 sales pace

-- Tickets and revenue per sales day (Jakarta time), active orders only.
create or replace view public.event_daily_sales with (security_invoker = true) as
select o.event_id,
  (o.purchased_at at time zone 'Asia/Jakarta')::date as day,
  count(t.ticket_code)::int as tickets,
  coalesce(sum(tt.price_idr), 0)::bigint as revenue
from public.orders o
join public.tickets t on t.order_id = o.id
left join public.ticket_tiers tt on tt.id = t.tier_id
where o.status = 'aktif'
group by 1, 2;
grant select on public.event_daily_sales to authenticated;

-- People per series (buyers and ticket holders), for cross-promotion counts.
create or replace view public.series_audience with (security_invoker = true) as
select e.brand, count(distinct x.person_id)::int as people
from (select o.event_id, o.person_id from public.orders o where o.status = 'aktif'
      union
      select o.event_id, t.holder_person_id from public.tickets t join public.orders o on o.id = t.order_id
      where o.status = 'aktif' and t.holder_person_id is not null) x
join public.events e on e.id = x.event_id
group by e.brand;
grant select on public.series_audience to authenticated;

-- ---------------------------------------------------------------- 5.1 campaign results

-- Per campaign: who it reached, and who bought a ticket within `window_days`
-- after it was sent to them. Purchases come from later imports, so the figures
-- grow as new sales files arrive. Dry runs and failed sends don't count.
create or replace function public.campaign_results(window_days int default 14)
returns table(campaign_id uuid, reached int, converted int, orders int, tickets int, revenue bigint)
language sql stable security invoker set search_path = public, pg_temp as $$
  with r as (
    select cr.campaign_id, cr.person_id, coalesce(cr.sent_at, c.sent_at) as sent_at
    from public.campaign_recipients cr join public.campaigns c on c.id = cr.campaign_id
    where cr.status in ('sent','delivered','read') and cr.person_id is not null and not c.dry_run
  ),
  b as (
    select r.campaign_id, r.person_id, o.id as order_id
    from r join public.orders o on o.person_id = r.person_id and o.status = 'aktif'
      and o.purchased_at > r.sent_at
      and o.purchased_at <= r.sent_at + make_interval(days => least(greatest(window_days, 1), 90))
  )
  select r.campaign_id, count(distinct r.person_id)::int, count(distinct b.person_id)::int,
    count(distinct b.order_id)::int, count(t.ticket_code)::int, coalesce(sum(tt.price_idr), 0)::bigint
  from r
  left join b on b.campaign_id = r.campaign_id and b.person_id = r.person_id
  left join public.tickets t on t.order_id = b.order_id
  left join public.ticket_tiers tt on tt.id = t.tier_id
  group by r.campaign_id
$$;
revoke execute on function public.campaign_results(int) from public, anon;
grant execute on function public.campaign_results(int) to authenticated;

notify pgrst, 'reload schema';
