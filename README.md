# Maha Creators CRM

Internal audience CRM and campaign tool. Artatix ticket exports go in; one
deduplicated, scored, segmentable audience comes out, and WhatsApp/email
campaigns go out to filtered slices of it.

Built to the PRD in this repo's brief. Phases 1–6.

Recent security, campaign queue, transactional import/deletion, and pagination changes require the new migrations and worker setup. See [rollout instructions](docs/review-fixes-rollout.md).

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
All migrations in `supabase/migrations/` (`0001` → `0005`) are applied.

For a fresh environment:

1. Apply `supabase/migrations/` in order.
2. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` (the
   publishable key).
3. In Supabase → Authentication → URL configuration, add every site origin
   (`http://localhost:3000`, the Vercel URL) so sign-in links return to the app.
4. Sign in. New accounts are created as `viewer`; an admin promotes them:
   `update profiles set role = 'admin' where email = '…';`

With a database configured the demo fixtures are no longer used, and every
page requires sign-in (`src/proxy.ts` — Next 16's name for middleware).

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
