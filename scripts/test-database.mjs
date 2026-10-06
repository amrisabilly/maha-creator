// PostgreSQL regression tests, isolated from production and real customer data.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { filterPeople } from "../src/lib/filter.ts";
import { summarizeAudience } from "../src/lib/audience.ts";

const root = process.env.PGLITE_MODULE_ROOT;
const { PGlite } = await import(root ? `${root}/dist/index.js` : "@electric-sql/pglite");
const { pgcrypto } = await import(root ? `${root}/dist/contrib/pgcrypto.js` : "@electric-sql/pglite/contrib/pgcrypto");
const { pg_trgm } = await import(root ? `${root}/dist/contrib/pg_trgm.js` : "@electric-sql/pglite/contrib/pg_trgm");
const db = new PGlite({ extensions: { pgcrypto, pg_trgm } });
const admin = randomUUID(), operator = randomUUID(), viewer = randomUUID(), pending = randomUUID();
const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];

before(async () => {
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin bypassrls;
    create schema auth;
    create schema extensions;
    create table auth.users (id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema public, auth to anon, authenticated, service_role;
    grant execute on function auth.uid() to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  `);
  const dir = new URL("../supabase/migrations/", import.meta.url);
  for (const file of (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort()) {
    try { await db.exec(await readFile(new URL(file, dir), "utf8")); }
    catch (error) { throw new Error(`Migration ${file}: ${error.message}`); }
  }
  for (const [id, role] of [[admin,"admin"],[operator,"operator"],[viewer,"viewer"],[pending,"pending"]]) {
    await db.query("insert into auth.users (id,email) values ($1,$2)", [id, `${role}@example.test`]);
    await db.query("update profiles set role = $2 where id = $1", [id,role]);
  }
  await db.exec(`
    insert into event_categories (key,label) values ('test','Test');
    insert into people (phone_e164,full_name) values ('+628100000001','Protected synthetic buyer');
    insert into events (brand,name,event_date) values ('test','Protected event','2026-01-01');
    insert into ticket_tiers (event_id,raw_label,display_name,price_idr,rank)
      select id,'VIP','VIP',100000,1 from events;
    insert into orders (artatix_order_id,person_id,event_id,purchased_at)
      select 'protected-order',p.id,e.id,'2025-12-01' from people p cross join events e;
    insert into tickets (ticket_code,order_id,tier_id)
      select 'protected-ticket',o.id,t.id from orders o cross join ticket_tiers t;
    refresh materialized view private.buying_power;
  `);
});
after(async () => { await db.close(); });

async function asUser(id, role = "authenticated") {
  await db.exec(`set local role ${role}`);
  await db.query("select set_config('request.jwt.claim.sub', $1, true)", [id ?? ""]);
}
async function isolated(fn) {
  await db.exec("begin");
  try { await fn(); } finally { await db.exec("rollback"); }
}

test("new Auth users start pending and cannot read people or buying power", () => isolated(async () => {
  assert.ok((await db.query("select * from people")).rows.length > 0);
  assert.ok((await db.query("select * from buying_power_banded")).rows.length === 0); // no caller identity yet
  const id = randomUUID();
  await db.query("insert into auth.users (id,email) values ($1,'outsider@example.test')", [id]);
  assert.equal((await one("select role from profiles where id=$1", [id])).role, "pending");
  await asUser(id);
  assert.equal((await db.query("select * from people")).rows.length, 0);
  assert.equal((await db.query("select * from buying_power_banded")).rows.length, 0);
  await assert.rejects(db.query("select * from private.buying_power"), /permission denied/);
}));

function planFor({ phone = "+628122222222", status = "aktif", name = "Imported synthetic buyer", order = "import-order" } = {}) {
  return { people:[{ phone_e164:phone,email:"imported@example.test",full_name:name,dob:null,gender:null,
    province_code:null,regency_code:null,nik_hash:null,demographics_source:"undecodable",needs_review:false }],
    orders:[{ artatix_order_id:order,phone_e164:phone,purchased_at:"2026-01-01T00:00:00Z",channel:"online",status }],
    tickets:[{ ticket_code:order === "import-order" ? "import-ticket" : `ticket:${order}`,artatix_order_id:order,tier_raw_label:"VIP",session_name:"Day 1",merch_size:null }],
    tiers:[{ raw_label:"VIP",display_name:"VIP" }],sessions:[],errors:[],demographics_failures:[],
    stats:{rows_total:1,rows_imported:1,rows_skipped:0,rows_failed:0,nik_decoded:0,people_in_file:1} };
}
async function newEvent(name) {
  return (await one("insert into events (brand,name,event_date) values ('test',$1,'2026-02-01') returning id",[name])).id;
}
async function apply(plan,event) {
  return (await one("select apply_import_plan($1,$2) as result",[
    JSON.stringify(plan),JSON.stringify({eventId:event,filename:"synthetic.xlsx",sessionName:"Day 1"})
  ])).result;
}

test("operator imports commit all rows, and cancellation cannot be undone by an older active export", () => isolated(async () => {
  await asUser(operator);
  const event = await newEvent("reconciliation");
  const first = await apply(planFor(),event);
  assert.equal(first.newPeople,1);
  assert.equal((await one("select count(*)::int as n from tickets where ticket_code='import-ticket'")).n,1);
  assert.equal((await one("select status from import_batches where id=$1",[first.batchId])).status,"complete");
  await apply(planFor({status:"batal"}),event);
  await apply(planFor({status:"aktif"}),event);
  const order = await one("select status,import_batch_id from orders where artatix_order_id='import-order'");
  assert.equal(order.status,"batal");
  assert.equal(order.import_batch_id,first.batchId);
}));

test("an import failure rolls back contact changes, new batch, tiers, and orders", () => isolated(async () => {
  await asUser(operator);
  const event = await newEvent("rollback");
  await db.exec("insert into people (phone_e164,full_name,email) values ('+628122222222','Original buyer','original@example.test')");
  const before = (await one("select count(*)::int as n from import_batches")).n;
  const plan = planFor({name:"Incorrect update"});
  plan.tickets[0].ticket_code = null; // provoke a database failure after the people/order writes
  await db.exec("savepoint before_import");
  await assert.rejects(apply(plan,event), /null value/);
  await db.exec("rollback to savepoint before_import");
  assert.equal((await one("select full_name from people where phone_e164='+628122222222'")).full_name,"Original buyer");
  assert.equal((await one("select count(*)::int as n from import_batches")).n,before);
  assert.equal((await one("select count(*)::int as n from ticket_tiers where event_id=$1",[event])).n,0);
  assert.equal((await one("select count(*)::int as n from orders where event_id=$1",[event])).n,0);
}));

test("viewers cannot invoke the transactional importer", () => isolated(async () => {
  await asUser(viewer);
  await assert.rejects(db.query("select apply_import_plan('{}','{}')"), /Staff access required/);
}));

test("batch deletion handles more than 1000 people and preserves buyers with many remaining orders", () => isolated(async () => {
  await asUser(admin);
  const event = await newEvent("large deletion");
  const batch = (await one("insert into import_batches (filename,event_id) values ('large.xlsx',$1) returning id",[event])).id;
  await db.query("insert into people (phone_e164,full_name,created_batch_id) select '+62813'||lpad(i::text,8,'0'),'Synthetic '||i,$1 from generate_series(1,1101) i",[batch]);
  await db.query("insert into orders (artatix_order_id,person_id,event_id,purchased_at,import_batch_id) select 'large-'||id,id,$1,now(),$2 from people where created_batch_id=$2",[event,batch]);
  const kept = (await db.query("select id from people where created_batch_id=$1 order by phone_e164 limit 10",[batch])).rows.map((p)=>p.id);
  for (const person of kept) {
    await db.query("insert into orders (artatix_order_id,person_id,event_id,purchased_at) select 'remaining-'||$1::uuid::text||'-'||i,$1::uuid,$2::uuid,now() from generate_series(1,150) i",[person,event]);
  }
  const impact = (await one("select preview_import_batch_delete($1) as result",[batch])).result;
  assert.deepEqual(impact,{orders:1101,peopleRemoved:1091});
  assert.deepEqual((await one("select delete_import_batch_atomic($1) as result",[batch])).result,impact);
  assert.equal((await one("select count(*)::int as n from people where id=any($1)",[kept])).n,10);
  assert.equal((await one("select count(*)::int as n from orders where person_id=any($1)",[kept])).n,1500);
}));

test("operators cannot delete completed import batches", () => isolated(async () => {
  await asUser(operator);
  await assert.rejects(db.query("select delete_import_batch_atomic($1)",[randomUUID()]), /Admin access required/);
}));

test("SQL audience search and facet counts match the application filters", () => isolated(async () => {
  await asUser(operator);
  const event = await newEvent("audience matching");
  await apply(planFor(),event);
  await db.exec("update people set dob='2004-01-01',gender='F',province_code='34' where phone_e164='+628122222222'");
  await asUser(viewer);
  const people = (await db.query("select * from people_directory order by id")).rows;
  const eventIds = (await db.query("select id from events")).rows.map((e)=>e.id);
  assert.ok(people.length >= 2);
  assert.equal("nik_hash" in people[0],false);
  const cases = [{},{q:"synthetic"},{q:"%_"},{q:"' OR true --"},{genders:["F"]},{ageBands:["20-23"]},
    {brands:["test"]},{excludeBrands:["test"]},{events:[event]},{excludeEvents:[event]},
    {segments:["first_timer"]},{reachable:"email"},{bands:["core"]},
    {genders:["F"],events:[event],segments:["first_timer"]}];
  for (const filters of cases) {
    const expected = filterPeople(people,filters).map((p)=>p.id).sort();
    const actual = (await db.query("select id from search_people($1) order by id",[JSON.stringify(filters)])).rows.map((p)=>p.id);
    assert.deepEqual(actual,expected,JSON.stringify(filters));
    const summary = (await one("select audience_summary($1) as result",[JSON.stringify(filters)])).result;
    const expectedSummary = summarizeAudience(people,filters,eventIds);
    assert.equal(summary.total,expectedSummary.total);
    assert.equal(summary.wa,expectedSummary.wa);
    assert.equal(summary.email,expectedSummary.email);
    for (const [group,counts] of Object.entries(expectedSummary.facets)) {
      for (const [value,n] of Object.entries(counts)) assert.equal(summary.facets[group]?.[value] ?? 0,n,`${group}:${value}`);
    }
  }
}));

test("invalid recipient snapshots roll back the campaign and its audit together", () => isolated(async () => {
  await asUser(operator);
  const before = (await one("select count(*)::int as n from campaigns")).n;
  const t = (await one("insert into campaign_templates (channel,name,subject,body) values ('email','atomic','Hi','Hello') returning id")).id;
  const job = {name:"atomic",channel:"email",template_id:t,filter:{},est_cost_idr:10,unit_cost_idr:10};
  await db.exec("savepoint before_enqueue");
  await assert.rejects(db.query("select enqueue_campaign($1,$2,$3,'hash')",[
    JSON.stringify(job),JSON.stringify([{person_id:randomUUID(),payload:{}}]),randomUUID()
  ]), /foreign key/);
  await db.exec("rollback to savepoint before_enqueue");
  assert.equal((await one("select count(*)::int as n from campaigns")).n,before);
}));

test("pending users cannot call privileged score refresh", () => isolated(async () => {
  await asUser(pending);
  await assert.rejects(db.query("select refresh_buying_power()"), /Staff access required/);
}));

test("anonymous users cannot execute campaign enqueue", () => isolated(async () => {
  await asUser(null, "anon");
  await assert.rejects(db.query("select enqueue_campaign('{}','[]',$1,'hash')", [randomUUID()]), /permission denied/);
}));

test("campaign enqueue is atomic, idempotent, and refuses changed content", () => isolated(async () => {
  await asUser(operator);
  const t = (await one("insert into campaign_templates (channel,name,subject,body) values ('email','test','Hi','Hello') returning id")).id;
  const person = (await one("insert into people (phone_e164,full_name) values ('+628111111111','Synthetic buyer') returning id")).id;
  const key = randomUUID();
  const job = { name:"test", channel:"email", template_id:t, filter:{}, est_cost_idr:10, unit_cost_idr:10 };
  const recipients = [{ person_id:person, payload:{ channel:"email", to:"buyer@example.test", subject:"Hi", body:"Hello" } }];
  const args = [JSON.stringify(job), JSON.stringify(recipients),key,"hash"];
  const first = (await one("select enqueue_campaign($1,$2,$3,$4) as id", args)).id;
  assert.equal((await one("select enqueue_campaign($1,$2,$3,$4) as id", args)).id, first);
  assert.equal(Number((await one("select count(*) as n from campaign_recipients where campaign_id=$1",[first])).n),1);
  await assert.rejects(db.query("select enqueue_campaign($1,$2,$3,$4)",[...args.slice(0,3),"different"]), /different content/);
}));

test("leases prevent duplicate claims and expired delivery is never automatically retried", () => isolated(async () => {
  await asUser(operator);
  const campaign = (await one("insert into campaigns (name,channel,dry_run,status) values ('lease test','email',false,'sending') returning id")).id;
  await db.query("insert into campaign_recipients (campaign_id,person_id,channel,payload) values ($1,null,'email','{}')",[campaign]);
  const first = (await db.query("select * from claim_campaign_recipients($1,5)",[campaign])).rows;
  assert.equal(first.length,1);
  assert.equal((await db.query("select * from claim_campaign_recipients($1,5)",[campaign])).rows.length,0);
  await db.query("update campaign_recipients set leased_at=now()-interval '3 minutes' where id=$1",[first[0].id]);
  assert.equal((await db.query("select * from claim_campaign_recipients($1,5)",[campaign])).rows.length,0);
  assert.equal((await one("select status from campaign_recipients where id=$1",[first[0].id])).status,"unknown");
}));

test("withdrawals suppress queued delivery and dry runs cannot be claimed", () => isolated(async () => {
  await asUser(operator);
  const person = (await one("select id from people where phone_e164='+628100000001'")).id;
  const campaign = (await one("insert into campaigns (name,channel,dry_run,status) values ('withdrawal','email',false,'sending') returning id")).id;
  await db.query("insert into campaign_recipients (campaign_id,person_id,channel,payload) values ($1,$2,'email','{}')",[campaign,person]);
  await db.query("insert into consent_events (person_id,channel,granted) values ($1,'email',false)",[person]);
  assert.equal((await db.query("select * from claim_campaign_recipients($1,5)",[campaign])).rows.length,0);
  assert.equal((await one("select status from campaign_recipients where campaign_id=$1",[campaign])).status,"suppressed");
  const dry = (await one("insert into campaigns (name,channel,dry_run,status) values ('dry','email',true,'draft') returning id")).id;
  await db.query("insert into campaign_recipients (campaign_id,person_id,channel,payload) values ($1,null,'email','{}')",[dry]);
  assert.equal((await db.query("select * from claim_campaign_recipients($1,5)",[dry])).rows.length,0);
}));

test("service worker processes jobs and stale tokens cannot overwrite results", () => isolated(async () => {
  await asUser(operator);
  const campaign = (await one("insert into campaigns (name,channel,dry_run,status) values ('service','email',false,'sending') returning id")).id;
  await db.query("insert into campaign_recipients (campaign_id,person_id,channel,payload) values ($1,null,'email','{}')",[campaign]);
  await asUser(null,"service_role");
  const claimed = (await db.query("select * from claim_campaign_recipients($1,5)",[campaign])).rows[0];
  assert.ok(claimed);
  await db.query("select finish_campaign_recipient($1,$2,'sent','provider-id',null)",[claimed.id,claimed.lease_token]);
  await db.query("select finalize_campaign_jobs($1)",[campaign]);
  assert.equal((await one("select status from campaigns where id=$1",[campaign])).status,"sent");
  await assert.rejects(db.query("select finish_campaign_recipient($1,$2,'failed',null,'stale')",[claimed.id,randomUUID()]), /lease/);
}));

test("NIK matches preserve identity and manual demographics when a newer contact arrives", () => isolated(async () => {
  await asUser(operator);
  const event = await newEvent("identity reconciliation");
  const first = planFor({order:"identity-first"});
  first.people[0].nik_hash = "synthetic-hash-a";
  first.people[0].demographics_source = "nik";
  first.people[0].dob = "2000-01-01";
  first.people[0].gender = "F";
  first.people[0].province_code = "34";
  await apply(first,event);
  const person = (await one("select id from people where nik_hash='synthetic-hash-a'")).id;
  await db.query("update people set demographics_source='manual',dob='1999-01-01' where id=$1",[person]);
  const newer = planFor({phone:"+628144444444",name:"New contact",order:"identity-newer"});
  newer.people[0] = {...first.people[0],phone_e164:"+628144444444",full_name:"New contact"};
  newer.orders[0].purchased_at = "2026-01-02T00:00:00Z";
  const result = await apply(newer,event);
  assert.equal(result.newPeople,0);
  const saved = await one("select id,phone_e164,dob::text,demographics_source from people where nik_hash='synthetic-hash-a'");
  assert.equal(saved.id,person);
  assert.equal(saved.phone_e164,"+628144444444");
  assert.equal(saved.dob,"1999-01-01");
  assert.equal(saved.demographics_source,"manual");
  const older = planFor({phone:"+628155555555",name:"Old contact",order:"identity-older"});
  older.people[0] = {...first.people[0],phone_e164:"+628155555555",full_name:"Old contact"};
  older.orders[0].purchased_at = "2024-01-01T00:00:00Z";
  await apply(older,event);
  assert.equal((await one("select phone_e164 from people where id=$1",[person])).phone_e164,"+628144444444");
}));

test("failed audit insertion rolls an entire batch deletion back", () => isolated(async () => {
  await db.exec(`create function pg_temp.reject_batch_audit() returns trigger language plpgsql as $$
    begin if new.action='delete_import_batch' then raise exception 'Audit unavailable'; end if; return new; end $$;
    create trigger synthetic_audit_failure before insert on audit_log for each row execute function pg_temp.reject_batch_audit();`);
  await asUser(admin);
  const event = await newEvent("delete rollback");
  const result = await apply(planFor(),event);
  await db.exec("savepoint before_delete");
  await assert.rejects(db.query("select delete_import_batch_atomic($1)",[result.batchId]),/Audit unavailable/);
  await db.exec("rollback to savepoint before_delete");
  assert.equal((await one("select count(*)::int as n from import_batches where id=$1",[result.batchId])).n,1);
  assert.equal((await one("select count(*)::int as n from orders where import_batch_id=$1",[result.batchId])).n,1);
  assert.equal((await one("select count(*)::int as n from tickets where ticket_code='import-ticket'")).n,1);
}));

test("all-event filtering and facet counts match demo semantics for arbitrary events", () => isolated(async () => {
  await asUser(operator);
  const a = await newEvent("LOK synthetic"), b = await newEvent("COS synthetic");
  const future = await newEvent("Future synthetic");
  await apply(planFor({ phone: "+628122222222", order: "overlap-a" }), a);
  await apply(planFor({ phone: "+628122222222", order: "overlap-b" }), b);
  await apply(planFor({ phone: "+628122222223", order: "only-a" }), a);
  await asUser(viewer);
  const people = (await db.query("select * from people_directory order by id")).rows;
  const events = [a, b, future];
  for (const filters of [
    { events: [a, b] }, { events: [a, b], eventMatch: "any" },
    { events: [a, b], eventMatch: "all" }, { events: [a, future], eventMatch: "all" },
    { events: [a], eventMatch: "all" }, { events: [], eventMatch: "all" },
    { events: [a, b], eventMatch: "all", excludeEvents: [b] },
  ]) {
    const expected = filterPeople(people, filters).map(p => p.id).sort();
    const rpc = filters.eventMatch === "all" ? "search_people_all_events" : "search_people";
    const summaryRpc = filters.eventMatch === "all" ? "audience_summary_all_events" : "audience_summary";
    const actual = (await db.query(`select id from ${rpc}($1) order by id`, [JSON.stringify(filters)])).rows.map(p => p.id);
    assert.deepEqual(actual, expected, JSON.stringify(filters));
    const summary = (await one(`select ${summaryRpc}($1) as result`, [JSON.stringify(filters)])).result;
    const demo = summarizeAudience(people, filters, events);
    assert.equal(summary.total, demo.total);
    for (const event of events) assert.equal(summary.facets.events[event] ?? 0, demo.facets.events[event]);
    if (filters.eventMatch === "all" && filters.events.length === 2 && !filters.excludeEvents) {
      assert.equal(actual.length, filters.events.includes(future) ? 0 : 1);
    }
  }
}));

// Analytics plan: tier ranks, attendance, companions, campaign results.
async function analyticsFixture() {
  const id = async (sql, params = []) => (await one(`${sql} returning id`, params)).id;
  const scanned = await id("insert into events (brand,name,event_date) values ('test','Scanned show','2026-05-13')");
  const unscanned = await id("insert into events (brand,name,event_date) values ('test','Unscanned show','2026-06-01')");
  const tier = (event, label, price) => id("insert into ticket_tiers (event_id,raw_label,display_name,price_idr) values ($1,$2,$2,$3)", [event, label, price]);
  const tiers = { ketengan: await tier(scanned, "Ketengan", 100000), berdua: await tier(scanned, "Berdua", 180000),
    vip: await tier(scanned, "VIP", 200000), invitation: await tier(scanned, "Invitation", 0), later: await tier(unscanned, "Reguler", 150000) };
  const person = (phone, name) => id("insert into people (phone_e164,full_name) values ($1,$2)", [phone, name]);
  const p = { came: await person("+628130000001", "Scanned buyer"), missed: await person("+628130000002", "No-show buyer"),
    friend: await person("+628130000003", "Companion"), elsewhere: await person("+628130000004", "Unscanned buyer") };
  const order = (code, buyer, event, at) => id("insert into orders (artatix_order_id,person_id,event_id,purchased_at) values ($1,$2,$3,$4)", [code, buyer, event, at]);
  const ticket = (code, o, t, holder, checked) => db.query(
    "insert into tickets (ticket_code,order_id,tier_id,holder_person_id,checked_in_at) values ($1,$2,$3,$4,$5)", [code, o, t, holder, checked]);
  const o1 = await order("an-1", p.came, scanned, "2026-03-01T00:00:00Z");
  await ticket("an-t1", o1, tiers.vip, p.came, "2026-05-13T12:00:00Z");
  await ticket("an-t2", o1, tiers.vip, p.friend, "2026-05-13T12:05:00Z");
  const o2 = await order("an-2", p.missed, scanned, "2026-02-01T00:00:00Z");
  await ticket("an-t3", o2, tiers.berdua, p.missed, null);
  const o3 = await order("an-3", p.elsewhere, unscanned, "2026-04-01T00:00:00Z");
  await ticket("an-t4", o3, tiers.later, p.elsewhere, null);
  return { scanned, unscanned, tiers, p };
}

test("suggested tier ranks follow price per person and leave free tiers unranked", () => isolated(async () => {
  const f = await analyticsFixture();
  await db.exec("savepoint viewer_try");
  await asUser(viewer);
  await assert.rejects(db.query("select suggest_tier_ranks($1)", [f.scanned]), /Operator access required/);
  await db.exec("rollback to savepoint viewer_try");
  await asUser(operator);
  assert.equal((await one("select suggest_tier_ranks($1) as n", [f.scanned])).n, 3);
  const ranks = Object.fromEntries((await db.query("select display_name, rank from ticket_tiers where event_id=$1", [f.scanned])).rows
    .map((r) => [r.display_name, r.rank]));
  // Berdua is 180k for two people, 90k each — cheaper per person than Ketengan.
  assert.deepEqual(ranks, { Berdua: 1, Ketengan: 2, VIP: 3, Invitation: null });
  assert.equal((await one("select tier_pax('Presale 1 · Circle (4Pcs)') as n")).n, 4);
}));

test("attendance, companions and the attendance filter", () => isolated(async () => {
  const f = await analyticsFixture();
  await db.exec("refresh materialized view private.buying_power");
  await asUser(viewer);
  const row = async (id) => one("select attended_event_ids, no_show_event_ids, segments from people_directory where id=$1", [id]);
  assert.deepEqual((await row(f.p.came)).attended_event_ids, [f.scanned]);
  assert.deepEqual((await row(f.p.missed)).no_show_event_ids, [f.scanned]);
  assert.deepEqual((await row(f.p.elsewhere)).no_show_event_ids, [], "an event without scanning is never a no-show");
  assert.equal((await row(f.p.friend)).segments.companion, true);
  assert.equal((await row(f.p.came)).segments.companion, false);

  const ids = async (filters) => (await db.query("select id from search_people($1) order by id", [JSON.stringify(filters)])).rows.map((r) => r.id).sort();
  assert.deepEqual(await ids({ attendance: "attended" }), [f.p.came, f.p.friend].sort());
  assert.deepEqual(await ids({ attendance: "no_show" }), [f.p.missed]);
  assert.ok((await ids({ attendance: "unknown" })).includes(f.p.elsewhere));
  assert.deepEqual(await ids({ attendance: "unknown", events: [f.scanned] }), []);
  const summary = (await one("select audience_summary($1) as s", [JSON.stringify({ events: [f.scanned] })])).s;
  assert.deepEqual(summary.facets.attendance, { attended: 2, no_show: 1, unknown: 0 });

  // The demo filter and the SQL agree, with and without an event scope.
  const people = (await db.query("select * from people_directory order by id")).rows;
  const events = [f.scanned, f.unscanned];
  for (const filters of [{ attendance: "attended" }, { attendance: "no_show" }, { attendance: "unknown" },
    { attendance: "unknown", events: [f.unscanned] }, { attendance: "attended", events: [f.unscanned] }]) {
    assert.deepEqual(await ids(filters), filterPeople(people, filters).map((p) => p.id).sort(), JSON.stringify(filters));
    const sql = (await one("select audience_summary($1) as s", [JSON.stringify(filters)])).s;
    assert.deepEqual(sql.facets.attendance, summarizeAudience(people, filters, events).facets.attendance, JSON.stringify(filters));
  }
}));

test("buying-power bands are relative to everyone scored", () => isolated(async () => {
  await analyticsFixture();
  await db.exec("refresh materialized view private.buying_power");
  await asUser(viewer);
  const rows = (await db.query("select score, band from buying_power_banded where score is not null order by score desc")).rows;
  assert.ok(rows.length >= 3);
  assert.equal(rows[0].band, "core");
  assert.equal(rows.at(-1).band, "dormant");
}));

test("campaign results count buyers within the window after their send, and the campaign filter", () => isolated(async () => {
  const f = await analyticsFixture();
  const campaign = (await one("insert into campaigns (name,channel,dry_run,status,sent_at) values ('win-back','email',false,'sent','2026-04-01') returning id")).id;
  await db.query("insert into campaign_recipients (campaign_id,person_id,channel,status,sent_at) values ($1,$2,'email','sent','2026-04-01'),($1,$3,'email','failed',null)",
    [campaign, f.p.missed, f.p.came]);
  const order = (await one("insert into orders (artatix_order_id,person_id,event_id,purchased_at) values ('an-after',$1,$2,'2026-04-05') returning id", [f.p.missed, f.scanned])).id;
  await db.query("insert into tickets (ticket_code,order_id,tier_id,holder_person_id) values ('an-after-t',$1,$2,$3)", [order, f.tiers.vip, f.p.missed]);
  await db.query("insert into orders (artatix_order_id,person_id,event_id,purchased_at) values ('an-late',$1,$2,'2026-06-01')", [f.p.missed, f.unscanned]);
  await asUser(viewer);
  const r = await one("select * from campaign_results(14) where campaign_id=$1", [campaign]);
  assert.deepEqual([r.reached, r.converted, r.orders, r.tickets, Number(r.revenue)], [1, 1, 1, 1, 200000]);
  const ids = (await db.query("select id from search_people($1)", [JSON.stringify({ campaigns: [campaign] })])).rows.map((x) => x.id);
  assert.deepEqual(ids, [f.p.missed], "a failed send isn't a received campaign");
  const daily = (await db.query("select day::text, tickets from event_daily_sales where event_id=$1 order by day", [f.scanned])).rows;
  assert.deepEqual(daily, [{ day: "2026-02-01", tickets: 1 }, { day: "2026-03-01", tickets: 2 }, { day: "2026-04-05", tickets: 1 }]);
}));

test("a city from a later export fills empty provinces, never NIK or manual ones", () => isolated(async () => {
  const add = async (phone, email, source, province) => (await one(
    "insert into people (phone_e164,email,full_name,demographics_source,province_code) values ($1,$2,'Synthetic',$3,$4) returning id",
    [phone, email, source, province])).id;
  const platform = await add("+628140000001", null, "platform", null);
  const byEmail = await add(null, "noPhone@example.test", "undecodable", null);
  const nik = await add("+628140000003", null, "nik", null);
  const known = await add("+628140000004", null, "platform", "31");
  await asUser(operator);
  const n = (await one("select fill_missing_provinces($1) as n", [JSON.stringify([
    { phone_e164: "+628140000001", email: null, province_code: "33" },
    { phone_e164: null, email: "nophone@example.test", province_code: "34" },
    { phone_e164: "+628140000003", email: null, province_code: "35" },
    { phone_e164: "+628140000004", email: null, province_code: "35" },
    { phone_e164: "+628140000001", email: null, province_code: "not-a-code" },
  ])])).n;
  assert.equal(n, 2);
  const code = async (id) => (await one("select province_code from people where id=$1", [id])).province_code;
  assert.deepEqual([await code(platform), await code(byEmail), await code(nik), await code(known)], ["33", "34", null, "31"]);
}));
