-- An Artatix order has one row per ticket, each naming that ticket's holder.
-- Only the order was linked to a person, so companions on a group order were
-- created as people with no event at all — 99 of them across COS 24 and 25 —
-- and were missing from every event audience. Tickets now record their
-- holder, an event's audience includes them, and re-importing an export fills
-- the link in for tickets imported before this change.
alter table public.tickets add column holder_person_id uuid references public.people(id) on delete set null;
create index tickets_holder on public.tickets (holder_person_id);

-- Same columns as before; event_ids now also counts events the person holds a
-- ticket for on someone else's active order.
create or replace view public.people_directory with (security_invoker = true) as
select p.id,p.full_name,p.phone_e164,p.email,p.dob,p.gender,p.province_code,p.province_name,
  p.regency_code,p.regency_name,p.demographics_source,p.wa_opt_in,p.email_opt_in,p.needs_review,
  p.age,p.age_band,p.last_seen_at,
  coalesce(st.order_count,0) as order_count,coalesce(st.event_count,0) as event_count,
  coalesce(st.brand_count,0) as brand_count,coalesce(st.brands,'{}'::text[]) as brands,
  coalesce((select array_agg(distinct ev) from (
      select o.event_id::text as ev from public.orders o where o.person_id=p.id and o.status='aktif'
      union
      select o.event_id::text from public.tickets t join public.orders o on o.id=t.order_id
      where t.holder_person_id=p.id and o.status='aktif') held),'{}'::text[]) as event_ids,
  st.first_order_at,st.last_order_at,st.avg_price_idr,coalesce(st.total_price_idr,0) as total_price_idr,
  st.median_lead_days,bp.score,bp.band,
  jsonb_build_object('monetary_pct',bp.monetary_pct,'tier_pct',coalesce(bp.tier_pct,0),
    'frequency_pct',coalesce(bp.frequency_pct,0),'recency_decay',coalesce(bp.recency_decay,0),
    'lead_pct',coalesce(bp.lead_pct,0)) as components,
  coalesce(to_jsonb(s)-'person_id'-'brands','{}'::jsonb) as segments,
  (select tt.display_name from public.orders o join public.tickets t on t.order_id=o.id
    join public.ticket_tiers tt on tt.id=t.tier_id where o.person_id=p.id and o.status='aktif'
    order by o.purchased_at desc,o.id,tt.rank desc nulls last,t.ticket_code limit 1) as latest_tier_name
from public.people_enriched p left join public.person_stats st on st.person_id=p.id
left join public.person_segments s on s.person_id=p.id
left join public.buying_power_banded bp on bp.person_id=p.id;

create or replace function public.apply_import_plan(plan jsonb, options jsonb) returns jsonb
language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  batch uuid; event uuid; incoming record; target public.people%rowtype;
  holder uuid; row_at timestamptz; latest_at timestamptz; conflict boolean;
  newer boolean; take_demographics boolean; new_count int := 0; matched_count int := 0;
  person_ids jsonb := '{}'::jsonb; latest_times jsonb := '{}'::jsonb; purchase_times jsonb;
