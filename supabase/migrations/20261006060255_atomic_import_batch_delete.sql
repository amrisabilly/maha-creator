create function public.preview_import_batch_delete(batch_id uuid) returns jsonb
language plpgsql stable security invoker set search_path = public, pg_temp as $$
declare orders_count int; people_count int;
begin
  if auth.uid() is null or public.app_role() is distinct from 'admin' then
    raise insufficient_privilege using message = 'Admin access required';
  end if;
  if not exists (select 1 from public.import_batches where id = batch_id) then
    raise invalid_parameter_value using message = 'That import batch no longer exists';
  end if;
  select count(*) into orders_count from public.orders where import_batch_id = batch_id;
  select count(*) into people_count from public.people p
  where (p.created_batch_id = batch_id or exists (
    select 1 from public.orders o where o.person_id = p.id and o.import_batch_id = batch_id
  )) and not exists (
    select 1 from public.orders o where o.person_id = p.id and o.import_batch_id is distinct from batch_id
  );
  return jsonb_build_object('orders', orders_count, 'peopleRemoved', people_count);
end $$;

create function public.delete_import_batch_atomic(batch_id uuid) returns jsonb
language plpgsql security invoker set search_path = public, pg_temp as $$
declare candidates uuid[]; filename_out text; orders_count int; people_count int;
begin
  if auth.uid() is null or public.app_role() is distinct from 'admin' then
    raise insufficient_privilege using message = 'Admin access required';
  end if;
  -- Import/delete transactions take the same lock before resolving identities.
  perform pg_advisory_xact_lock(hashtextextended('maha-crm-import-mutation', 0));
  select filename into filename_out from public.import_batches where id = batch_id for update;
  if not found then raise invalid_parameter_value using message = 'That import batch no longer exists'; end if;
  -- Lock candidate people before deleting orders. Their FK locks prevent a
  -- concurrent new order from slipping between the orphan check and deletion.
  perform p.id from public.people p where p.created_batch_id = batch_id or exists (
    select 1 from public.orders o where o.person_id = p.id and o.import_batch_id = batch_id
  ) order by p.id for update;
  select array_agg(p.id) into candidates from public.people p where p.created_batch_id = batch_id or exists (
    select 1 from public.orders o where o.person_id = p.id and o.import_batch_id = batch_id
  );
  delete from public.orders where import_batch_id = batch_id;
  get diagnostics orders_count = row_count;
  delete from public.people p where p.id = any(candidates)
    and not exists (select 1 from public.orders o where o.person_id = p.id);
  get diagnostics people_count = row_count;
  delete from public.import_batches where id = batch_id;
  insert into public.audit_log (action, detail, row_count) values ('delete_import_batch',
    jsonb_build_object('batch_id', batch_id, 'filename', filename_out,
      'orders_removed', orders_count, 'people_removed', people_count), orders_count + people_count);
  perform public.refresh_buying_power();
  return jsonb_build_object('orders', orders_count, 'peopleRemoved', people_count);
end $$;
revoke execute on function public.preview_import_batch_delete(uuid) from public, anon;
revoke execute on function public.delete_import_batch_atomic(uuid) from public, anon;
grant execute on function public.preview_import_batch_delete(uuid) to authenticated;
grant execute on function public.delete_import_batch_atomic(uuid) to authenticated;
