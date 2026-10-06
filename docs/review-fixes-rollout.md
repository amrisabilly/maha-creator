# Review fixes and rollout

Production migrations through `20261006060740_audience_queries.sql` were applied on 2026-10-06 (see the coordination handoff log). Authentication dashboard checks remain tracked in Parts 1–2 of `next-steps-plan.md`. No messages were sent during local verification.

## Rollout order

1. Production migration rollout is complete through `audience_queries`. For a fresh environment, apply all migrations in order. Do not rename or rewrite applied migrations; use new timestamped migrations for later changes. No further production migration is authorized by the current Codex task.
2. In Supabase Authentication settings, disable **Allow new users to sign up**. Login now sends `shouldCreateUser: false`; the database trigger also assigns new accounts `pending`, protecting against direct Auth API signup. Invite approved users and have an admin set `profiles.role` to `viewer`, `operator`, or `admin`. Existing roles are preserved: review existing viewers because the previous login flow granted that role automatically.
3. Deploy the application alongside the migrations. Old application versions should not continue writing imports while the new transactional import path rolls out.
4. Configure the Vercel Cron worker as documented in [README](../README.md#campaign-worker). It runs one bounded pass with `CRON_SECRET` authentication and a server-only service key. Keep `CAMPAIGN_WORKER_ENABLED=false` until provider credentials and operator-only test setup are ready. The initial daily schedule supports Hobby; use a minute cadence on Pro/Enterprise. An always-on host can instead run `npm run campaigns:worker` with a process supervisor, or a scheduler can invoke `--once`. The CLI and staff **Continue sending** action are separate delivery paths, not controlled by the Cron enable flag.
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
