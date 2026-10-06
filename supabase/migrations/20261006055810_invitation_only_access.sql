-- New accounts must be approved explicitly, including accounts created directly
-- through the Auth API. Existing roles are preserved; review existing viewers
-- before rollout because the old signup flow automatically granted that role.
alter table public.profiles drop constraint profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('pending', 'viewer', 'operator', 'admin'));
alter table public.profiles alter column role set default 'pending';

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.profiles (id, email, role) values (new.id, new.email, 'pending')
  on conflict (id) do nothing;
  return new;
end $$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- Pending users may read their own approval status, but cannot create operational records.
drop policy saved_views_insert on public.saved_views;
create policy saved_views_insert on public.saved_views for insert to authenticated
with check (owner_id = (select auth.uid()) and (select app_role()) in ('viewer','operator','admin'));
drop policy audit_insert on public.audit_log;
create policy audit_insert on public.audit_log for insert to authenticated
with check (actor_id = (select auth.uid()) and (select app_role()) in ('viewer','operator','admin'));

-- A materialized view cannot enforce RLS. Keep its backing rows out of the API
-- and expose only the deliberately role-gated banded projection.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
alter materialized view public.buying_power set schema private;
revoke all on private.buying_power from public, anon, authenticated;
create or replace view public.buying_power_banded
with (security_invoker = false, security_barrier = true) as
select bp.*,
  case when score is null then null when score >= 80 then 'core'
       when score >= 60 then 'strong' when score >= 40 then 'moderate'
       when score >= 20 then 'light' else 'dormant' end as band
from private.buying_power bp
where (select public.app_role()) in ('viewer','operator','admin');
revoke all on public.buying_power_banded from public, anon;
grant select on public.buying_power_banded to authenticated;

create or replace function public.refresh_buying_power() returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null or public.is_staff() is not true then
    raise insufficient_privilege using message = 'Staff access required';
  end if;
  refresh materialized view private.buying_power;
end $$;
revoke execute on function public.refresh_buying_power() from public, anon;
grant execute on function public.refresh_buying_power() to authenticated;
