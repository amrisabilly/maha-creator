import { createClient } from "@/lib/supabase/server";
import { getTemplates, isDemo } from "@/lib/data";
import { emailConfigured, waConfigured } from "@/lib/send";
import { CONFIRM_THRESHOLD_IDR, USD_IDR } from "@/lib/cost";
import { DemoBanner, PageHeader, Table, Td, Th, date, idr } from "@/components/ui";
import { DeletePerson } from "@/components/delete-person";
import { DeleteImportBatch } from "@/components/delete-import-batch";

export default async function SettingsPage() {
  const db = await createClient();
  const [templates, users, audit, batches] = await Promise.all([
    getTemplates(),
    db ? db.from("profiles").select("*").order("created_at").then((r) => r.data ?? []) : [],
    db ? db.from("audit_log").select("*").order("created_at", { ascending: false }).limit(25).then((r) => r.data ?? []) : [],
    db ? db.from("import_batches").select("*").order("created_at", { ascending: false }).limit(10).then((r) => r.data ?? []) : [],
  ]);

  const connections = [
    ["Database", isDemo ? "Not connected — running on demo data" : "Connected", !isDemo],
    ["WhatsApp Business (Cloud API)", waConfigured ? "Connected" : "Not connected — sending disabled", waConfigured],
    ["Email (Resend)", emailConfigured ? "Connected" : "Not connected — sending disabled", emailConfigured],
    ["NIK hash salt", process.env.NIK_HASH_SALT ? "Set" : "Not set — imports are blocked", !!process.env.NIK_HASH_SALT],
  ] as const;

  return (
    <>
      <PageHeader title="Settings" />
      {isDemo ? <DemoBanner /> : null}

      <section className="mb-8">
        <h2 className="text-xs text-muted mb-2">Connections</h2>
        <Table>
          <tbody>
            {connections.map(([name, status, ok]) => (
              <tr key={name}>
                <Td>{name}</Td>
                <Td><span className={ok ? "" : "text-signal"}>{status}</span></Td>
              </tr>
            ))}
          </tbody>
        </Table>
        <p className="text-xs text-muted mt-1">
          All four are environment variables — see <code>.env.example</code>. Secrets are never
          stored in the database or the repository.
        </p>
      </section>

      <section className="mb-8">
        <h2 className="text-xs text-muted mb-2">Cost settings</h2>
        <Table>
          <tbody>
            <tr><Td>Exchange rate used for estimates</Td><Td right tnum>USD 1 = {idr(USD_IDR)}</Td></tr>
            <tr><Td>Typed confirmation required above</Td><Td right tnum>{idr(CONFIRM_THRESHOLD_IDR)}</Td></tr>
          </tbody>
        </Table>
      </section>

      <section className="mb-8">
        <h2 className="text-xs text-muted mb-2">Template library</h2>
        <Table>
          <thead>
            <tr><Th>Name</Th><Th>Channel</Th><Th>Category</Th><Th>Meta status</Th><Th>Meta id</Th></tr>
          </thead>
          <tbody>
            {templates.map((t) => (
              <tr key={t.id}>
                <Td>{t.name}</Td>
                <Td>{t.channel === "wa" ? "WhatsApp" : "Email"}</Td>
                <Td>{t.category ?? "—"}</Td>
                <Td>
                  <span className={t.meta_status === "approved" ? "" : "text-signal"}>
                    {t.meta_status ?? "not submitted"}
                  </span>
                </Td>
                <Td>{t.meta_template_id ?? "—"}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
        <p className="text-xs text-muted mt-1">
          Marketing templates must be approved by Meta before they can be sent.
        </p>
      </section>

      <section className="mb-8">
        <h2 className="text-xs text-muted mb-2">Users and roles</h2>
        {users.length ? (
          <Table>
            <thead><tr><Th>Email</Th><Th>Role</Th><Th right>Added</Th></tr></thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <Td>{u.email}</Td><Td>{u.role}</Td><Td right tnum>{date(u.created_at)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <p className="text-muted text-xs">
            No users — a database connection is needed. New sign-ups are created as{" "}
            <code>viewer</code> and must be promoted by an admin.
          </p>
        )}
      </section>

      <section className="mb-8">
        <h2 className="text-xs text-muted mb-2">Recent imports</h2>
        {batches.length ? (
          <>
          <Table>
            <thead>
              <tr>
                <Th>File</Th><Th right>Rows</Th><Th right>Imported</Th>
                <Th right>NIKs decoded</Th><Th right>New</Th><Th right>Matched</Th><Th right>When</Th>
                <Th right>Undo</Th>
              </tr>
            </thead>
            <tbody>
              {batches.map((b) => (
                <tr key={b.id}>
                  <Td>
                    {b.filename}
                    {b.status && b.status !== "complete" ? (
                      <span className="ml-2 text-xs text-danger">
                        {b.status === "importing" ? "still importing / interrupted" : "failed — delete to clean up"}
                      </span>
                    ) : null}
                  </Td>
                  <Td right tnum>{b.rows_total}</Td>
                  <Td right tnum>{b.rows_imported}</Td>
                  <Td right tnum>{b.nik_decoded}</Td>
                  <Td right tnum>{b.new_people}</Td>
                  <Td right tnum>{b.matched_people}</Td>
                  <Td right tnum>{date(b.created_at)}</Td>
                  <Td right><DeleteImportBatch batchId={b.id} /></Td>
                </tr>
              ))}
            </tbody>
          </Table>
          <p className="text-xs text-muted mt-1">
            Deleting a batch removes the orders (and tickets) it created, and any buyer it alone
            brought into the database. Tiers, sessions, and buyers who also appear elsewhere are
            left in place.
          </p>
          </>
        ) : <p className="text-muted text-xs">No imports yet.</p>}
      </section>

      <section className="mb-8">
        <h2 className="text-xs text-muted mb-2">Erasure request</h2>
        <p className="text-xs text-muted mb-2 max-w-xl">
          Under UU PDP a person can demand deletion. This removes the person and all their
          orders and tickets. Aggregate counts on past import batches are left intact.
        </p>
        <DeletePerson />
      </section>

      <section>
        <h2 className="text-xs text-muted mb-2">Audit log</h2>
        {audit.length ? (
          <Table>
            <thead><tr><Th>Action</Th><Th right>Rows</Th><Th right>When</Th></tr></thead>
            <tbody>
              {audit.map((a) => (
                <tr key={a.id}>
                  <Td>{a.action}</Td>
                  <Td right tnum>{a.row_count ?? "—"}</Td>
                  <Td right tnum>{date(a.created_at)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <p className="text-muted text-xs">
            Nothing logged yet. Exports, campaign sends and deletions all write a row here.
          </p>
        )}
      </section>
    </>
  );
}