begin
  if auth.uid() is null or public.is_staff() is not true then
    raise insufficient_privilege using message = 'Staff access required';
  end if;
  if coalesce(jsonb_typeof(plan->'people'),'') <> 'array' or coalesce(jsonb_typeof(plan->'orders'),'') <> 'array'
    or coalesce(jsonb_typeof(plan->'tickets'),'') <> 'array'
    or coalesce(jsonb_typeof(plan->'tiers'),'') <> 'array' or coalesce(jsonb_typeof(plan->'sessions'),'') <> 'array'
    or jsonb_array_length(plan->'tickets') > 20000 then
    raise invalid_parameter_value using message = 'Invalid import plan or row limit exceeded';
  end if;
  event := (options->>'eventId')::uuid;
  perform pg_advisory_xact_lock(hashtextextended('maha-crm-import-mutation', 0));
  perform 1 from public.events where id = event for key share;
  if not found then raise invalid_parameter_value using message = 'Pick an existing event'; end if;
  if exists (select 1 from jsonb_to_recordset(plan->'orders') as incoming_order(artatix_order_id text)
    join public.orders o using (artatix_order_id) where o.event_id <> event) then
    raise invalid_parameter_value using message = 'An order in this file belongs to another event';
  end if;
  insert into public.import_batches (filename, event_id, session_name, export_channel, export_status,
    rows_total, rows_imported, rows_skipped, rows_failed, nik_decoded, errors, imported_by, status)
  values (options->>'filename', event, options->>'sessionName', options->>'exportChannel', options->>'exportStatus',
    (plan->'stats'->>'rows_total')::int, (plan->'stats'->>'rows_imported')::int,
    (plan->'stats'->>'rows_skipped')::int, (plan->'stats'->>'rows_failed')::int,
    (plan->'stats'->>'nik_decoded')::int,
    coalesce(plan->'errors','[]'::jsonb) || coalesce(plan->'demographics_failures','[]'::jsonb), auth.uid(), 'importing')
  returning id into batch;
  insert into public.ticket_tiers (event_id, raw_label, display_name)
  select event, t.raw_label, t.display_name
  from jsonb_to_recordset(plan->'tiers') as t(raw_label text, display_name text)
  on conflict (event_id,raw_label) do nothing;
  insert into public.event_sessions (event_id,name)
  select event, name from (
    select jsonb_array_elements_text(plan->'sessions') as name
    union select options->>'sessionName'
    union select t.session_name from jsonb_to_recordset(plan->'tickets') as t(session_name text)
  ) names where name is not null and name <> ''
  on conflict (event_id,name) do nothing;

  select jsonb_object_agg(phone_e164,purchase_time) into purchase_times from (
    select phone_e164,max(purchased_at) as purchase_time from jsonb_to_recordset(plan->'orders')
      as o(phone_e164 text,purchased_at timestamptz) group by phone_e164
  ) purchases;
  for incoming in
    select p.*, (purchase_times->>p.phone_e164)::timestamptz as purchase_time
    from jsonb_to_recordset(plan->'people') as p(phone_e164 text,email text,full_name text,
      dob date,gender text,province_code text,regency_code text,nik_hash text,demographics_source text,needs_review boolean)
    order by purchase_time asc nulls first, p.phone_e164
  loop
    row_at := incoming.purchase_time;
    select p.* into target from public.people p
      where (incoming.nik_hash is not null and p.nik_hash = incoming.nik_hash)
        or p.phone_e164 = incoming.phone_e164 or p.id = (person_ids->>incoming.phone_e164)::uuid
      order by (p.nik_hash = incoming.nik_hash) desc nulls last,
        (p.phone_e164 = incoming.phone_e164) desc, p.id limit 1 for update;
    if not found then
      insert into public.people (phone_e164,email,full_name,dob,gender,province_code,regency_code,
        nik_hash,demographics_source,needs_review,created_batch_id)
      values (incoming.phone_e164,incoming.email,incoming.full_name,incoming.dob,incoming.gender,
        incoming.province_code,incoming.regency_code,incoming.nik_hash,incoming.demographics_source,
        coalesce(incoming.needs_review,false),batch) returning * into target;
      new_count := new_count + 1;
    else
      matched_count := matched_count + 1;
      select max(purchased_at) into latest_at from public.orders where person_id = target.id;
      latest_at := greatest(latest_at, (latest_times->>target.id::text)::timestamptz);
      newer := coalesce(row_at >= latest_at, latest_at is null);
      select id into holder from public.people where phone_e164 = incoming.phone_e164;
      conflict := incoming.nik_hash is not null and target.nik_hash is not null
        and incoming.nik_hash <> target.nik_hash;
      take_demographics := target.demographics_source is distinct from 'manual'
        and target.demographics_source is distinct from 'nik' and incoming.demographics_source = 'nik';
      if conflict then
        update public.people set needs_review = true, last_seen_at = now() where id = target.id;
      else
        update public.people set
          nik_hash = coalesce(target.nik_hash,incoming.nik_hash),
          dob = case when take_demographics then incoming.dob else target.dob end,
          gender = case when take_demographics then incoming.gender else target.gender end,
          province_code = case when take_demographics then incoming.province_code else target.province_code end,
          regency_code = case when take_demographics then incoming.regency_code else target.regency_code end,
          demographics_source = case when take_demographics then 'nik' else target.demographics_source end,
          full_name = case when newer and nullif(incoming.full_name,'') is not null then incoming.full_name else target.full_name end,
          email = case when newer then coalesce(nullif(incoming.email,''),target.email)
            else coalesce(target.email,nullif(incoming.email,'')) end,
          phone_e164 = case when newer and (holder is null or holder = target.id) then incoming.phone_e164 else target.phone_e164 end,
          needs_review = target.needs_review or coalesce(incoming.needs_review,false), last_seen_at = now()
        where id = target.id returning * into target;
      end if;
    end if;
    person_ids := person_ids || jsonb_build_object(incoming.phone_e164,target.id);
    latest_times := latest_times || jsonb_build_object(target.id::text,
      greatest(row_at,(latest_times->>target.id::text)::timestamptz));
  end loop;

  if exists (select 1 from jsonb_to_recordset(plan->'orders') as i(artatix_order_id text,phone_e164 text)
    join public.orders o using (artatix_order_id) where o.person_id <> (person_ids->>i.phone_e164)::uuid) then
    raise invalid_parameter_value using message = 'An existing order belongs to a different buyer; review the identity match';
  end if;
  -- Cancellation is terminal: importing an older active export cannot reopen
  -- a cancelled order. Existing buyer/event/time/import ownership stay intact.
  insert into public.orders (artatix_order_id,person_id,event_id,purchased_at,channel,status,import_batch_id)
  select o.artatix_order_id,(person_ids->>o.phone_e164)::uuid,event,o.purchased_at,o.channel,o.status,batch
  from jsonb_to_recordset(plan->'orders') as o(artatix_order_id text,phone_e164 text,
    purchased_at timestamptz,channel text,status text)
  on conflict (artatix_order_id) do update set status =
    case when orders.status = 'batal' or excluded.status = 'batal' then 'batal' else 'aktif' end;
  if exists (select 1 from jsonb_to_recordset(plan->'tickets') as i(ticket_code text,artatix_order_id text)
    join public.tickets t using (ticket_code) join public.orders o on o.id = t.order_id
    where o.artatix_order_id <> i.artatix_order_id) then
    raise invalid_parameter_value using message = 'A ticket code in this file belongs to another order';
  end if;
  -- holder: whoever the ticket row names, which on a group order is often a
  -- companion rather than the buyer. Re-importing fills it in for old tickets.
  insert into public.tickets (ticket_code,order_id,tier_id,session_id,merch_size,holder_person_id)
  select t.ticket_code,o.id,tt.id,s.id,t.merch_size,(person_ids->>t.holder_phone)::uuid
  from jsonb_to_recordset(plan->'tickets') as t(ticket_code text,artatix_order_id text,
    tier_raw_label text,session_name text,merch_size text,holder_phone text)
  join public.orders o on o.artatix_order_id = t.artatix_order_id
  left join public.ticket_tiers tt on tt.event_id = event and tt.raw_label = t.tier_raw_label
  left join public.event_sessions s on s.event_id = event and s.name = t.session_name
  on conflict (ticket_code) do update
    set holder_person_id = coalesce(public.tickets.holder_person_id, excluded.holder_person_id);
  update public.import_batches set status = 'complete', new_people = new_count, matched_people = matched_count
    where id = batch;
  insert into public.audit_log (action, detail, row_count) values
    ('import_complete',jsonb_build_object('batch_id',batch,'event_id',event),(plan->'stats'->>'rows_imported')::int);
  perform public.refresh_buying_power();
  return jsonb_build_object('batchId',batch,'newPeople',new_count,'matchedPeople',matched_count,'stats',plan->'stats');
end $$;
revoke execute on function public.apply_import_plan(jsonb,jsonb) from public, anon;
grant execute on function public.apply_import_plan(jsonb,jsonb) to authenticated;
