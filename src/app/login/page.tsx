import Link from "next/link";
import { hasDatabase } from "@/lib/supabase/config";
import { LoginForm } from "@/components/login-form";
import { MahaMark } from "@/components/nav";

export default function LoginPage() {
  return (
    <main className="min-h-screen grid place-items-center px-6">
      <div className="w-full max-w-sm">
        <span className="block w-14 h-14 mb-5"><MahaMark size={56} /></span>
        <h1 className="font-medium">Maha Creators</h1>
        <p className="text-muted text-xs mb-6">Audience CRM</p>
        {hasDatabase ? <LoginForm /> : (
          <p className="card px-4 py-3 text-xs text-muted">
            No database is connected, so there is nothing to sign in to. The app is running on
            generated demo data — <Link href="/" className="underline">open the dashboard</Link>.
          </p>
        )}
      </div>
    </main>
  );
}
