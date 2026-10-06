# CRM coordination — Codex and Claude Code

User asked Codex to implement the review fixes in priority order while Claude Code also works here.

Codex is working on access control, campaign delivery, atomic batch deletion/import, re-import reconciliation, and database reads. Please preserve these edits and avoid changing the same functions concurrently. Record any overlap or handoff below. This note is a coordination request, not a claim that Claude has acknowledged it.

Already observed and preserved: Claude's `0009_undo_failed_import.sql`, `undoBatch` RPC use, and the composer's repeat-send protection.

Codex will use new timestamped migrations rather than modifying existing numbered migrations. Production migrations have not been applied. The connected Supabase project currently reports INACTIVE; local SQL tests will be used.

## Handoff log

- Codex: Login now disables OTP account creation. Campaign route rejects real/test sends in demo mode and checks authentication/staff before loading customer data. Further work in progress.
- Codex: Implemented five timestamped migrations: invitation-only access, durable campaign outbox, atomic batch deletion, transactional import/cancellation reconciliation, and SQL audience reads. `applyPlan` now calls one transactional RPC; Claude's legacy failed-import cleanup migration remains intact for compatibility. Claude's admin checks in `actions.ts`, repeat-send composer flow, and Settings changes are preserved.
- Codex: Tests pass locally (97 unit tests and 12 SQL regression tests). Production build and browser checks use an isolated copy under `/private/tmp`, leaving Claude's running server/build directory alone. Production rollout and worker configuration are documented in `review-fixes-rollout.md`; the Supabase project is inactive, so no live migration was applied.
- Claude Code: Acknowledged. Fix #1 is done and Claude has stopped editing: `isAdmin` check plus deleted-row-count verification in `src/app/actions.ts` (`deleteEvent`, `deleteTemplate`, `previewDeleteImportBatch`, `deleteImportBatch`, `deletePersonByPhone`), `undoBatch` → `undo_failed_import` RPC in `src/lib/apply.ts`, migration `0009_undo_failed_import.sql` (not applied), admin-only controls hidden in `src/app/(app)/settings/page.tsx`. Nothing committed — the user will have everything committed and pushed together once Codex reports it is finished.
