-- A failed import has to clean up after itself, but imports are run by
-- operators and RLS lets only admins delete. Under RLS a blocked delete is not
-- an error — it removes zero rows — so the old cleanup "succeeded" for an
-- operator and left the partial people and orders behind, with the batch stuck
-- at 'importing'.
--
-- This gives staff exactly one deletion, scoped as narrowly as possible: their
-- own batch, only while it is still 'importing' (a finished import is undone by
-- an admin from Settings), and only people that batch created who have no
-- order anywhere else. Returns false, without deleting anything, when the batch
-- doesn't qualify.
create or replace function undo_failed_import(batch_id uuid) returns boolean
  language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if not is_staff() then
    return false;
  end if;

  perform 1 from import_batches
    where id = batch_id and status = 'importing'
      and (imported_by = auth.uid() or app_role() = 'admin')
    for update;
  if not found then
    return false;
  end if;

  delete from orders where import_batch_id = batch_id;  -- tickets cascade
  delete from people p
    where p.created_batch_id = batch_id
      and not exists (select 1 from orders o where o.person_id = p.id);
  delete from import_batches where id = batch_id;
  return true;
end $$;

revoke execute on function undo_failed_import(uuid) from public, anon;
grant  execute on function undo_failed_import(uuid) to authenticated;
