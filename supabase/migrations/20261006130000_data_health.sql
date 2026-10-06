-- Everything that currently makes a number on screen incomplete or wrong, in
-- one call, for the dashboard's Data health panel. Each check names what it
-- affects; the app decides how to word and link it.
create or replace function public.data_health() returns jsonb
language sql stable security invoker set search_path = public, pg_temp as $$
with unlinked as (
  -- People attached to no event at all: companions imported before tickets
  -- recorded their holder. Re-importing the export links them.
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
  'noDemographics', (select count(*) from public.people where dob is null)
)
$$;
revoke execute on function public.data_health() from public, anon;
grant execute on function public.data_health() to authenticated;
