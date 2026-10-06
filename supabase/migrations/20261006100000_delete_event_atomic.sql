-- Deleting an event used to refuse whenever it had sales or imports, so a
-- mistaken or test import could never be fully removed. These remove the event
-- and everything that belongs only to it in one transaction: its orders
-- (tickets cascade), its import batches, its tiers and sessions, and buyers left
-- with no purchase anywhere else. Buyers of other events keep their record and
-- lose only this event's orders. Consent history is never rewritten: if a
-- remaining buyer's consent record cites the event, the delete is refused.
create function public.preview_event_delete(event_id uuid) returns jsonb
language plpgsql stable security invoker set search_path = public, pg_temp as $$
declare target uuid := event_id;
begin
  if auth.uid() is null or public.app_role() is distinct from 'admin' then
    raise insufficient_privilege using message = 'Admin access required';
  end if;
  if not exists (select 1 from public.events e where e.id = target) then
    raise invalid_parameter_value using message = 'That event no longer exists';
  end if;
  return jsonb_build_object(
    'orders', (select count(*) from public.orders o where o.event_id = target),
    'tickets', (select count(*) from public.tickets t join public.orders o on o.id = t.order_id where o.event_id = target),
    'imports', (select count(*) from public.import_batches b where b.event_id = target),
    -- The same set delete_event_atomic removes, including people this event's
    -- imports created who have no order anywhere.
    'peopleRemoved', (select count(*) from public.people p
      where (exists (select 1 from public.orders o where o.person_id = p.id and o.event_id = target)
          or p.created_batch_id in (select b.id from public.import_batches b where b.event_id = target))
        and not exists (select 1 from public.orders o where o.person_id = p.id and o.event_id <> target)),
    'peopleKept', (select count(*) from public.people p
      where exists (select 1 from public.orders o where o.person_id = p.id and o.event_id = target)
        and exists (select 1 from public.orders o where o.person_id = p.id and o.event_id <> target))
  );
end $$;

create function public.delete_event_atomic(event_id uuid) returns jsonb
language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  target uuid := event_id; event_name text; candidates uuid[];
  orders_count int; people_count int; imports_count int;
begin
  if auth.uid() is null or public.app_role() is distinct from 'admin' then
    raise insufficient_privilege using message = 'Admin access required';
  end if;
  -- Imports and batch deletes take the same lock, so none can run alongside.
  perform pg_advisory_xact_lock(hashtextextended('maha-crm-import-mutation', 0));
  select e.name into event_name from public.events e where e.id = target for update;
  if not found then raise invalid_parameter_value using message = 'That event no longer exists'; end if;

  -- Lock the buyers before deleting orders, as delete_import_batch_atomic does.
  perform p.id from public.people p
    where exists (select 1 from public.orders o where o.person_id = p.id and o.event_id = target)
       or p.created_batch_id in (select b.id from public.import_batches b where b.event_id = target)
    order by p.id for update;
  select array_agg(p.id) into candidates from public.people p
    where exists (select 1 from public.orders o where o.person_id = p.id and o.event_id = target)
       or p.created_batch_id in (select b.id from public.import_batches b where b.event_id = target);

  delete from public.orders o where o.event_id = target;  -- tickets cascade
  get diagnostics orders_count = row_count;
  delete from public.people p where p.id = any(candidates)
    and not exists (select 1 from public.orders o where o.person_id = p.id);
  get diagnostics people_count = row_count;

  if exists (select 1 from public.consent_events c where c.event_id = target) then
    raise invalid_parameter_value using message =
      'Consent records from remaining buyers cite this event, and consent history is never rewritten';
  end if;

  delete from public.import_batches b where b.event_id = target;
  get diagnostics imports_count = row_count;
  delete from public.events e where e.id = target;  -- tiers and sessions cascade

  insert into public.audit_log (action, detail, row_count) values ('delete_event',
    jsonb_build_object('event_id', target, 'name', event_name, 'orders_removed', orders_count,
      'people_removed', people_count, 'imports_removed', imports_count),
    orders_count + people_count);
  perform public.refresh_buying_power();
  return jsonb_build_object('orders', orders_count, 'peopleRemoved', people_count, 'imports', imports_count);
end $$;

revoke execute on function public.preview_event_delete(uuid) from public, anon;
revoke execute on function public.delete_event_atomic(uuid) from public, anon;
grant execute on function public.preview_event_delete(uuid) to authenticated;
grant execute on function public.delete_event_atomic(uuid) to authenticated;
