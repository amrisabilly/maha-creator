-- RLS on every table (PRD §11). Nothing is reachable without an authenticated role.

do $$
declare t text;
begin
  foreach t in array array[
    'profiles','regions','events','event_sessions','ticket_tiers','people',
    'consent_events','import_batches','orders','tickets','campaign_templates',
    'campaigns','campaign_recipients','saved_views','audit_log'
  ] loop
    execute format('alter table %I enable row level security', t);
  end loop;
end $$;

-- profiles: you see yourself; admin sees everyone and assigns roles.
create policy profiles_self_read on profiles for select using (id = auth.uid() or app_role() = 'admin');
create policy profiles_admin_write on profiles for all using (app_role() = 'admin') with check (app_role() = 'admin');

-- Read for any role, write for staff, delete for admin — across the data tables.
do $$
declare t text;
begin
  foreach t in array array[
    'regions','events','event_sessions','ticket_tiers','people','consent_events',
    'import_batches','orders','tickets','campaign_templates','campaigns','campaign_recipients'
  ] loop
    execute format('create policy %s_read on %I for select using (app_role() in (''admin'',''operator'',''viewer''))', t, t);
    execute format('create policy %s_insert on %I for insert with check (is_staff())', t, t);
    execute format('create policy %s_update on %I for update using (is_staff()) with check (is_staff())', t, t);
    execute format('create policy %s_delete on %I for delete using (app_role() = ''admin'')', t, t);
  end loop;
end $$;

-- Consent is an immutable record: insert only, never updated or deleted.
drop policy if exists consent_events_update on consent_events;
drop policy if exists consent_events_delete on consent_events;

-- Saved views are per-owner, readable by anyone who can read people.
create policy saved_views_read on saved_views for select
  using (app_role() in ('admin','operator','viewer'));
create policy saved_views_write on saved_views for all
  using (owner_id = auth.uid() or app_role() = 'admin')
  with check (owner_id = auth.uid() or app_role() = 'admin');

-- Audit log is append-only and admin-readable.
create policy audit_insert on audit_log for insert with check (auth.uid() is not null);
create policy audit_read on audit_log for select using (app_role() = 'admin');

-- New signups get a profile with the least-privileged role.
create or replace function handle_new_user() returns trigger
  language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  insert into profiles (id, email, role) values (new.id, new.email, 'viewer')
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users for each row execute function handle_new_user();
