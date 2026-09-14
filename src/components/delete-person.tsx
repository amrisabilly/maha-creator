"use client";
import { useState, useTransition } from "react";
import { deletePersonByPhone } from "@/app/actions";

export function DeletePerson() {
  const [phone, setPhone] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <div className="max-w-sm">
      <label className="block text-xs text-muted mb-1" htmlFor="erase">Phone number (E.164)</label>
      <input id="erase" value={phone} placeholder="+6288220047866" className="tnum mb-2"
             onChange={(e) => { setPhone(e.target.value); setConfirming(false); setMessage(null); }} />

      {!confirming ? (
        <button type="button" disabled={!phone.trim()}
                onClick={() => setConfirming(true)}
                className="rounded-full border border-danger text-danger px-4 py-2 hover:bg-danger hover:text-paper disabled:opacity-40">
          Delete this person
        </button>
      ) : (
        <div className="card border border-danger/30 p-4">
          <p className="text-xs mb-2">
            This permanently deletes {phone} and every order and ticket attached to them.
            It cannot be undone.
          </p>
          <div className="flex gap-2">
            <button type="button" disabled={pending}
                    onClick={() => start(async () => {
                      const res = await deletePersonByPhone(phone.trim());
                      setConfirming(false);
                      setMessage(res.ok ? `Deleted ${phone}.` : res.error);
                      if (res.ok) setPhone("");
                    })}
                    className="rounded-full border border-danger text-danger px-4 py-2 hover:bg-danger hover:text-paper">
              {pending ? "Deleting…" : "Yes, delete permanently"}
            </button>
            <button type="button" onClick={() => setConfirming(false)}
                    className="rounded-full border border-line px-4 py-2 hover:border-ink">
              Cancel
            </button>
          </div>
        </div>
      )}
      {message ? <p className="text-xs mt-2">{message}</p> : null}
    </div>
  );
}
