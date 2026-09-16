"use client";
import { useState, useTransition } from "react";
import { deletePersonByPhone, findPersonByPhone, type PersonLookup } from "@/app/actions";

/**
 * Erasure is irreversible and the number is typed by hand, so one wrong digit
 * would delete a real, unrelated person. The number is resolved to a name (and
 * their order history) first, and only then is deleting offered.
 */
export function DeletePerson() {
  const [phone, setPhone] = useState("");
  const [found, setFound] = useState<PersonLookup | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <div className="max-w-sm">
      <label className="block text-xs text-muted mb-1" htmlFor="erase">Phone number (E.164)</label>
      <input id="erase" value={phone} placeholder="+6288220047866" className="tnum mb-2"
             onChange={(e) => { setPhone(e.target.value); setFound(null); setMessage(null); }} />

      {!found?.ok ? (
        <>
          <button type="button" disabled={!phone.trim() || pending}
                  onClick={() => start(async () => {
                    const res = await findPersonByPhone(phone.trim());
                    setFound(res);
                    setMessage(res.ok ? null : res.error);
                  })}
                  className="rounded-full border border-line px-4 py-2 hover:border-ink disabled:opacity-40">
            {pending ? "Looking up…" : "Find this person"}
          </button>
          {message ? <p className="text-xs mt-2 text-danger">{message}</p> : null}
        </>
      ) : (
        <div className="card border border-danger/30 p-4">
          <p className="mb-1 font-medium">{found.name}</p>
          <p className="text-xs text-muted mb-2 tnum">
            {phone} · {found.orders} order{found.orders === 1 ? "" : "s"}
            {found.lastOrder
              ? ` · last purchase ${new Date(found.lastOrder).toLocaleDateString("en-GB",
                  { day: "2-digit", month: "short", year: "numeric" })}`
              : ""}
          </p>
          <p className="text-xs mb-3">
            Deleting removes this person and every order and ticket attached to them.
            It cannot be undone.
          </p>
          <div className="flex gap-2">
            <button type="button" disabled={pending}
                    onClick={() => start(async () => {
                      const res = await deletePersonByPhone(phone.trim());
                      setFound(null);
                      setMessage(res.ok ? `Deleted ${found.name}.` : res.error);
                      if (res.ok) setPhone("");
                    })}
                    className="rounded-full border border-danger text-danger px-4 py-2 hover:bg-danger hover:text-paper disabled:opacity-40">
              {pending ? "Deleting…" : `Yes, delete ${found.name}`}
            </button>
            <button type="button" onClick={() => { setFound(null); setMessage(null); }}
                    className="rounded-full border border-line px-4 py-2 hover:border-ink">
              Cancel
            </button>
          </div>
        </div>
      )}
      {message && !found ? <p className="text-xs mt-2">{message}</p> : null}
    </div>
  );
}
