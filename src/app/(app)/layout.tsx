import Link from "next/link";
import { Nav, ThemeToggle } from "@/components/nav";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen">
      <aside className="w-56 shrink-0 py-5 flex flex-col">
        <Link href="/" className="px-6 pb-6 block">
          <span className="font-semibold">Maha Creators</span>
          <span className="block text-xs text-muted font-normal">Audience CRM</span>
        </Link>
        <Nav />
        <div className="mt-auto pt-4">
          <ThemeToggle />
        </div>
      </aside>
      <main className="flex-1 min-w-0 px-6 py-5 max-w-[1440px]">{children}</main>
    </div>
  );
}
