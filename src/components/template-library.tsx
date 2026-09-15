"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteTemplate, saveTemplate } from "@/app/actions";
import type { Template } from "@/lib/types";
import { Table, Td, Th } from "@/components/ui";

export function TemplateLibrary({ templates }: { templates: Template[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState<Template | "new" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function remove(t: Template) {
    if (!confirm(`Delete the template "${t.name}"?`)) return;
    setError(null);
    start(async () => {
      const res = await deleteTemplate(t.id);
      if (res.ok) router.refresh();
      else setError(res.error);
    });
  }

  return (
    <>
      {templates.length ? (
        <Table>
          <thead>
            <tr><Th>Name</Th><Th>Channel</Th><Th>Category</Th><Th>Meta status</Th><Th right>{""}</Th></tr>
          </thead>
          <tbody>
            {templates.map((t) => (
              <tr key={t.id}>
                <Td>{t.name}</Td>
                <Td>{t.channel === "wa" ? `WhatsApp · ${t.meta_template_id ?? "no Meta name"}` : "Email"}</Td>
                <Td>{t.category ?? "—"}</Td>
                <Td>
                  {t.channel === "wa" ? (
                    <span className={t.meta_status === "approved" ? "" : "text-signal"}>
                      {t.meta_status ?? "not submitted"}
                    </span>
                  ) : "—"}
                </Td>
                <Td right>
                  <span className="flex gap-3 justify-end text-xs">
                    <button type="button" className="underline" onClick={() => setEditing(t)}>Edit</button>
                    <button type="button" className="underline text-danger" disabled={pending}
                            onClick={() => remove(t)}>Delete</button>
                  </span>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      ) : <p className="text-muted text-xs">No templates yet — campaigns need at least one.</p>}
      {error ? <p className="text-danger text-xs mt-1">{error}</p> : null}

      {editing ? (
        <TemplateForm
          key={editing === "new" ? "new" : editing.id}
          template={editing === "new" ? undefined : editing}
          onDone={() => { setEditing(null); router.refresh(); }}
          onCancel={() => setEditing(null)}
        />
      ) : (
        <button type="button" onClick={() => setEditing("new")}
          className="mt-3 rounded-full bg-ink text-paper px-4 py-2 text-xs font-medium hover:opacity-90">
          New template
        </button>
      )}
    </>
  );
}

function TemplateForm({ template, onDone, onCancel }: {
  template?: Template; onDone: () => void; onCancel: () => void;
}) {
  const [channel, setChannel] = useState<"wa" | "email">(template?.channel ?? "wa");
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();

  function submit(form: FormData) {
    setError(null);
    start(async () => {
      const res = await saveTemplate(template?.id ?? null, form);
      if (res.ok) onDone();
      else setError(res.error);
    });
  }

  return (
    <form action={submit} className="card p-4 mt-3 grid sm:grid-cols-2 gap-3">
      <Field label="Channel" htmlFor="tpl-channel">
        <select id="tpl-channel" name="channel" value={channel}
                onChange={(e) => setChannel(e.target.value as "wa" | "email")}>
          <option value="wa">WhatsApp</option>
          <option value="email">Email</option>
        </select>
      </Field>
      <Field label="Name" htmlFor="tpl-name">
        <input id="tpl-name" name="name" required defaultValue={template?.name}
               placeholder="COS 26 presale" />
      </Field>
      <Field label="Category" htmlFor="tpl-category"
             hint={channel === "wa" ? "Must match the category Meta approved — it sets the price" : undefined}>
        <select id="tpl-category" name="category" defaultValue={template?.category ?? "marketing"}>
          <option value="marketing">marketing</option>
          <option value="utility">utility</option>
        </select>
      </Field>

      {channel === "wa" ? (
        <>
          <Field label="Meta template name" htmlFor="tpl-meta"
                 hint="Exactly as in WhatsApp Manager, e.g. cos26_presale">
            <input id="tpl-meta" name="meta_template_id" required defaultValue={template?.meta_template_id}
                   pattern="[a-z0-9_]+" placeholder="cos26_presale" />
          </Field>
          <Field label="Language code" htmlFor="tpl-lang" hint="id, en, en_US…">
            <input id="tpl-lang" name="language" defaultValue={template?.language ?? "id"} />
          </Field>
          <Field label="Meta status" htmlFor="tpl-status" hint="Only approved templates can be sent">
            <select id="tpl-status" name="meta_status" defaultValue={template?.meta_status ?? "pending"}>
              <option value="pending">pending</option>
              <option value="approved">approved</option>
              <option value="rejected">rejected</option>
            </select>
          </Field>
        </>
      ) : (
        <Field label="Subject" htmlFor="tpl-subject">
          <input id="tpl-subject" name="subject" required defaultValue={template?.subject}
                 placeholder="Presale {{event}} dibuka" />
        </Field>
      )}

      <div className="sm:col-span-2">
        <Field label="Body" htmlFor="tpl-body"
               hint={channel === "wa"
                 ? "Paste the approved text, replacing {{1}}, {{2}}… with {{name}}, {{event}} or {{tier}} in the same order."
                 : "Plain text. Fields: {{name}} {{event}} {{tier}}. An unsubscribe line is added automatically."}>
          <textarea id="tpl-body" name="body" required rows={5} defaultValue={template?.body}
                    className="w-full" placeholder="Halo {{name}}, presale {{event}} sudah dibuka!" />
        </Field>
      </div>

      <div className="sm:col-span-2 flex items-center gap-3 pt-1">
        <button type="submit" disabled={busy}
          className="rounded-full bg-ink text-paper px-4 py-2 text-xs font-medium hover:opacity-90 disabled:opacity-40">
          {busy ? "Saving…" : template ? "Save changes" : "Create template"}
        </button>
        <button type="button" onClick={onCancel} className="text-xs text-muted underline">Cancel</button>
        {error ? <p className="text-danger text-xs">{error}</p> : null}
      </div>
    </form>
  );
}

function Field({ label, htmlFor, hint, children }: {
  label: string; htmlFor: string; hint?: string; children: React.ReactNode;
}) {
  return (
    <div>
      <label className="block text-xs text-muted mb-1" htmlFor={htmlFor}>{label}</label>
      {children}
      {hint ? <p className="text-xs text-muted mt-1">{hint}</p> : null}
    </div>
  );
}
