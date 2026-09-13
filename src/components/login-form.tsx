"use client";
import { useState } from "react";
import { createClient } from "@/lib/supabase/browser";

export function LoginForm() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const db = createClient();
    if (!db) return;
    setBusy(true); setError(null);
    const { error } = await db.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: `${location.origin}/auth/callback` },
    });
    setBusy(false);
    if (error) setError(error.message);
    else setSent(true);
  }

  if (sent) {
    return <p className="text-xs">Check {email} for a sign-in link.</p>;
  }

  return (
    <form onSubmit={submit}>
      <label className="block text-xs text-muted mb-1" htmlFor="email">Work email</label>
      <input id="email" type="email" required value={email}
             onChange={(e) => setEmail(e.target.value)} className="mb-3" />
      <button type="submit" disabled={busy}
              className="border border-ink px-3 py-1.5 w-full hover:bg-ink hover:text-paper disabled:opacity-40">
        {busy ? "Sending…" : "Email me a sign-in link"}
      </button>
      {error ? <p className="text-signal text-xs mt-2">{error}</p> : null}
    </form>
  );
}
