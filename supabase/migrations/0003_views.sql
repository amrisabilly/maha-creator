-- Derived reads. Nothing here is a stored snapshot (PRD §5.2):
-- age, segments and the score are all computed from source facts.

-- ---------------------------------------------------------------- age

-- Postgres rejects current_date in a generated column (not immutable), so the
-- PRD's view fallback is the only path. The UI reads people_enriched, never people.
create view people_enriched as
select p.*,
       pr.name as province_name,
       rg.name as regency_name,
       case when p.dob is null then null
            else extract(year from age(current_date, p.dob))::int end as age,
       case when p.dob is null then null
            when extract(year from age(current_date, p.dob)) < 20 then '<20'
            when extract(year from age(current_date, p.dob)) < 24 then '20-23'
            when extract(year from age(current_date, p.dob)) < 28 then '24-27'
            when extract(year from age(current_date, p.dob)) < 35 then '28-34'
            else '35+' end as age_band
from people p
left join regions pr on pr.code = p.province_code
left join regions rg on rg.code = p.regency_code;

-- ---------------------------------------------------------------- order facts

-- One row per ticket, flattened with the event and tier context the
-- segments and score both need.
create view person_orders as
select o.id          as order_id,
       o.person_id,
       o.event_id,
       o.purchased_at,
       o.status,
       e.brand,
       e.event_date,
       (e.event_date - o.purchased_at::date) as lead_days,
       t.ticket_code,
       tt.rank,
       tt.price_idr,
       tc.tier_total,
       tc.max_rank
from orders o
join events e on e.id = o.event_id
left join tickets t on t.order_id = o.id
left join ticket_tiers tt on tt.id = t.tier_id
left join (
  select event_id, count(*)::int as tier_total, max(rank) as max_rank
  from ticket_tiers group by event_id
) tc on tc.event_id = o.event_id;

create view person_stats as
select po.person_id,
       count(distinct po.order_id)                        as order_count,
       count(distinct po.event_id)                         as event_count,
       count(distinct po.brand)                            as brand_count,
       min(po.purchased_at)                                as first_order_at,
       max(po.purchased_at)                                as last_order_at,
       avg(po.price_idr)                                   as avg_price_idr,
       sum(po.price_idr)                                   as total_price_idr,
       avg(po.rank::numeric / nullif(po.tier_total, 0))     as tier_pct,
       percentile_cont(0.5) within group (order by po.lead_days) as median_lead_days,
       array_agg(distinct po.brand)                        as brands
from person_orders po
where po.status = 'aktif'
group by po.person_id;

-- ---------------------------------------------------------------- segments

create view person_segments as
with recent as (
  -- most recent ticket, for top_tier / upgrader
  select distinct on (person_id) person_id, rank, max_rank, tier_total
  from person_orders where status = 'aktif' and rank is not null
  order by person_id, purchased_at desc
), earliest as (
  select distinct on (person_id) person_id, rank, tier_total
  from person_orders where status = 'aktif' and rank is not null
  order by person_id, purchased_at asc
)
select p.id as person_id,
       s.order_count = 1                                    as first_timer,
       s.event_count >= 2                                   as returner,
       s.event_count >= 3                                   as loyalist,
       s.brand_count >= 2                                   as multi_brand,
       s.median_lead_days >= 21                             as early_bird,
       s.median_lead_days <= 3                              as last_minute,
       coalesce(r.rank >= r.max_rank - 1, false)            as top_tier,
       coalesce(
         (r.rank::numeric / nullif(r.tier_total,0)) >
         (e.rank::numeric / nullif(e.tier_total,0)), false) as upgrader,
       coalesce(s.last_order_at < now() - interval '12 months', false) as lapsed,
       p.wa_opt_in                                          as reachable_wa,
       p.email_opt_in                                       as reachable_email,
       s.brands
from people p
left join person_stats s on s.person_id = p.id
left join recent r on r.person_id = p.id
left join earliest e on e.person_id = p.id;

-- ---------------------------------------------------------------- buying power

-- Scoring is meaningless until every tier is priced (PRD §8.3). The app reads
-- this and blocks the score UI when priced < total.
create view pricing_status as
select count(*)::int                                        as tiers_total,
       count(price_idr)::int                                as tiers_priced,
       count(*) filter (where price_idr is null)::int       as tiers_unpriced
from ticket_tiers tt
where exists (select 1 from orders o where o.event_id = tt.event_id);

create materialized view buying_power as
with ranked as (
  select s.*,
         percent_rank() over (order by s.avg_price_idr)      as monetary_pct,
         percent_rank() over (order by s.median_lead_days)   as lead_pct,
         -- ponytail: PRD §8.1 says "91-365d linear decay, >730d = 0", which is
         -- ambiguous. Linear 90->730 satisfies both stated endpoints. Revisit if
         -- the operator wants a steeper first-year drop.
         case
           when s.last_order_at is null then 0
           when now() - s.last_order_at <= interval '90 days' then 1.0
           when now() - s.last_order_at >= interval '730 days' then 0.0
           else (730 - extract(epoch from now() - s.last_order_at)/86400) / 640.0
         end                                                 as recency_decay
  from person_stats s
)
select person_id,
       monetary_pct,
       coalesce(tier_pct, 0)                                 as tier_pct,
       least(event_count, 6)::numeric / 6                    as frequency_pct,
       recency_decay,
       coalesce(lead_pct, 0)                                 as lead_pct,
       case when avg_price_idr is null then null else round(
         35 * monetary_pct
       + 20 * coalesce(tier_pct, 0)
       + 20 * least(event_count, 6)::numeric / 6
       + 15 * recency_decay
       + 10 * coalesce(lead_pct, 0)
       )::int end                                            as score
from ranked;

create unique index buying_power_person on buying_power (person_id);

create view buying_power_banded as
select bp.*,
       case when score is null then null
            when score >= 80 then 'core'
            when score >= 60 then 'strong'
            when score >= 40 then 'moderate'
            when score >= 20 then 'light'
            else 'dormant' end as band
from buying_power bp;

-- Called at the end of each import batch.
create or replace function refresh_buying_power() returns void
  language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  refresh materialized view concurrently buying_power;
end $$;

-- ---------------------------------------------------------------- view security

-- Without security_invoker the views would run as their owner and bypass the
-- RLS on people/orders. Force them to run as the caller (PRD §11).
alter view people_enriched   set (security_invoker = true);
alter view person_orders     set (security_invoker = true);
alter view person_stats      set (security_invoker = true);
alter view person_segments   set (security_invoker = true);
alter view pricing_status    set (security_invoker = true);
alter view buying_power_banded set (security_invoker = true);

-- A materialized view cannot carry RLS. It holds no personal data — only
-- person_id and numbers — but anonymous callers still get nothing. Signed-in
-- users need SELECT because buying_power_banded runs as the caller.
revoke all on buying_power from anon, public;
grant select on buying_power to authenticated;

-- Only signed-in staff flows refresh the score; the public key must not.
revoke execute on function refresh_buying_power() from public, anon;
grant execute on function refresh_buying_power() to authenticated;
