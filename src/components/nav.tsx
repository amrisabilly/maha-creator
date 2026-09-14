"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  ["/", "Dashboard"],
  ["/people", "People"],
  ["/events", "Events"],
  ["/import", "Import"],
  ["/campaigns", "Campaigns"],
  ["/settings", "Settings"],
] as const;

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
