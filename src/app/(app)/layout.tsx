import { Logo, MobileNav, Rail, RailFooter } from "@/components/nav";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col md:flex-row min-h-screen">
      <MobileNav />
      <aside className="hidden md:flex w-24 shrink-0 flex-col items-center gap-8 py-6 sticky top-0 h-screen">
        <Logo />
        <Rail />
        <div className="mt-auto"><RailFooter /></div>
      </aside>
      <main className="flex-1 min-w-0 px-4 md:pl-2 md:pr-8 py-6 max-w-[1440px]">{children}</main>
    </div>
  );
}
