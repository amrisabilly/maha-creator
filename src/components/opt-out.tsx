"use client";
import { useState, useTransition } from "react";
import { recordOptOut } from "@/app/actions";

export function OptOut() {
  const [contact, setContact] = useState("");
  const [channel, setChannel] = useState<"wa" | "email">("wa");
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <div className="flex flex-wrap items-end gap-2 max-w-xl">
      <div className="flex-1 min-w-48">
        <label className="block text-xs text-muted mb-1" htmlFor="optout-contact">Phone or email</label>
        <input id="optout-contact" value={contact} placeholder="+628… or name@mail.com"
               onChange={(e) => { setContact(e.target.value); setMessage(null); }} />
      </div>
      <div>
        <label className="block text-xs text-muted mb-1" htmlFor="optout-channel">Stop</label>
        <select id="optout-channel" value={channel} onChange={(e) => setChannel(e.target.value as "wa" | "email")}>
          <option value="wa">WhatsApp</option>
          <option value="email">Email</option>
        </select>
      </div>
      <button type="button" disabled={pending || !contact.trim()}
              onClick={() => start(async () => {
                const res = await recordOptOut(contact.trim(), channel);
                setMessage(res.ok ? "Recorded — they're excluded from future sends on this channel." : res.error);
                if (res.ok) setContact("");
              })}
              className="rounded-full border border-line px-4 py-2 hover:border-ink disabled:opacity-40">
        {pending ? "Saving…" : "Record opt-out"}
      </button>
      {message ? <p className="text-xs w-full">{message}</p> : null}
    </div>
  );
}
