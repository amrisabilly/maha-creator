# Review fixes and rollout

The changes are local and tested. No production migrations or authentication settings have been changed. The connected Supabase project reports `INACTIVE`.

## Rollout order

1. Restore the existing Supabase project when ready to deploy. Apply Claude's `0009_undo_failed_import.sql` if not already applied, then the five timestamped migrations in order. These follow the repository's existing numbered migrations; don't rename or rewrite already-applied migrations.
2. In Supabase Authentication settings, disable **Allow new users to sign up**. Login now sends `shouldCreateUser: false`; the database trigger also assigns new accounts `pending`, protecting against direct Auth API signup. Invite approved users and have an admin set `profiles.role` to `viewer`, `operator`, or `admin`. Existing roles are preserved: review existing viewers because the previous login flow granted that role automatically.
3. Deploy the application alongside the migrations. Old application versions should not continue writing imports while the new transactional import path rolls out.
4. Start a persistent worker with `npm run campaigns:worker`. Set `NEXT_PUBLIC_SUPABASE_URL`, server-only `SUPABASE_SERVICE_ROLE_KEY`, and the desired provider credentials in its environment. Never expose the service key with a `NEXT_PUBLIC_` name. A process supervisor should restart the worker if it exits. A scheduler can instead run `npm run campaigns:worker -- --once` repeatedly. Until a worker is running, staff can use **Continue sending** on a queued campaign's detail page.
5. Verify an invited viewer can browse but cannot import/send/delete, an operator can import/send but cannot delete, and an admin can export/delete. Run one test campaign to an operator-owned destination and check the provider ID and audit record. No real messages were sent during local verification.

## Behavior changes

- Demo mode only calculates dry runs. Real and test sends require authenticated staff, even if provider keys exist.
- Real/test sends require a UUID `Idempotency-Key`. The composer retains request keys in session storage across reloads. Repeating a key returns the original campaign; using it for different content is rejected. **Compose another send** starts a deliberate new request.
- Recipient destinations and message contents are persisted atomically before delivery. Claims use row locks and lease tokens. Results are recorded one recipient at a time; database errors stop processing. Opt-outs are checked again when claiming queued recipients. Dry runs have no worker payloads.
- Provider rejections are `failed`. Network errors or expired worker leases are `unknown`, because the provider may have accepted the message. These are never automatically resent; reconcile unknown outcomes with the provider first. Resend requests carry a stable per-recipient idempotency key. This does not promise exactly-once WhatsApp delivery, which the provider API cannot guarantee.
- Imports are one database transaction, serialized against other imports and batch deletions. Failures roll back contacts, people, orders, tickets, configuration, audit and scoring together. Uploads are limited to 10 MB and 20,000 ticket rows.
- Cancelled orders stay cancelled when re-imported from older active exports. Existing buyer, event, purchase time, and original batch ownership stay intact. Deleting a later reconciliation batch does not reverse a cancellation or restore contact details; batch deletion removes the rows it owns, not historical updates to shared rows.
- Batch deletion uses locked people and SQL `NOT EXISTS`, including orders with no import batch. Audit and score refresh are part of the same transaction.
- People and composer screens load bounded result pages and SQL facet counts. Dashboard/event counts are SQL aggregates. Person detail reads are scoped. The people directory omits NIK hashes and import ownership. Large exports/campaign preparation still collect the selected audience in memory; streaming/staging would be needed for substantially larger audiences.

## Verification

```sh
npm test
npm run test:db
npx tsc --noEmit
npm run lint
npm run build
```

Database tests use pinned PGlite with the full migration chain and synthetic users/data. They exercise RLS, transaction rollback, cancellation reconciliation, large deletions, queue idempotency/leases, and SQL/application filter parity. PGlite has one database connection; true multi-connection contention and deployed Supabase/PostgREST timeouts still require a staging check. Existing lint warns that TanStack Virtual cannot be memoized by React Compiler.

See `agent-coordination.md` for changes shared with Claude Code.
