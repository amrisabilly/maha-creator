-- apply_import_plan, fast enough for a 9,000-person Yesplis list inside the
-- 8 s request limit: new people saved in one statement, indexed per-column
-- identity lookups instead of one OR query, and temp tables instead of
-- ever-growing jsonb maps. Matching rules are unchanged from
-- 20261006210000_yesplis_import.
create or replace function public.apply_import_plan(plan jsonb, options jsonb) returns jsonb
language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  batch uuid; event uuid; incoming record; target public.people%rowtype;
  holder uuid; row_at timestamptz; latest_at timestamptz; conflict boolean;
  newer boolean; take_demographics boolean; new_count int := 0; matched_count int := 0;
  purchase_times jsonb;
begin
  -- Who each plan key became, and each person's latest purchase so far. Temp
  -- tables, not jsonb: growing a jsonb object copies it whole every row, which
  -- made a 9,000-person import quadratic and blew the 8 s request limit.
  create temporary table if not exists import_people (k text primary key, id uuid not null) on commit drop;
  create temporary table if not exists import_latest (id uuid primary key, at timestamptz) on commit drop;
  truncate import_people, import_latest;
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
  -- A platform that exports prices (Yesplis) prices the tier; a price someone
  -- already entered is never overwritten.
  insert into public.ticket_tiers (event_id, raw_label, display_name, price_idr)
  select event, t.raw_label, t.display_name, t.price_idr
  from jsonb_to_recordset(plan->'tiers') as t(raw_label text, display_name text, price_idr bigint)
  on conflict (event_id,raw_label) do update set price_idr = excluded.price_idr
    where public.ticket_tiers.price_idr is null and excluded.price_idr is not null;
  insert into public.event_sessions (event_id,name)
  select event, name from (
    select jsonb_array_elements_text(plan->'sessions') as name
    union select options->>'sessionName'
    union select t.session_name from jsonb_to_recordset(plan->'tickets') as t(session_name text)
  ) names where name is not null and name <> ''
  on conflict (event_id,name) do nothing;

  -- People are keyed by `key` (the phone for Artatix; the phone or, failing
  -- that, the email for Yesplis), and orders point at their buyer's key.
  select jsonb_object_agg(k,purchase_time) into purchase_times from (
    select coalesce(buyer_key,phone_e164) as k,max(purchased_at) as purchase_time from jsonb_to_recordset(plan->'orders')
      as o(phone_e164 text,buyer_key text,purchased_at timestamptz) group by 1
  ) purchases;
  -- Everyone in the plan, with their key and latest purchase.
  create temporary table if not exists import_plan_people (
    k text, phone_e164 text, email text, full_name text, dob date, gender text, province_code text,
    regency_code text, nik_hash text, demographics_source text, needs_review boolean, purchase_time timestamptz
  ) on commit drop;
  truncate import_plan_people;
  insert into import_plan_people
  select coalesce(p.key,p.phone_e164), p.phone_e164, p.email, p.full_name, p.dob, p.gender, p.province_code,
    p.regency_code, p.nik_hash, p.demographics_source, p.needs_review,
    (purchase_times->>coalesce(p.key,p.phone_e164))::timestamptz
  from jsonb_to_recordset(plan->'people') as p(key text,phone_e164 text,email text,full_name text,
    dob date,gender text,province_code text,regency_code text,nik_hash text,demographics_source text,needs_review boolean);
  create index if not exists import_plan_people_k on import_plan_people (k);
  create index if not exists import_plan_people_email on import_plan_people (lower(email));
  create index if not exists import_plan_people_nik on import_plan_people (nik_hash);
  analyze import_plan_people;

  -- New people in one statement: nobody to match (no existing person with the
  -- NIK, phone or — without a phone — email) and nobody else in the file who
  -- could be the same person. A first import is nearly all of these; saving
  -- them one by one took ~12 s for 9,000 people, past the 8 s request limit.
  -- Everyone else still goes through the row-by-row matching below.
  with fresh as (
    select n.* from import_plan_people n
    where not exists (select 1 from public.people x where n.nik_hash is not null and x.nik_hash = n.nik_hash)
      and (n.phone_e164 is null or not exists (select 1 from public.people x where x.phone_e164 = n.phone_e164))
      and (n.phone_e164 is not null or nullif(n.email,'') is null
           or not exists (select 1 from public.people x where lower(x.email) = lower(n.email)))
      and (n.nik_hash is null or not exists (select 1 from import_plan_people o where o.k <> n.k and o.nik_hash = n.nik_hash))
      and (n.phone_e164 is not null
           or not exists (select 1 from import_plan_people o where o.k <> n.k and lower(o.email) = lower(n.email)))
  ), added as (
    insert into public.people (phone_e164,email,full_name,dob,gender,province_code,regency_code,
      nik_hash,demographics_source,needs_review,created_batch_id)
    select phone_e164,email,full_name,dob,gender,province_code,regency_code,nik_hash,demographics_source,
      coalesce(needs_review,false),batch from fresh
    returning id, phone_e164, lower(email) as email
  )
  -- Two equality joins (phone; email for the phone-less) rather than one OR,
  -- which would compare every new person with every other.
  insert into import_people
  select f.k, a.id from fresh f join added a on a.phone_e164 = f.phone_e164
  union all
  select f.k, a.id from fresh f join added a on a.email = lower(f.email)
    where f.phone_e164 is null and a.phone_e164 is null;
  get diagnostics new_count = row_count;
  insert into import_latest select ip.id, n.purchase_time from import_people ip join import_plan_people n on n.k = ip.k
    on conflict (id) do update set at = greatest(import_latest.at, excluded.at);

  -- Existing people, matched in bulk the same way the loop matches them (NIK,
  -- else phone, else — without a phone — email) and updated in one statement
  -- when exactly one row of the file maps to them. A re-import or a returning
  -- crowd otherwise goes row by row: ~28 s for 9,000 people. Several rows for
  -- one person, or rows that only match another row of the file, still take
  -- the loop, which applies them oldest purchase first.
  create temporary table if not exists import_match (k text primary key, id uuid not null) on commit drop;
  truncate import_match;
  insert into import_match select n.k, x.id from import_plan_people n join public.people x on x.nik_hash = n.nik_hash
    where n.nik_hash is not null and not exists (select 1 from import_people ip where ip.k = n.k) on conflict do nothing;
  insert into import_match select n.k, x.id from import_plan_people n join public.people x on x.phone_e164 = n.phone_e164
    where n.phone_e164 is not null and not exists (select 1 from import_people ip where ip.k = n.k) on conflict do nothing;
  insert into import_match select distinct on (n.k) n.k, x.id from import_plan_people n
    join public.people x on lower(x.email) = lower(n.email)
    where n.phone_e164 is null and nullif(n.email,'') is not null and not exists (select 1 from import_people ip where ip.k = n.k)
    order by n.k, x.id on conflict do nothing;
  delete from import_match m where exists (select 1 from import_match o where o.id = m.id and o.k <> m.k);

  with src as (
    select n.*, m.id as tid,
      (select max(purchased_at) from public.orders o where o.person_id = m.id) as latest_at,
      (select h.id from public.people h where n.phone_e164 is not null and h.phone_e164 = n.phone_e164) as holder
    from import_match m join import_plan_people n on n.k = m.k
  ), upd as (
    update public.people t set
      nik_hash = case when c.conflict then t.nik_hash else coalesce(t.nik_hash, c.nik_hash) end,
      dob = case when not c.conflict and c.take then c.dob else t.dob end,
      gender = case when not c.conflict and c.take then c.gender else t.gender end,
      province_code = case when not c.conflict and c.take then c.province_code else t.province_code end,
      regency_code = case when not c.conflict and c.take then c.regency_code else t.regency_code end,
      demographics_source = case when not c.conflict and c.take then c.demographics_source else t.demographics_source end,
      full_name = case when not c.conflict and c.newer and nullif(c.full_name,'') is not null then c.full_name else t.full_name end,
      email = case when c.conflict then t.email when c.newer then coalesce(nullif(c.email,''), t.email)
        else coalesce(t.email, nullif(c.email,'')) end,
      phone_e164 = case when not c.conflict and c.phone_e164 is not null and (c.newer or t.phone_e164 is null)
        and (c.holder is null or c.holder = t.id) then c.phone_e164 else t.phone_e164 end,
      needs_review = case when c.conflict then true else t.needs_review or coalesce(c.needs_review,false) end,
      last_seen_at = now()
    from (
      select s.*, p.nik_hash as old_nik, p.demographics_source as old_source,
        coalesce(s.purchase_time >= s.latest_at, s.latest_at is null) as newer,
        (s.nik_hash is not null and p.nik_hash is not null and s.nik_hash <> p.nik_hash) as conflict,
        (p.demographics_source is distinct from 'manual' and p.demographics_source is distinct from 'nik'
          and (s.demographics_source = 'nik'
            or (s.demographics_source = 'platform' and p.demographics_source is distinct from 'platform'))) as take
      from src s join public.people p on p.id = s.tid
    ) c
    where t.id = c.tid
    returning c.k, t.id, c.purchase_time
  ), recorded as (
    insert into import_people select k, id from upd returning id
  )
  insert into import_latest select id, purchase_time from upd
    on conflict (id) do update set at = greatest(import_latest.at, excluded.at);
  matched_count := (select count(*) from import_match m where exists (select 1 from import_people ip where ip.k = m.k));

  for incoming in
    select * from import_plan_people n
    where not exists (select 1 from import_people ip where ip.k = n.k)
    order by n.purchase_time asc nulls first, n.k
  loop
    row_at := incoming.purchase_time;
    -- Same NIK, else same phone, else (no phone in the file) same email, else
    -- whoever this key already became in this file. One indexed lookup each,
    -- in that order — an OR across columns can't use an index.
    target := null;
    if incoming.nik_hash is not null then
      select * into target from public.people where nik_hash = incoming.nik_hash for update;
    end if;
    if target.id is null and incoming.phone_e164 is not null then
      select * into target from public.people where phone_e164 = incoming.phone_e164 for update;
    end if;
    if target.id is null and incoming.phone_e164 is null and nullif(incoming.email,'') is not null then
      select * into target from public.people where lower(email) = lower(incoming.email) order by id limit 1 for update;
    end if;
    if target.id is null then
      select p.* into target from public.people p join import_people ip on ip.id = p.id where ip.k = incoming.k for update of p;
    end if;
    if target.id is null then
      insert into public.people (phone_e164,email,full_name,dob,gender,province_code,regency_code,
        nik_hash,demographics_source,needs_review,created_batch_id)
      values (incoming.phone_e164,incoming.email,incoming.full_name,incoming.dob,incoming.gender,
        incoming.province_code,incoming.regency_code,incoming.nik_hash,incoming.demographics_source,
        coalesce(incoming.needs_review,false),batch) returning * into target;
      new_count := new_count + 1;
    else
      matched_count := matched_count + 1;
      select max(purchased_at) into latest_at from public.orders where person_id = target.id;
      latest_at := greatest(latest_at, (select at from import_latest where id = target.id));
      newer := coalesce(row_at >= latest_at, latest_at is null);
      holder := null;
      if incoming.phone_e164 is not null then
        select id into holder from public.people where phone_e164 = incoming.phone_e164;
      end if;
      conflict := incoming.nik_hash is not null and target.nik_hash is not null
        and incoming.nik_hash <> target.nik_hash;
      -- NIK beats platform-entered data; neither overrides a manual correction.
      take_demographics := target.demographics_source is distinct from 'manual'
        and target.demographics_source is distinct from 'nik'
        and (incoming.demographics_source = 'nik'
          or (incoming.demographics_source = 'platform' and target.demographics_source is distinct from 'platform'));
      if conflict then
        update public.people set needs_review = true, last_seen_at = now() where id = target.id;
      else
        update public.people set
          nik_hash = coalesce(target.nik_hash,incoming.nik_hash),
          dob = case when take_demographics then incoming.dob else target.dob end,
          gender = case when take_demographics then incoming.gender else target.gender end,
          province_code = case when take_demographics then incoming.province_code else target.province_code end,
          regency_code = case when take_demographics then incoming.regency_code else target.regency_code end,
          demographics_source = case when take_demographics then incoming.demographics_source else target.demographics_source end,
          full_name = case when newer and nullif(incoming.full_name,'') is not null then incoming.full_name else target.full_name end,
          email = case when newer then coalesce(nullif(incoming.email,''),target.email)
            else coalesce(target.email,nullif(incoming.email,'')) end,
          phone_e164 = case when incoming.phone_e164 is not null and (newer or target.phone_e164 is null)
            and (holder is null or holder = target.id) then incoming.phone_e164 else target.phone_e164 end,
          needs_review = target.needs_review or coalesce(incoming.needs_review,false), last_seen_at = now()
        where id = target.id returning * into target;
      end if;
    end if;
    insert into import_people values (incoming.k, target.id) on conflict (k) do update set id = excluded.id;
    insert into import_latest values (target.id, row_at)
      on conflict (id) do update set at = greatest(import_latest.at, excluded.at);
  end loop;

  if exists (select 1 from jsonb_to_recordset(plan->'orders') as i(artatix_order_id text,phone_e164 text,buyer_key text)
    join public.orders o using (artatix_order_id)
    join import_people ip on ip.k = coalesce(i.buyer_key,i.phone_e164) where o.person_id <> ip.id) then
    raise invalid_parameter_value using message = 'An existing order belongs to a different buyer; review the identity match';
  end if;
  -- Cancellation is terminal: importing an older active export cannot reopen
  -- a cancelled order. Existing buyer/event/time/import ownership stay intact.
  insert into public.orders (artatix_order_id,person_id,event_id,purchased_at,channel,status,import_batch_id)
  select o.artatix_order_id,ip.id,event,o.purchased_at,o.channel,o.status,batch
  from jsonb_to_recordset(plan->'orders') as o(artatix_order_id text,phone_e164 text,buyer_key text,
    purchased_at timestamptz,channel text,status text)
  left join import_people ip on ip.k = coalesce(o.buyer_key,o.phone_e164)
  on conflict (artatix_order_id) do update set status =
    case when orders.status = 'batal' or excluded.status = 'batal' then 'batal' else 'aktif' end;
  if exists (select 1 from jsonb_to_recordset(plan->'tickets') as i(ticket_code text,artatix_order_id text)
    join public.tickets t using (ticket_code) join public.orders o on o.id = t.order_id
    where o.artatix_order_id <> i.artatix_order_id) then
    raise invalid_parameter_value using message = 'A ticket code in this file belongs to another order';
  end if;
  -- holder: whoever the ticket row names, which on a group order is often a
  -- companion rather than the buyer. Re-importing fills it in for old tickets.
  insert into public.tickets (ticket_code,order_id,tier_id,session_id,merch_size,holder_person_id,checked_in_at)
  select t.ticket_code,o.id,tt.id,s.id,t.merch_size,hp.id,t.checked_in_at
  from jsonb_to_recordset(plan->'tickets') as t(ticket_code text,artatix_order_id text,
    tier_raw_label text,session_name text,merch_size text,holder_phone text,holder_key text,checked_in_at timestamptz)
  join public.orders o on o.artatix_order_id = t.artatix_order_id
  left join public.ticket_tiers tt on tt.event_id = event and tt.raw_label = t.tier_raw_label
  left join public.event_sessions s on s.event_id = event and s.name = t.session_name
  left join import_people hp on hp.k = coalesce(t.holder_key,t.holder_phone)
  on conflict (ticket_code) do update
    set holder_person_id = coalesce(public.tickets.holder_person_id, excluded.holder_person_id),
        checked_in_at = coalesce(public.tickets.checked_in_at, excluded.checked_in_at);
  update public.import_batches set status = 'complete', new_people = new_count, matched_people = matched_count
    where id = batch;
  insert into public.audit_log (action, detail, row_count) values
    ('import_complete',jsonb_build_object('batch_id',batch,'event_id',event),(plan->'stats'->>'rows_imported')::int);
  perform public.refresh_buying_power();
  return jsonb_build_object('batchId',batch,'newPeople',new_count,'matchedPeople',matched_count,'stats',plan->'stats');
end $$;
revoke execute on function public.apply_import_plan(jsonb,jsonb) from public, anon;
grant execute on function public.apply_import_plan(jsonb,jsonb) to authenticated;
