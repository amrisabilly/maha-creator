-- Yesplis imports. Yesplis exports carry a price per ticket, the attendee's
-- own email, birthday and gender, and gate check-ins — but no NIK, and not
-- every attendee gives a phone. So: a person needs a phone or an email (not
-- necessarily a phone); "platform" is a demographics source (entered by the
-- attendee at checkout — NIK still wins, a manual fix still wins over both);
-- tickets record check-in; and the import takes tier prices from the file
-- where none is set. Artatix imports behave exactly as before (their plans
-- have no key, buyer_key or prices, which fall back to the phone and null).
alter table public.people alter column phone_e164 drop not null;
alter table public.people add constraint people_reachable_identity
  check (phone_e164 is not null or nullif(trim(email), '') is not null);
alter table public.people drop constraint people_demographics_source_check;
alter table public.people add constraint people_demographics_source_check
  check (demographics_source in ('nik','manual','undecodable','platform'));
alter table public.tickets add column checked_in_at timestamptz;

-- Search must not break for a person without a phone (null || text is null).
create or replace function public.audience_conditions(filters jsonb default '{}')
returns table (p public.people_directory, type_ids text[], c_q boolean, c_age boolean, c_gender boolean, c_prov boolean,
  c_band boolean, c_brand boolean, c_exbrand boolean, c_event boolean, c_exevent boolean,
  c_seg boolean, c_reach boolean, c_type boolean, c_extype boolean)
language sql stable security invoker set search_path = public, pg_temp as $$
with f as (
  select lower(coalesce(trim(filters->>'q'),'')) as q,
    public.filter_values(filters->'ageBands') as ages, public.filter_values(filters->'genders') as genders,
    public.filter_values(filters->'provinces') as provinces, public.filter_values(filters->'bands') as bands,
    public.filter_values(filters->'brands') as brands, public.filter_values(filters->'excludeBrands') as ex_brands,
    public.filter_values(filters->'events') as events, public.filter_values(filters->'excludeEvents') as ex_events,
    public.filter_values(filters->'segments') as segments, coalesce(filters->>'reachable','') as reach,
    public.filter_values(filters->'types') as types, public.filter_values(filters->'excludeTypes') as ex_types
),
d as (
  select p, coalesce((select array_agg(distinct ct.type_id::text) from public.category_types ct
                      where ct.category_key = any(p.brands)), '{}'::text[]) as type_ids
  from public.people_directory p
)
select d.p, d.type_ids,
  (f.q = '' or position(f.q in lower((d.p).full_name||' '||coalesce((d.p).email,'')||' '||coalesce((d.p).phone_e164,''))) > 0),
  (cardinality(f.ages) = 0 or (d.p).age_band = any(f.ages)),
  (cardinality(f.genders) = 0 or (d.p).gender = any(f.genders)),
  (cardinality(f.provinces) = 0 or (d.p).province_code = any(f.provinces)),
  (cardinality(f.bands) = 0 or (d.p).band = any(f.bands)),
  (cardinality(f.brands) = 0 or (d.p).brands && f.brands),
  not ((d.p).brands && f.ex_brands),
  (cardinality(f.events) = 0 or (d.p).event_ids && f.events),
  not ((d.p).event_ids && f.ex_events),
  not exists (select 1 from unnest(f.segments) sg where coalesce((d.p).segments->>sg,'false') <> 'true'),
  ((f.reach <> 'wa' or (d.p).phone_e164 is not null) and (f.reach <> 'email' or (d.p).email is not null)),
  (cardinality(f.types) = 0 or d.type_ids && f.types),
  not (d.type_ids && f.ex_types)
from d cross join f
$$;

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
  for incoming in
    select p.*, coalesce(p.key,p.phone_e164) as k, (purchase_times->>coalesce(p.key,p.phone_e164))::timestamptz as purchase_time
    from jsonb_to_recordset(plan->'people') as p(key text,phone_e164 text,email text,full_name text,
      dob date,gender text,province_code text,regency_code text,nik_hash text,demographics_source text,needs_review boolean)
    order by purchase_time asc nulls first, coalesce(p.key,p.phone_e164)
  loop
    row_at := incoming.purchase_time;
    -- Same NIK, else same phone, else (no phone in the file) same email.
    select p.* into target from public.people p
      where (incoming.nik_hash is not null and p.nik_hash = incoming.nik_hash)
        or (incoming.phone_e164 is not null and p.phone_e164 = incoming.phone_e164)
        or (incoming.phone_e164 is null and nullif(incoming.email,'') is not null and lower(p.email) = lower(incoming.email))
        or p.id = (person_ids->>incoming.k)::uuid
      order by (p.nik_hash = incoming.nik_hash) desc nulls last,
        (p.phone_e164 = incoming.phone_e164) desc nulls last, p.id limit 1 for update;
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
    person_ids := person_ids || jsonb_build_object(incoming.k,target.id);
    latest_times := latest_times || jsonb_build_object(target.id::text,
      greatest(row_at,(latest_times->>target.id::text)::timestamptz));
  end loop;

  if exists (select 1 from jsonb_to_recordset(plan->'orders') as i(artatix_order_id text,phone_e164 text,buyer_key text)
    join public.orders o using (artatix_order_id) where o.person_id <> (person_ids->>coalesce(i.buyer_key,i.phone_e164))::uuid) then
    raise invalid_parameter_value using message = 'An existing order belongs to a different buyer; review the identity match';
  end if;
  -- Cancellation is terminal: importing an older active export cannot reopen
  -- a cancelled order. Existing buyer/event/time/import ownership stay intact.
  insert into public.orders (artatix_order_id,person_id,event_id,purchased_at,channel,status,import_batch_id)
  select o.artatix_order_id,(person_ids->>coalesce(o.buyer_key,o.phone_e164))::uuid,event,o.purchased_at,o.channel,o.status,batch
  from jsonb_to_recordset(plan->'orders') as o(artatix_order_id text,phone_e164 text,buyer_key text,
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
  insert into public.tickets (ticket_code,order_id,tier_id,session_id,merch_size,holder_person_id,checked_in_at)
  select t.ticket_code,o.id,tt.id,s.id,t.merch_size,(person_ids->>coalesce(t.holder_key,t.holder_phone))::uuid,t.checked_in_at
  from jsonb_to_recordset(plan->'tickets') as t(ticket_code text,artatix_order_id text,
    tier_raw_label text,session_name text,merch_size text,holder_phone text,holder_key text,checked_in_at timestamptz)
  join public.orders o on o.artatix_order_id = t.artatix_order_id
  left join public.ticket_tiers tt on tt.event_id = event and tt.raw_label = t.tier_raw_label
  left join public.event_sessions s on s.event_id = event and s.name = t.session_name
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
