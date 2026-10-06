-- Dates come from the imported data, not typing. An event may be created
-- without a show date; its first import sets it to the last day tickets were
-- sold — for an Artatix export, the show day. A date someone did enter is
-- kept. The ticket sales period is never typed: it's read from the orders.
alter table public.events alter column event_date drop not null;

create or replace function public.fill_event_date_from_sales(target uuid) returns void
language sql security invoker set search_path = public, pg_temp as $$
  update public.events e
     set event_date = s.last_sale,
         edition = coalesce(nullif(e.edition, ''), extract(year from s.last_sale)::text)
    from (select max(purchased_at)::date as last_sale from public.orders where event_id = target) s
   where e.id = target and e.event_date is null and s.last_sale is not null;
$$;
revoke execute on function public.fill_event_date_from_sales(uuid) from public, anon;
grant execute on function public.fill_event_date_from_sales(uuid) to authenticated;

-- Sales period per event, read from its active orders.
create or replace view public.event_totals with (security_invoker = true) as
select e.id as event_id,count(distinct o.person_id) as buyers,count(t.ticket_code) as tickets,
  coalesce(sum(tt.price_idr),0) as revenue,
  min(o.purchased_at)::date as first_sale, max(o.purchased_at)::date as last_sale
from public.events e left join public.orders o on o.event_id=e.id and o.status='aktif'
left join public.tickets t on t.order_id=o.id left join public.ticket_tiers tt on tt.id=t.tier_id group by e.id;
