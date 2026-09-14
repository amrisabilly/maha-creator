-- An import used to write people first and its batch record last, with nothing
-- tying them together. If it failed partway, the people it had already written
-- belonged to no batch, so "Delete batch" could never find them.
--
-- Now the batch row is written first (status 'importing'), and every person an
-- import creates records which batch created them. A failed import is visible
-- and deletable, and deleting a batch can find its people even when their
-- orders never landed.
alter table import_batches
  add column status text not null default 'complete'
    check (status in ('importing', 'complete', 'failed'));

alter table people
  add column created_batch_id uuid references import_batches(id) on delete set null;

create index if not exists people_created_batch on people (created_batch_id);
