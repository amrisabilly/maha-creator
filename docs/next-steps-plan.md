# Next steps — after the October 6 database rollout

Status on 2026-10-06: all 14 migrations (`0001`–`0009` plus the five timestamped
ones) are applied to the production Supabase project `dzmhmgmnaqgpczizvijd`.
The app's read queries return live data (1,350 people, 1,438 orders, 3 events).
Production deploy on Vercel is commit `f5a903f`.

Work is split by owner. **Claude Code owns parts 1–3. Codex owns parts 4–6.**
Steps marked **(owner)** need the project owner in a dashboard or with
information only they have; the agent prepares and verifies them.

Coordination rules from `agent-coordination.md` still apply: new schema changes go
in new timestamped migrations, and each agent records handoffs in that file's log.

---

## Part 1 — Confirm the platform works (Claude Code)

| # | Step | Done when |
|---|---|---|
| 1.1 | **(owner)** Sign in on `https://maha-creators-crm.vercel.app` and open Dashboard, People, a person, Events, Campaigns, Settings. | Every page loads with no server error. Claude reads the Supabase API logs for that session to catch silent errors. |
| 1.2 | **(owner)** Confirm `NIK_HASH_SALT` in Vercel Production equals the value in `.env.local`. | Confirmed by the owner. Claude can't read either value. A mismatch would break duplicate matching for every person already imported. |
| 1.3 | **(owner)** In Supabase → Authentication → URL Configuration, list `http://localhost:3000` and `https://maha-creators-crm.vercel.app`. | An email sign-in link from the live site returns to the live site. |
| 1.4 | Claude: check the dev server and the live site for runtime errors after 1.1. | No errors in the logs. |

## Part 2 — Lock down access (Claude Code)

| # | Step | Done when |
|---|---|---|
| 2.1 | **(owner)** Supabase → Authentication → Sign In / Providers: turn off **Allow new users to sign up**. | The toggle is off. The rollout doc requires it now that access is invitation-only. |
| 2.2 | **(owner)** Turn on leaked password protection (Authentication → Password security). | The Supabase security advisor no longer lists it. |
| 2.3 | **(owner)** Decide on `faisalwahyupanjul@gmail.com`, currently `viewer`, which the old sign-up flow granted automatically. Keep, promote, or set to `pending`. | Claude applies the decision with one `update profiles` statement after confirmation. |
| 2.4 | Claude: re-run the security advisor. Document the intended findings (the `buying_power_banded` view; the `app_role`, `refresh_buying_power` and `undo_failed_import` functions) so nobody "fixes" them. | Only intended findings remain, and they're explained in `review-fixes-rollout.md`. |

## Part 3 — Fix the data (Claude Code)

### 3.1 Tier labels are parsed backwards for COS 25 (bug, fix first)

COS 24 labels are `TIER : Session` (`THE SUN : Day 2`). COS 25 labels are
`Session - Tier` (`Day 2 - Silver Couple`). `splitTierLabel` in
`src/lib/artatix/parse.ts` always treats the first half as the tier. So all
15 COS 25 tiers display as "Day 1", "Day 2", "Early Stage" or "2 Day Pass", and
their session names are the tier names.

- Claude fixes `splitTierLabel` to recognize when the first half is the session (for example `Day N`, `Early Stage`, `N Day Pass`). Claude adds tests for both label orders, using the real COS 24 and COS 25 labels.
- Claude writes a timestamped migration that corrects `ticket_tiers.display_name` and the affected `event_sessions` and `tickets.session_id` rows for COS 25. It's checked first in a read-only transaction and applied only after owner approval.
- Codex: this touches `parse.ts` and the import path. Please don't edit `splitTierLabel` while this is open.

### 3.2 Price every tier (blocked on 3.1)

Buying-power scores and revenue are wrong until every tier has a price. Artatix
doesn't export prices.

- **(owner)** Supply prices for the 16 unpriced tiers: 15 for COS 25 and 1 for COS 24 (`RR - SOFA`). Claude prepares the list grouped by corrected tier name, with ticket counts. Prices are entered on the Events screen, or Claude applies them in one transaction after confirmation.
- Claude refreshes `buying_power` afterwards and checks that COS 25 revenue is no longer 0.

### 3.3 Import F2F

- **(owner)** Provide the F2F Artatix export. The event exists with 0 orders.
- Claude runs `npm run verify:import -- <file>`, which prints only aggregates and never the NIK. If that's clean, the owner imports it through the Import screen.

### 3.4 Resolve the 27 people flagged for review

All 27 have a NIK-derived identity. The flag comes from `src/lib/import.ts`: a
shared phone number between two buyers, or a NIK conflict on re-import.

- Claude produces a review list (person, reason, conflicting record) with no NIK values. The owner decides merge / keep separate / clear flag for each.
- Claude applies the decisions in one transaction, writing to the audit log.

---

## Part 4 — Make campaigns sendable (Codex)

| # | Step | Notes |
|---|---|---|
| 4.1 | Worker hosting. Vercel doesn't run long-lived processes. Add a Vercel Cron route that runs one worker pass (`--once` behaviour), authenticated with `CRON_SECRET`, using the server-only `SUPABASE_SERVICE_ROLE_KEY`. Alternatively document a small always-on host for `npm run campaigns:worker`. | Must preserve the lease, `unknown`-outcome and idempotency rules in `review-fixes-rollout.md`. Never use a `NEXT_PUBLIC_` name for the service key. |
| 4.2 | **(owner)** WhatsApp Business: `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, and a Meta-approved template. | Codex documents the exact template fields the composer expects. |
| 4.3 | **(owner)** Resend key and a verified sender domain for `EMAIL_FROM`. | |
| 4.4 | Send one test campaign to operator-owned destinations only (the owner's WhatsApp and inbox). Check the provider ID and audit record. | No real customer messages until this passes. |

## Part 5 — Known product gaps (Codex)

| # | Step | Notes |
|---|---|---|
| 5.1 | Seed regency names. Add the ~514 BPS regencies in a timestamped migration and expose `regency_name` through `people_enriched` / `people_directory`. | **(owner)** confirms the BPS source/version. Today the UI shows regency codes. |
| 5.2 | Refunds. Design how cancelled orders get in: a separate `Status : Batal` export, or the Artatix API. The import already treats `batal` as terminal. | Write it up first. No code until the owner picks the source. |

## Part 6 — Housekeeping (Codex)

| # | Step |
|---|---|
| 6.1 | Update `README.md`: all migrations through `audience_queries` are applied; new accounts are `pending` (not `viewer`) and need an admin to approve them; the worker setup from Part 4. |
| 6.2 | Update `docs/agent-coordination.md`: production migrations were applied on 2026-10-06; record this plan's ownership split. |
| 6.3 | Decide on `.agents/`, `.claude/skills/` and `skills-lock.json`: commit them or add them to `.gitignore`. Confirm with the owner. |

---

## Order of work

1. Claude: 1.4, 2.4 and 3.1 can start now. 3.2 waits on 3.1 plus the owner's prices.
2. Owner: 1.1–1.3 and 2.1–2.3 in the dashboards (about 15 minutes in total).
3. Codex: 6.1–6.3 can start now. 4.1 can start now. 4.4 waits on 4.2–4.3. 5.1 waits on the BPS source.
