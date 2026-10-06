-- No review queue: when one phone bought under several NIKs, or a re-import
-- brings a different NIK for a known phone, the demographics can't be trusted
-- to be the phone owner's. Clear them (age, gender, region, NIK link); keep the
-- person, their contact details, orders and tickets. Runs after every import.
create or replace function public.clear_ambiguous_people() returns integer
language plpgsql security invoker set search_path = public, pg_temp as $$
declare cleared integer;
begin
  if auth.uid() is null or public.is_staff() is not true then
    raise insufficient_privilege using message = 'Staff access required';
  end if;
  update public.people
     set dob = null, gender = null, province_code = null, regency_code = null,
         nik_hash = null, demographics_source = 'undecodable', needs_review = false
   where needs_review;
  get diagnostics cleared = row_count;
  if cleared > 0 then
    insert into public.audit_log (action, detail, row_count)
    values ('clear_ambiguous_demographics', jsonb_build_object('reason',
      'one phone bought under several IDs; demographics could belong to a companion'), cleared);
    perform public.refresh_buying_power();
  end if;
  return cleared;
end $$;
revoke execute on function public.clear_ambiguous_people() from public, anon;
grant execute on function public.clear_ambiguous_people() to authenticated;
