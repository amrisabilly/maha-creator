"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  addCategory, addCity, addType, deleteCategory, deleteCity, deleteType,
  renameCategory, renameCity, renameType, setCategoryTypes, type ActionResult,
} from "@/app/actions";
import type { EventSetup } from "@/lib/types";

/**
 * The lists the event form picks from. Renaming a category changes only its
 * label; renaming a city renames it on every event. Something an event still
 * uses can't be deleted, and the row says so instead of offering it.
 */
export function EventSetupManager({ setup, canEdit }: { setup: EventSetup; canEdit: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<ActionResult>) => start(async () => {
    setError(null);
    const res = await fn();
    if (res.ok) router.refresh(); else setError(res.error);
  });

  return (
    <div className="grid lg:grid-cols-[1fr_1.5fr_1fr] gap-4" aria-busy={pending}>
      {error ? <p role="alert" className="lg:col-span-3 text-danger text-xs">{error}</p> : null}

      <Panel title="Event types" note="Your own segments — Festival, Nightlife, Concert… A series can have several.">
        {setup.types.map((t) => (
          <Row key={t.id} name={t.name} meta={`${t.categories} series`} canEdit={canEdit}
               onRename={(n) => run(() => renameType(t.id, n))}
               onDelete={() => run(() => deleteType(t.id))}
               deleteNote={t.categories ? `Removes it from ${t.categories} series` : undefined} />
        ))}
        {setup.types.length ? null : <Empty>No types yet.</Empty>}
        {canEdit ? <Add placeholder="Festival" onAdd={(n) => run(() => addType(n))} /> : null}
      </Panel>

      <Panel title="Categories (series)" note="Every yearly edition belongs to one. Tick the types each series is.">
        {setup.categories.map((c) => (
          <div key={c.key} className="py-2 border-b border-line last:border-0">
            <Row name={c.label} meta={`${c.events} event${c.events === 1 ? "" : "s"}`} canEdit={canEdit} bare
                 onRename={(n) => run(() => renameCategory(c.key, n))}
                 onDelete={c.events ? undefined : () => run(() => deleteCategory(c.key))} />
            {setup.types.length ? (
              <div className="flex flex-wrap gap-1.5 mt-2" role="group" aria-label={`Event types for ${c.label}`}>
                {setup.types.map((t) => {
                  const on = c.typeIds.includes(t.id);
                  return (
                    <button key={t.id} type="button" disabled={!canEdit || pending} aria-pressed={on}
                            onClick={() => run(() => setCategoryTypes(c.key, on ? c.typeIds.filter((x) => x !== t.id) : [...c.typeIds, t.id]))}
                            className={`rounded-full px-3 min-h-8 text-xs border transition-colors ${on
                              ? "bg-signal text-on-signal border-signal" : "border-line text-muted hover:border-muted"} disabled:cursor-default`}>
                      {t.name}
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>
        ))}
        {canEdit ? <Add placeholder="Get Real" onAdd={(n) => run(() => addCategory(n))} /> : null}
      </Panel>

      <Panel title="Cities" note="Renaming a city renames it on every event that uses it.">
        {setup.cities.map((c) => (
          <Row key={c.name} name={c.name} meta={`${c.events} event${c.events === 1 ? "" : "s"}`} canEdit={canEdit}
               onRename={(n) => run(() => renameCity(c.name, n))}
               onDelete={c.events ? undefined : () => run(() => deleteCity(c.name))} />
        ))}
        {setup.cities.length ? null : <Empty>No cities yet.</Empty>}
        {canEdit ? <Add placeholder="Yogyakarta" onAdd={(n) => run(() => addCity(n))} /> : null}
      </Panel>

      {canEdit ? null : (
        <p className="lg:col-span-3 text-xs text-muted">Only an admin can change these lists.</p>
      )}
    </div>
  );
}

function Panel({ title, note, children }: { title: string; note: string; children: React.ReactNode }) {
  return (
    <section className="card p-5">
      <h3 className="text-sm font-medium">{title}</h3>
      <p className="text-xs text-muted mt-1 mb-3">{note}</p>
      <div className="flex flex-col">{children}</div>
    </section>
  );
}

const Empty = ({ children }: { children: React.ReactNode }) => <p className="text-xs text-muted py-2">{children}</p>;

/** One list entry: its name, renameable in place, and delete when allowed. */
function Row({ name, meta, canEdit, onRename, onDelete, deleteNote, bare }: {
  name: string; meta: string; canEdit: boolean; bare?: boolean; deleteNote?: string;
  onRename: (name: string) => void; onDelete?: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(name);
  const [confirming, setConfirming] = useState(false);
  const cls = `flex items-center gap-2 min-h-12 py-1.5 text-sm ${bare ? "" : "border-b border-line last:border-0"}`;

  if (editing) {
    return (
      <form className={cls} onSubmit={(e) => { e.preventDefault(); if (draft.trim() && draft.trim() !== name) onRename(draft); setEditing(false); }}>
        <input value={draft} onChange={(e) => setDraft(e.target.value)} aria-label={`New name for ${name}`} autoFocus
               onKeyDown={(e) => { if (e.key === "Escape") { setDraft(name); setEditing(false); } }} />
        <button type="submit" className="text-xs font-medium text-signal">Save</button>
        <button type="button" onClick={() => { setDraft(name); setEditing(false); }} className="text-xs text-muted">Cancel</button>
      </form>
    );
  }
  return (
    <div className={cls}>
      <span className="flex-1 min-w-0">
        <span className="block break-words">{name}</span>
        <span className="block text-xs text-muted tnum">{meta}</span>
      </span>
      {canEdit ? (
        confirming ? (
          <span className="flex items-center gap-2 text-xs whitespace-nowrap">
            {deleteNote ? <span className="text-muted">{deleteNote}?</span> : null}
            <button type="button" onClick={() => { setConfirming(false); onDelete?.(); }} className="text-danger font-medium">Delete</button>
            <button type="button" onClick={() => setConfirming(false)} className="text-muted">Keep</button>
          </span>
        ) : (
          <span className="flex items-center gap-3 text-xs">
            <button type="button" onClick={() => setEditing(true)} className="text-muted hover:text-ink">Rename</button>
            {onDelete ? <button type="button" onClick={() => setConfirming(true)} className="text-muted hover:text-danger">Delete</button>
              : <span className="text-muted/60" title="Events still use this">In use</span>}
          </span>
        )
      ) : null}
    </div>
  );
}

function Add({ placeholder, onAdd }: { placeholder: string; onAdd: (name: string) => void }) {
  const [value, setValue] = useState("");
  return (
    <form className="flex gap-2 mt-3" onSubmit={(e) => { e.preventDefault(); if (value.trim()) { onAdd(value); setValue(""); } }}>
      <input value={value} onChange={(e) => setValue(e.target.value)} placeholder={placeholder} aria-label={`Add ${placeholder}`} />
      <button type="submit" disabled={!value.trim()}
              className="rounded-full border border-line px-4 text-xs font-medium hover:border-muted disabled:opacity-40 whitespace-nowrap">
        Add
      </button>
    </form>
  );
}
