-- Events pick their category and city from managed lists instead of free
-- text, so a typo can't split one brand or city into two ("canaval of
-- scream", "yogyakarta"). A category keeps a stable key and an editable label;
-- a city's name is its key, and renaming it updates every event (on update
-- cascade). Either can be deleted only while no event uses it.

-- Multi-day events (COS 25 ran Fri–Sat): last day, optional.
alter table public.events add column end_date date;
alter table public.events add constraint events_end_after_start
  check (end_date is null or end_date >= event_date);
-- The same name twice in a category is a duplicate whatever its case.
create unique index events_brand_name_ci on public.events (brand, lower(name));

create table public.event_categories (
  key        text primary key check (key ~ '^[a-z0-9]+(_[a-z0-9]+)*$'),
  label      text not null check (length(trim(label)) between 1 and 60),
  created_at timestamptz not null default now()
);
create unique index event_categories_label_ci on public.event_categories (lower(label));

insert into public.event_categories (key, label) values
  ('carnaval_of_screams', 'Carnaval of Screams'),
  ('get_real', 'Get Real'),
  ('combat_series', 'Combat series')
on conflict do nothing;
insert into public.event_categories (key, label)
select distinct e.brand, initcap(replace(e.brand, '_', ' ')) from public.events e
on conflict do nothing;
alter table public.events add constraint events_brand_category
  foreign key (brand) references public.event_categories (key) on update cascade;

create table public.event_cities (
  name       text primary key check (length(trim(name)) between 1 and 60 and name = trim(name)),
  created_at timestamptz not null default now()
);
create unique index event_cities_name_ci on public.event_cities (lower(name));

insert into public.event_cities (name)
select distinct trim(city) from public.events where coalesce(trim(city), '') <> ''
on conflict do nothing;
update public.events set city = trim(city) where city <> trim(city);
update public.events set city = null where trim(city) = '';
alter table public.events add constraint events_city_listed
  foreign key (city) references public.event_cities (name) on update cascade;

-- Read: any role. Add: staff (an operator may need a new city mid-import).
-- Rename and delete: admin only — both change what existing events show.
alter table public.event_categories enable row level security;
alter table public.event_cities enable row level security;
do $$
declare t text;
begin
  foreach t in array array['event_categories', 'event_cities'] loop
    execute format('create policy %s_read on public.%I for select to authenticated using ((select public.app_role()) in (''admin'',''operator'',''viewer''))', t, t);
    execute format('create policy %s_insert on public.%I for insert to authenticated with check ((select public.is_staff()))', t, t);
    execute format('create policy %s_update on public.%I for update to authenticated using ((select public.app_role()) = ''admin'') with check ((select public.app_role()) = ''admin'')', t, t);
    execute format('create policy %s_delete on public.%I for delete to authenticated using ((select public.app_role()) = ''admin'')', t, t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;
