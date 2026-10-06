-- Flags events whose orders are dated after the event's last day — almost
-- always the sales-open date entered as the event date, which makes every
-- "how far ahead" figure for that event wrong.
create or replace function public.data_health() returns jsonb
language sql stable security invoker set search_path = public, pg_temp as $$
with unlinked as (
  select p.id, p.created_batch_id from public.people p
  where not exists (select 1 from public.orders o where o.person_id = p.id)
    and not exists (select 1 from public.tickets t where t.holder_person_id = p.id)
)
select jsonb_build_object(
  'people', (select count(*) from public.people),
  'unpricedTiers', coalesce((
    select jsonb_agg(jsonb_build_object('eventId', e.id, 'event', e.name, 'tiers', x.tiers, 'tickets', x.tickets) order by e.name)
    from (select tt.event_id, count(distinct tt.id) as tiers, count(t.ticket_code) as tickets
          from public.ticket_tiers tt join public.tickets t on t.tier_id = tt.id
          where tt.price_idr is null group by 1) x
    join public.events e on e.id = x.event_id), '[]'::jsonb),
  'unlinkedPeople', (select count(*) from unlinked),
  'unlinkedFiles', coalesce((
    select jsonb_agg(distinct b.filename) from unlinked u join public.import_batches b on b.id = u.created_batch_id), '[]'::jsonb),
  'needsReview', (select count(*) from public.people where needs_review),
  'eventsMissingCity', coalesce((
    select jsonb_agg(jsonb_build_object('eventId', id, 'event', name) order by name)
    from public.events where coalesce(trim(city), '') = ''), '[]'::jsonb),
  'eventsWithoutSales', coalesce((
    select jsonb_agg(jsonb_build_object('eventId', e.id, 'event', e.name) order by e.name)
    from public.events e where not exists (select 1 from public.orders o where o.event_id = e.id)), '[]'::jsonb),
  'soldAfterEvent', coalesce((
    select jsonb_agg(jsonb_build_object('eventId', e.id, 'event', e.name, 'lastDay', coalesce(e.end_date, e.event_date),
      'orders', x.orders, 'after', x.after, 'lastSale', x.last_sale) order by e.name)
    from (select o.event_id, count(*) as orders, max(o.purchased_at)::date as last_sale,
            count(*) filter (where o.purchased_at::date > (select coalesce(ev.end_date, ev.event_date) from public.events ev where ev.id = o.event_id)) as after
          from public.orders o group by o.event_id) x
    join public.events e on e.id = x.event_id where x.after > 0), '[]'::jsonb),
  'noDemographics', (select count(*) from public.people where dob is null)
)
$$;
revoke execute on function public.data_health() from public, anon;
grant execute on function public.data_health() to authenticated;
