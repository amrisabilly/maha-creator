"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/browser";

export function LoginForm() {
  const router = useRouter();
  const [mode, setMode] = useState<"password" | "link">("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submitPassword(e: React.FormEvent) {
    e.preventDefault();
    const db = createClient();
    if (!db) {
      setError("Authentication is not configured.");
      return;
    }
    setBusy(true); setError(null);
    try {
      const { error } = await db.auth.signInWithPassword({ email, password });
      if (error) setError(error.message);
      else router.push("/");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to sign in. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function submitLink(e: React.FormEvent) {
    e.preventDefault();
    const db = createClient();
    if (!db) {
      setError("Authentication is not configured.");
      return;
    }
    setBusy(true); setError(null);
    try {
      const { error } = await db.auth.signInWithOtp({
        email,
        options: { shouldCreateUser: false, emailRedirectTo: `${location.origin}/auth/callback` },
      });
      if (error) setError(error.message);
      else setSent(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to send a sign-in link. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return <p className="text-xs">Check {email} for a sign-in link.</p>;
  }

  if (mode === "link") {
    return (
      <form onSubmit={submitLink}>
        <label className="block text-xs text-muted mb-1" htmlFor="email">Work email</label>
        <input id="email" type="email" required value={email}
               onChange={(e) => setEmail(e.target.value)} className="mb-3" />
        <button type="submit" disabled={busy}
                className="rounded-full min-h-11 px-5 w-full bg-ink text-paper font-medium hover:bg-ink/85 disabled:opacity-40">
          {busy ? "Sending…" : "Email me a sign-in link"}
        </button>
        {error ? <p className="text-signal text-xs mt-2">{error}</p> : null}
        <button type="button" className="text-xs text-muted underline mt-3"
                onClick={() => { setMode("password"); setError(null); }}>
          Sign in with a password instead
        </button>
      </form>
    );
  }

  return (
    <form onSubmit={submitPassword}>
      <label className="block text-xs text-muted mb-1" htmlFor="email">Work email</label>
      <input id="email" type="email" required value={email} autoComplete="username"
             onChange={(e) => setEmail(e.target.value)} className="mb-3" />
      <label className="block text-xs text-muted mb-1" htmlFor="password">Password</label>
      <input id="password" type="password" required value={password} autoComplete="current-password"
             onChange={(e) => setPassword(e.target.value)} className="mb-3" />
      <button type="submit" disabled={busy}
              className="rounded-full min-h-11 px-5 w-full bg-ink text-paper font-medium hover:bg-ink/85 disabled:opacity-40">
        {busy ? "Signing in…" : "Sign in"}
      </button>
      {error ? <p className="text-signal text-xs mt-2">{error}</p> : null}
      <button type="button" className="text-xs text-muted underline mt-3"
              onClick={() => { setMode("link"); setError(null); }}>
        Email me a sign-in link instead
      </button>
    </form>
  );
}
