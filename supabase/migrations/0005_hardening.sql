-- Hardening from the Supabase security and performance advisors, applied
-- before any real data landed.

-- ---------------------------------------------------------------- who acted

-- PRD §11 requires every export, send and deletion to record who did it.
-- Default the actor to the caller so the app cannot forget, and refuse rows
-- that claim to be someone else.
alter table audit_log      alter column actor_id    set default auth.uid();
alter table campaigns      alter column created_by  set default auth.uid();
alter table import_batches alter column imported_by set default auth.uid();

-- ---------------------------------------------------------------- function access

-- Policies below are scoped to `authenticated`, so anonymous callers never
-- evaluate them and need no access to these helpers.
revoke execute on function app_role() from public, anon;
grant  execute on function app_role() to authenticated;
revoke execute on function is_staff() from public, anon;
grant  execute on function is_staff() to authenticated;

-- A trigger function is never meant to be called over the API.
revoke execute on function handle_new_user() from public, anon, authenticated;

-- ---------------------------------------------------------------- policies

-- Rebuilt so that (1) they apply to signed-in users only, and (2) the auth
-- helpers are wrapped in (select …), evaluated once per query instead of per row.
do $$
declare t text;
begin
  foreach t in array array[
    'regions','events','event_sessions','ticket_tiers','people','consent_events',
    'import_batches','orders','tickets','campaign_templates','campaigns','campaign_recipients'
  ] loop
    execute format('drop policy if exists %s_read on %I', t, t);
    execute format('drop policy if exists %s_insert on %I', t, t);
    execute format('drop policy if exists %s_update on %I', t, t);
    execute format('drop policy if exists %s_delete on %I', t, t);
    execute format('create policy %s_read on %I for select to authenticated using ((select app_role()) in (''admin'',''operator'',''viewer''))', t, t);
    execute format('create policy %s_insert on %I for insert to authenticated with check ((select is_staff()))', t, t);
    execute format('create policy %s_update on %I for update to authenticated using ((select is_staff())) with check ((select is_staff()))', t, t);
    execute format('create policy %s_delete on %I for delete to authenticated using ((select app_role()) = ''admin'')', t, t);
  end loop;
end $$;

-- Consent stays an immutable record: insert only.
drop policy if exists consent_events_update on consent_events;
drop policy if exists consent_events_delete on consent_events;

-- profiles: one policy per action, so SELECT is not checked twice.
drop policy if exists profiles_self_read    on profiles;
drop policy if exists profiles_admin_write  on profiles;
create policy profiles_read   on profiles for select to authenticated
  using (id = (select auth.uid()) or (select app_role()) = 'admin');
create policy profiles_insert on profiles for insert to authenticated
  with check ((select app_role()) = 'admin');
create policy profiles_update on profiles for update to authenticated
  using ((select app_role()) = 'admin') with check ((select app_role()) = 'admin');
create policy profiles_delete on profiles for delete to authenticated
  using ((select app_role()) = 'admin');

-- saved_views: same split.
drop policy if exists saved_views_read  on saved_views;
drop policy if exists saved_views_write on saved_views;
create policy saved_views_read   on saved_views for select to authenticated
  using ((select app_role()) in ('admin','operator','viewer'));
create policy saved_views_insert on saved_views for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy saved_views_update on saved_views for update to authenticated
  using (owner_id = (select auth.uid()) or (select app_role()) = 'admin')
  with check (owner_id = (select auth.uid()) or (select app_role()) = 'admin');
create policy saved_views_delete on saved_views for delete to authenticated
  using (owner_id = (select auth.uid()) or (select app_role()) = 'admin');

-- audit_log: append-only, admin-readable, and you can only log as yourself.
drop policy if exists audit_insert on audit_log;
drop policy if exists audit_read   on audit_log;
create policy audit_insert on audit_log for insert to authenticated
  with check (actor_id = (select auth.uid()));
create policy audit_read   on audit_log for select to authenticated
  using ((select app_role()) = 'admin');

-- ---------------------------------------------------------------- foreign-key indexes

-- The person_id ones matter most: a UU PDP erasure cascades through them.
create index if not exists campaign_recipients_person on campaign_recipients (person_id);
create index if not exists consent_events_person      on consent_events (person_id);
create index if not exists consent_events_event       on consent_events (event_id);
create index if not exists tickets_tier               on tickets (tier_id);
create index if not exists tickets_session            on tickets (session_id);
create index if not exists orders_import_batch        on orders (import_batch_id);
create index if not exists people_province            on people (province_code);
create index if not exists people_regency             on people (regency_code);
create index if not exists import_batches_event       on import_batches (event_id);
create index if not exists import_batches_imported_by on import_batches (imported_by);
create index if not exists campaigns_template         on campaigns (template_id);
create index if not exists campaigns_created_by       on campaigns (created_by);
create index if not exists audit_log_actor            on audit_log (actor_id);
create index if not exists saved_views_owner          on saved_views (owner_id);
create index if not exists regions_parent             on regions (parent_code);
