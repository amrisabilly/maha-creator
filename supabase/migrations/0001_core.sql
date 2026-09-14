-- Maha Creators CRM — core schema
-- PRD §5.1, with the orders/tickets split (see 'orders' comment below).

-- Supabase keeps extensions out of public, in their own schema.
create extension if not exists pgcrypto with schema extensions;
create extension if not exists pg_trgm with schema extensions;   -- fuzzy name matching

-- ---------------------------------------------------------------- roles

create table profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  email      text,
  role       text not null default 'viewer' check (role in ('admin','operator','viewer')),
  created_at timestamptz not null default now()
);

-- Bypasses RLS by design so policies can call it without recursing on profiles.
create or replace function app_role() returns text
  language sql stable security definer set search_path = public, pg_temp
as $$ select role from profiles where id = auth.uid() $$;

create or replace function is_staff() returns boolean
  language sql stable set search_path = public, pg_temp
as $$ select app_role() in ('admin','operator') $$;

-- ---------------------------------------------------------------- reference

-- Indonesian administrative regions, used to turn NIK province/regency codes
-- into names. Provinces are seeded in 0004; regencies need the BPS list.
create table regions (
  code        text primary key,          -- '34' province, '3404' regency
  name        text not null,
  level       text not null check (level in ('province','regency')),
  parent_code text references regions(code)
);

-- ---------------------------------------------------------------- events

create table events (
  id         uuid primary key default gen_random_uuid(),
  brand      text not null,              -- 'carnaval_of_screams' | 'get_real' | 'combat_series'
  name       text not null,
  edition    text,
  event_date date not null,
  city       text,
  created_at timestamptz not null default now(),
  unique (brand, name)
);

create table event_sessions (
  id           uuid primary key default gen_random_uuid(),
  event_id     uuid not null references events(id) on delete cascade,
  name         text not null,            -- 'Day 2'
  session_date date,
  unique (event_id, name)
);

create table ticket_tiers (
  id           uuid primary key default gen_random_uuid(),
  event_id     uuid not null references events(id) on delete cascade,
  raw_label    text not null,            -- 'THE SUN : Day 2', exactly as exported
  display_name text not null,            -- 'The Sun' (session suffix stripped)
  price_idr    bigint,                   -- MANUALLY MAINTAINED. Null blocks scoring (PRD §8.3).
  rank         int,                      -- 1 = cheapest
  unique (event_id, raw_label)
);

-- ---------------------------------------------------------------- people

create table people (
  id                  uuid primary key default gen_random_uuid(),
  phone_e164          text not null unique,
  email               text,
  full_name           text not null,
  dob                 date,
  gender              text check (gender in ('M','F')),
  province_code       text references regions(code),
  regency_code        text references regions(code),
  nik_hash            text unique,       -- salted sha256. NEVER the raw NIK (PRD §4).
  demographics_source text check (demographics_source in ('nik','manual','undecodable')),
  wa_opt_in           boolean not null default false,
  wa_opt_in_at        timestamptz,
  email_opt_in        boolean not null default false,
  email_opt_in_at     timestamptz,
  opt_in_source       text,
  needs_review        boolean not null default false,  -- set by email+fuzzy-name match
  first_seen_at       timestamptz not null default now(),
  last_seen_at        timestamptz not null default now()
);

-- Age is deliberately NOT stored — see people_enriched in 0003 (PRD §5.2).

create index people_name_trgm on people using gin (full_name extensions.gin_trgm_ops);
create index people_email on people (lower(email));

-- Immutable consent log (PRD §11). Current state lives on people; this is the record.
create table consent_events (
  id         uuid primary key default gen_random_uuid(),
  person_id  uuid not null references people(id) on delete cascade,
  channel    text not null check (channel in ('wa','email')),
  granted    boolean not null,
  wording    text,                       -- the exact text the person agreed to
  source     text,
  event_id   uuid references events(id),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- orders

create table import_batches (
  id             uuid primary key default gen_random_uuid(),
  filename       text not null,
  event_id       uuid references events(id),
  session_name   text,
  export_channel text,                   -- from preamble 'Transaksi : online'
  export_status  text,                   -- from preamble 'Status : Aktif'
  rows_total     int,
  rows_imported  int,
  rows_skipped   int,
  rows_failed    int,
  nik_decoded    int,
  new_people     int,
  matched_people int,
  errors         jsonb not null default '[]'::jsonb,  -- {row, reason}; never contains a NIK
  imported_by    uuid references auth.users(id),
  created_at     timestamptz not null default now()
);

-- Artatix exports one row per TICKET. A multi-ticket order therefore produces
-- several rows sharing one Order Id, so artatix_order_id cannot be unique on a
-- per-ticket row. Orders are the parent; tickets are the per-row child.
create table orders (
  id               uuid primary key default gen_random_uuid(),
  artatix_order_id text not null unique,
  person_id        uuid not null references people(id) on delete cascade,
  event_id         uuid not null references events(id),
  purchased_at     timestamptz not null,
  channel          text,                 -- 'online' | 'offline'
  status           text not null default 'aktif' check (status in ('aktif','batal')),
  imported_at      timestamptz not null default now(),
  import_batch_id  uuid references import_batches(id)
);

create index orders_person on orders (person_id);
create index orders_event on orders (event_id);

create table tickets (
  ticket_code text primary key,          -- 16-char hex; the import idempotency key
  order_id    uuid not null references orders(id) on delete cascade,
  tier_id     uuid references ticket_tiers(id),
  session_id  uuid references event_sessions(id),
  merch_size  text
);

create index tickets_order on tickets (order_id);

-- ---------------------------------------------------------------- campaigns

create table campaign_templates (
  id                uuid primary key default gen_random_uuid(),
  channel           text not null check (channel in ('wa','email')),
  name              text not null,
  category          text check (category in ('marketing','utility')),
  meta_template_id  text,
  meta_status       text,                -- 'approved' | 'pending' | 'rejected'
  language          text default 'id',
  body              text not null,       -- merge fields {{name}} {{event}} {{tier}}
  subject           text,                -- email only
  created_at        timestamptz not null default now()
);

create table campaigns (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  channel       text not null check (channel in ('wa','email')),
  template_id   uuid references campaign_templates(id),
  filter        jsonb not null default '{}'::jsonb,   -- the audience definition
  status        text not null default 'draft' check (status in ('draft','sending','sent','failed')),
  dry_run       boolean not null default true,
  recipients    int,
  est_cost_idr  bigint,
  created_by    uuid references auth.users(id),
  created_at    timestamptz not null default now(),
  sent_at       timestamptz
);

create table campaign_recipients (
  id          uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references campaigns(id) on delete cascade,
  person_id   uuid not null references people(id) on delete cascade,
  channel     text not null,
  status      text not null default 'queued',  -- queued|sent|delivered|read|failed
  provider_id text,
  error       text,
  cost_idr    bigint,
  sent_at     timestamptz,
  updated_at  timestamptz not null default now(),
  unique (campaign_id, person_id)
);

-- ---------------------------------------------------------------- ops

create table saved_views (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  filter     jsonb not null,
  owner_id   uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table audit_log (
  id         uuid primary key default gen_random_uuid(),
  actor_id   uuid references auth.users(id),
  action     text not null,              -- 'export_csv' | 'delete_person' | 'campaign_send'
  detail     jsonb not null default '{}'::jsonb,
  row_count  int,
  created_at timestamptz not null default now()
);
