-- Tier labels were always split as "tier : session", so COS 25's
-- "Day 2 - Silver Couple" became tier "Day 2" / session "Silver Couple", and
-- COS 24's "Presale 1 : Circle (4pcs)" collapsed into "Presale 1" beside two
-- differently priced tiers of the same name. splitTierLabel now takes a part as
-- the session only when it names a day. This rewrites the stored rows to what
-- a fresh import produces: the values below are splitTierLabel's own output
-- for every label in production. Re-imports never fix this themselves, because
-- tiers are inserted with "on conflict do nothing".
create temporary table tier_label_fix (
  raw_label text primary key, display_name text not null, session_name text
) on commit drop;
insert into tier_label_fix values
  ('Early Bird', 'Early Bird', null),
  ('GA - LONG TABLE', 'Ga · Long Table', null),
  ('LAWN - SOFA 6 Pax', 'Lawn · Sofa 6 Pax', null),
  ('LAWN - TABLE (4 Pax)', 'Lawn · Table (4 Pax)', null),
  ('PA SOFA (6 Pax)', 'Pa Sofa (6 Pax)', null),
  ('PB SOFA (6 Pax)', 'Pb Sofa (6 Pax)', null),
  ('PC SOFA (LONG TABLE)', 'Pc Sofa (Long Table)', null),
  ('Presale 1', 'Presale 1', null),
  ('Presale 1 : Circle (4pcs)', 'Presale 1 · Circle (4Pcs)', null),
  ('Presale 1 : Couple (2pcs)', 'Presale 1 · Couple (2Pcs)', null),
  ('Presale 2', 'Presale 2', null),
  ('Presale 2 : Circle (4pcs)', 'Presale 2 · Circle (4Pcs)', null),
  ('Presale 2 : Couple (2pcs)', 'Presale 2 · Couple (2Pcs)', null),
  ('RA LONG TABLE (6 Pax)', 'Ra Long Table (6 Pax)', null),
  ('RA TABLE (4 Pax)', 'Ra Table (4 Pax)', null),
  ('RB LONG TABLE (6 Pax)', 'Rb Long Table (6 Pax)', null),
  ('RB TABLE (4 Pax)', 'Rb Table (4 Pax)', null),
  ('RC LONG TABLE (6 Pax)', 'Rc Long Table (6 Pax)', null),
  ('RC Table (4 Pax)', 'Rc Table (4 Pax)', null),
  ('RD TABLE (4 Pax)', 'Rd Table (4 Pax)', null),
  ('RR - SOFA', 'Rr · Sofa', null),
  ('2 Day Pass - Gold Couple', '2 Day Pass · Gold Couple', null),
  ('2 Day Pass - Gold Single', '2 Day Pass · Gold Single', null),
  ('2 Day Pass - Silver Couple', '2 Day Pass · Silver Couple', null),
  ('2 Day Pass - Silver Single', '2 Day Pass · Silver Single', null),
  ('Day 1 - Gold Couple', 'Gold Couple', 'Day 1'),
  ('Day 1 - Gold Single', 'Gold Single', 'Day 1'),
  ('Day 1 - Silver Couple', 'Silver Couple', 'Day 1'),
  ('Day 1 - Silver Single', 'Silver Single', 'Day 1'),
  ('Day 2 - Gold Couple', 'Gold Couple', 'Day 2'),
  ('Day 2 - Gold Single', 'Gold Single', 'Day 2'),
  ('Day 2 - Silver Couple', 'Silver Couple', 'Day 2'),
  ('Day 2 - Silver Single', 'Silver Single', 'Day 2'),
  ('Early Stage - Gold 2 Day Pass', 'Early Stage · Gold 2 Day Pass', null),
  ('Early Stage - Silver 1 Day Pass', 'Early Stage · Silver 1 Day Pass', null),
  ('Early Stage- Gold 1 Day Pass', 'Early Stage · Gold 1 Day Pass', null);

update public.ticket_tiers tt set display_name = f.display_name
from tier_label_fix f
where tt.raw_label = f.raw_label and tt.display_name is distinct from f.display_name;

-- A ticket's session is the day in its label, else the session its export
-- declared — the same rule the importer applies.
create temporary table ticket_session_fix on commit drop as
select t.ticket_code, o.event_id, coalesce(f.session_name, b.session_name) as session_name
from public.tickets t
join public.orders o on o.id = t.order_id
join public.import_batches b on b.id = o.import_batch_id
join public.ticket_tiers tt on tt.id = t.tier_id
join tier_label_fix f on f.raw_label = tt.raw_label;

insert into public.event_sessions (event_id, name)
select distinct event_id, session_name from ticket_session_fix where session_name is not null
on conflict (event_id, name) do nothing;

update public.tickets t set session_id = s.id
from ticket_session_fix x
left join public.event_sessions s on s.event_id = x.event_id and s.name = x.session_name
where t.ticket_code = x.ticket_code and t.session_id is distinct from s.id;

-- Sessions that only existed because of the old split ("Circle (4pcs)",
-- "Silver Couple", ...) no longer have tickets.
delete from public.event_sessions s
where not exists (select 1 from public.tickets t where t.session_id = s.id)
  and not exists (select 1 from public.import_batches b where b.event_id = s.event_id and b.session_name = s.name);
