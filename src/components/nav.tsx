"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

const LINKS = [
  ["/", "Dashboard"],
  ["/people", "People"],
  ["/events", "Events"],
  ["/import", "Import"],
  ["/campaigns", "Campaigns"],
  ["/settings", "Settings"],
] as const;

/**
 * Phones get a top bar and a slide-in menu instead of the sidebar, which would
 * otherwise take most of a 375px screen. The menu closes when a link is tapped,
 * on Escape and on tapping outside it, and hands focus back to its button.
 */
export function MobileNav() {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    panel.current?.querySelector("a")?.focus();
    const trigger = button.current;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
      trigger?.focus();
    };
  }, [open]);

  return (
    <div className="md:hidden">
      <header className="flex items-center justify-between px-4 py-3 border-b border-line">
        <Link href="/" className="font-semibold">Maha Creators</Link>
        <button
          ref={button}
          type="button"
          onClick={() => setOpen(true)}
          aria-expanded={open}
          aria-controls="mobile-menu"
          className="px-3 py-1.5 rounded-xl text-sm text-muted hover:bg-line/60 hover:text-ink"
        >
          Menu
        </button>
      </header>
      {open ? (
        <div className="fixed inset-0 z-50">
          <button type="button" aria-label="Close menu" onClick={() => setOpen(false)}
                  className="absolute inset-0 bg-ink/40" />
          <div ref={panel} id="mobile-menu" role="dialog" aria-modal="true" aria-label="Menu"
               onClick={(e) => { if ((e.target as HTMLElement).closest("a")) setOpen(false); }}
               className="absolute inset-y-0 left-0 w-64 max-w-[80vw] bg-paper py-5 flex flex-col shadow-xl">
            <div className="px-6 pb-6 flex items-start justify-between">
              <span>
                <span className="font-semibold">Maha Creators</span>
                <span className="block text-xs text-muted">Audience CRM</span>
              </span>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close menu"
                      className="text-muted hover:text-ink px-2 -mr-2 text-lg leading-none">×</button>
            </div>
            <Nav />
            <div className="mt-auto pt-4"><ThemeToggle /></div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function Nav() {
  const path = usePathname();
  return (
    <nav className="flex flex-col gap-1 px-3" aria-label="Main">
      {LINKS.map(([href, label]) => {
        const active = href === "/" ? path === "/" : path.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`px-3 py-2 rounded-xl text-sm ${
              active
                ? "bg-signal/10 text-signal font-medium"
                : "text-muted hover:bg-line/60 hover:text-ink"
            }`}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

export function ThemeToggle() {
  return (
    <button
      type="button"
      className="mx-3 px-3 py-2 rounded-xl text-muted hover:bg-line/60 hover:text-ink text-left text-sm"
      onClick={() => {
        const root = document.documentElement;
        const next = root.dataset.theme === "dark" ? "light" : "dark";
        root.dataset.theme = next;
        try { localStorage.setItem("theme", next); } catch {}
      }}
    >
      Toggle theme
    </button>
  );
}
