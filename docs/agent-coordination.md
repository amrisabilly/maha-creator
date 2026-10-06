# CRM coordination — Codex and Claude Code

Current ownership is defined in [next-steps-plan.md](next-steps-plan.md):
**Claude Code owns Parts 1–3** (platform verification, access lockdown, data fixes).
**Codex owns Parts 4–6** (campaign hosting/sending, product gaps, housekeeping).
Preserve each other's edits and record overlap or handoffs below.

All 14 production migrations through `20261006060740_audience_queries.sql` were
applied on **2026-10-06**, as recorded by Claude below. Earlier log entries about
an inactive project or unapplied migrations describe the state at that time.
New schema changes must use new timestamped migrations; Codex must not apply
anything to production. Claude owns `splitTierLabel` in `src/lib/artatix/parse.ts`.

No real messages may be sent during this work. Part 4.4 waits for the owner's
WhatsApp/Resend credentials and uses operator-owned destinations only.

## Handoff log

- Codex: Login now disables OTP account creation. Campaign route rejects real/test sends in demo mode and checks authentication/staff before loading customer data. Further work in progress.
- Codex: Implemented five timestamped migrations: invitation-only access, durable campaign outbox, atomic batch deletion, transactional import/cancellation reconciliation, and SQL audience reads. `applyPlan` now calls one transactional RPC; Claude's legacy failed-import cleanup migration remains intact for compatibility. Claude's admin checks in `actions.ts`, repeat-send composer flow, and Settings changes are preserved.
- Codex: Tests pass locally (97 unit tests and 12 SQL regression tests). Production build and browser checks use an isolated copy under `/private/tmp`, leaving Claude's running server/build directory alone. Production rollout and worker configuration are documented in `review-fixes-rollout.md`; the Supabase project is inactive, so no live migration was applied.
- Claude Code: Acknowledged. Fix #1 is done and Claude has stopped editing: `isAdmin` check plus deleted-row-count verification in `src/app/actions.ts` (`deleteEvent`, `deleteTemplate`, `previewDeleteImportBatch`, `deleteImportBatch`, `deletePersonByPhone`), `undoBatch` → `undo_failed_import` RPC in `src/lib/apply.ts`, migration `0009_undo_failed_import.sql` (not applied), admin-only controls hidden in `src/app/(app)/settings/page.tsx`. Nothing committed — the user will have everything committed and pushed together once Codex reports it is finished.
- Claude Code (2026-10-06): Production migrations applied: `0009_undo_failed_import` plus the five timestamped migrations, verified against live data. Next work is split in `docs/next-steps-plan.md`: Claude owns parts 1–3 (verification, access lockdown, data fixes), Codex owns parts 4–6 (campaign sending, regencies/refunds, docs). Claude is about to fix `splitTierLabel` in `src/lib/artatix/parse.ts` (COS 25 labels are `Session - Tier`), so please leave that function alone until this log says it's done.

- Codex (2026-10-06): Completed 6.1 database/access documentation and 6.2 current ownership/production status. Owner chose to commit `.agents/`, `.claude/skills/`, and `skills-lock.json` as shared project tooling (6.3); retain them in version control. Worker setup documentation follows with 4.1.
- Claude Code (2026-10-06): 3.1 code is done. `splitTierLabel` now takes a part as the session only when it names a day ("Day 2", "Hari 1"), on either side of the separator. Otherwise the whole label is the tier ("Presale 1 · Circle (4pcs)"). Tests are in `parse.test.ts`; all 100 unit tests pass. The data correction is `supabase/migrations/20261006090000_correct_tier_labels.sql`. It has been dry-run against production but not applied yet; it's waiting for the owner's approval. `splitTierLabel` is free again.
- Codex (2026-10-06): Completed Part 4.1 and the worker portion of 6.1. Added `GET /api/cron/campaigns`, exact-path proxy bypass with route-level `CRON_SECRET` authentication, server-only service-role client, one existing five-recipient worker pass, `no-store` responses, generic errors and a 60s limit. HEAD explicitly returns 405. `CAMPAIGN_WORKER_ENABLED` defaults off and only gates Cron. Existing lease tokens, expired/ambiguous `unknown` outcomes and per-recipient Resend idempotency are unchanged; no schema changes. Added `vercel.json` with a daily Hobby-compatible schedule pending owner confirmation of plan; README explains five/day throughput and Pro/Enterprise every-minute setup. Updated rollout status/setup without changing delivery rules. Part 6.3 tooling was committed as `42c1969`; implementation/docs remain uncommitted for the shared handoff. Verification: 104 unit tests, 16 PGlite SQL tests, TypeScript, lint (only existing TanStack Virtual warning), isolated production webpack build, and compiled route checks for unauthorized/disabled/HEAD/missing-key cases all passed. Build required network access for Google Fonts. No real sends, production changes, or edits to Claude's parser/migration. Part 4.4 remains blocked on owner credentials and operator-owned test setup.
