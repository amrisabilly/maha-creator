-- Reachability no longer requires an opt-in: per the operator's decision, a
-- person is reachable on WhatsApp if they have a phone number and by email if
-- they have an email address. The wa_opt_in / email_opt_in columns stay, so
-- consent can be recorded again later without a schema change.
create or replace view person_segments with (security_invoker = true) as
with recent as (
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
       p.phone_e164 is not null                             as reachable_wa,
       p.email is not null                                  as reachable_email,
       s.brands
from people p
left join person_stats s on s.person_id = p.id
left join recent r on r.person_id = p.id
left join earliest e on e.person_id = p.id;
