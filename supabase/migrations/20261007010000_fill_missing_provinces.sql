-- Region from a city asked at checkout (analytics plan 4.2). The importer only
-- replaces platform demographics on people who have none from the platform,
-- so a re-import that adds a city column wouldn't reach people already
-- imported. This fills the province where it's still empty, matching the
-- import's identity rules: phone first, email when the row has no phone.
-- NIK-derived and manually corrected people are never touched.
create or replace function public.fill_missing_provinces(rows jsonb) returns int
language plpgsql security invoker set search_path = public, pg_temp as $$
declare n int;
begin
  if public.is_staff() is not true then
    raise insufficient_privilege using message = 'Operator access required';
  end if;
  with r as (
    select nullif(x->>'phone_e164','') as phone, lower(nullif(x->>'email','')) as email, x->>'province_code' as code
    from jsonb_array_elements(coalesce(rows, '[]'::jsonb)) x
    where (x->>'province_code') in (select code from public.regions where level = 'province')
  )
  update public.people p set province_code = r.code
  from r
  where p.province_code is null
    and p.demographics_source not in ('nik','manual')
    and ((r.phone is not null and p.phone_e164 = r.phone)
      or (r.phone is null and r.email is not null and lower(p.email) = r.email));
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.fill_missing_provinces(jsonb) from public, anon;
grant execute on function public.fill_missing_provinces(jsonb) to authenticated;
