# Maha Creators CRM

Internal audience CRM and campaign tool. Artatix ticket exports go in; one
deduplicated, scored, segmentable audience comes out, and WhatsApp/email
campaigns go out to filtered slices of it.

Built to the PRD in this repo's brief. Phases 1–6.

Production migrations through `20261006060740_audience_queries.sql` were applied on 2026-10-06. Campaign delivery still needs worker and provider configuration. See [rollout instructions](docs/review-fixes-rollout.md).

---

## Running it

```bash
npm install
cp .env.example .env.local   # set NIK_HASH_SALT at minimum
npm run dev
```

With no Supabase credentials the app boots on a **generated demo dataset**
(900 synthetic people across 7 events). Every screen says so. This is
deliberate — the UI was built before the database was provisioned.

```bash
npm test                       # 60+ unit tests, no framework
npm run verify:import -- <file.xlsx>   # parse a real export, print aggregates only
```

---

## Connecting the database

Connected to the Supabase project **MAHA CREATORS CRM** (`ap-southeast-1`).
All 14 migrations through `20261006060740_audience_queries.sql` (`0001`–`0009` plus five timestamped migrations) were applied on 2026-10-06. Add future schema changes as new timestamped migrations.

For a fresh environment:

1. Apply `supabase/migrations/` in order.
2. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` (the
   publishable key).
3. In Supabase → Authentication → URL configuration, add every site origin
   (`http://localhost:3000`, the Vercel URL) so sign-in links return to the app.
4. Disable public sign-ups in Supabase Authentication and invite approved users.
   Login does not create accounts. New accounts start as `pending`; an admin
   must approve them by assigning `viewer`, `operator`, or `admin` in `profiles`.
   Bootstrap the first admin through a trusted database administrator.

For the full Indonesian walkthrough, including the first-admin bootstrap,
inviting users, approving roles, and login troubleshooting, see
[Panduan setup login dan akses](docs/auth-setup.md).

For the day-to-day operating procedures for dashboard, events, imports,
audiences, campaigns, settings, and troubleshooting, see
[Buku panduan penggunaan](docs/panduan-penggunaan.md).

With a database configured the demo fixtures are no longer used, and every
page requires sign-in (`src/proxy.ts` — Next 16's name for middleware).

---

## Campaign worker

`GET /api/cron/campaigns` runs one bounded worker pass (up to five recipients),
just like `npm run campaigns:worker -- --once`. It requires an exact
`Authorization: Bearer <CRON_SECRET>` header; browser sessions are not used.
The service-role client is created only inside the server-only route after auth.

Set these **server-side** Vercel environment variables, then redeploy:

- `CRON_SECRET`: a random secret of at least 32 characters. Vercel supplies the bearer header.
- `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`: never give the service key a `NEXT_PUBLIC_` prefix.
- The selected channel's provider credentials from `.env.example`.
- `CAMPAIGN_WORKER_ENABLED=true` only when credentials and operator-only test setup are ready. It defaults to disabled and does not claim rows while off. This flag gates Cron only; the CLI and staff **Continue sending** action remain separate delivery paths.

`vercel.json` initially schedules one pass daily at 00:00 UTC (07:00 Jakarta),
compatible with Hobby. Hobby may invoke within that hour. This processes **at
most five recipients per day** and is not a useful bulk campaign cadence. On
Pro/Enterprise, change the schedule to `* * * * *` for at most five per minute.
Cron schedules run on production deployments. See [Vercel's Cron limits](https://vercel.com/docs/cron-jobs/usage-and-pricing)
and [Cron authentication](https://vercel.com/docs/cron-jobs/manage-cron-jobs).

The route has a 60-second execution limit, below the two-minute database lease.
Overlapping calls use the existing row locks and lease tokens. Each result is
saved before proceeding; a database failure stops the pass and returns a generic
500. Interrupted/expired leases and ambiguous provider outcomes become `unknown`
and are never automatically resent. Reconcile these with the provider first.
Resend uses the stable recipient idempotency key; WhatsApp does not guarantee
exactly-once delivery. Responses contain counters only and are not cached.

For an always-on host, run `npm run campaigns:worker` under a process supervisor,
or schedule `npm run campaigns:worker -- --once`. The CLI requires the same
Supabase/provider settings but does not use `CRON_SECRET` or the Cron enable flag.
Until credentials are supplied, keep Cron disabled and do not invoke delivery.
Part 4.4 must first verify a test campaign to operator-owned destinations and its
provider ID/audit record; customer delivery remains blocked until that passes.

---

## How the identity number is handled

**The raw NIK is never stored.** At import it is decoded for date of birth,
gender and region, hashed (salted SHA-256) for deduplication, and dropped. It
is never written to a column, never logged, and never placed in an error
message or batch report.

`src/lib/no-nik-leak.test.ts` enforces this: it fails the build if a 16-digit
literal appears anywhere in source or migrations, if a migration declares a raw
identity column, or if the raw field escapes the parser and the importer.

`NIK_HASH_SALT` lives only in the environment. Changing it invalidates every
existing `nik_hash`, so set it once.

---

## What the sample export actually looks like

Verified against a real Artatix file, because four things differ from the spec:

| Spec said | Reality |
|---|---|
| Header on row 7, data from row 8 | **Row 7 does not exist.** Header is row 8. The parser finds it by looking for `Order Id`, never by offset. |
| One malformed 14-digit KTP | Two rows of `0000000000000000`, caught by the province check |
| 27 decode, 5 skipped | 27 decode, **6** skipped: 1 PASSPORT, 3 SIM, 2 placeholders |
| Phones are Indonesian | One UK number. The normalizer never blindly prepends `+62`. |

Also: the tier label carries the session (`THE SUN : Day 2`), separators vary
(`:` and `-`), `Gender`/`Ukuran` are always `-`, and order status comes from
the preamble filter, not a column.

---

## Layout

```
supabase/migrations/   schema, RLS, derived views, province seed
src/lib/artatix/       parse · nik · phone · date  (pure, tested)
src/lib/import.ts      parsed file -> import plan  (pure, tested)
src/lib/apply.ts       plan -> database            (idempotent via unique keys)
src/lib/filter.ts      audience filtering          (pure, tested)
src/lib/cost.ts        campaign cost model         (pure, tested)
src/lib/data.ts        the single read path
src/app/(app)/         dashboard · people · events · import · campaigns · settings
```

Nothing derived is stored. Age, segments and the buying-power score are all
computed at read time from source facts — `people_enriched`, `person_segments`
and the `buying_power` materialized view in `0003_views.sql`.

---

## Known gaps

- **Refunds are invisible.** Exports are filtered `Status : Aktif` and carry no
  per-row status, so a cancelled order vanishes from later exports rather than
  appearing as `Batal`. Re-importing cannot mark an order refunded.
- **Regency names are not seeded.** Provinces are; the ~514 regencies need the
  official BPS list. Until then the UI shows the regency code.
- **Campaign sending is unverified end to end.** It needs a live WhatsApp
  Business account, a Meta-approved template and a Resend key. Dry runs work
  fully and report the real audience, recipient count and cost.
- **Buying power is blocked until every tier is priced.** Artatix does not
  export prices; enter them on the events screen.
