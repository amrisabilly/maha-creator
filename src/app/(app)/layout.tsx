import Link from "next/link";
import { Nav, ThemeToggle } from "@/components/nav";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen">
      <aside className="w-48 shrink-0 border-r border-line py-4 flex flex-col">
        <Link href="/" className="px-3 pb-4 font-medium">
          Maha Creators
          <span className="block text-xs text-muted font-normal">Audience CRM</span>
        </Link>
        <Nav />
        <div className="mt-auto pt-4 border-t border-line">
          <ThemeToggle />
        </div>
      </aside>
      <main className="flex-1 min-w-0 px-6 py-4 max-w-[1440px]">{children}</main>
    </div>
  );
}
