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
    <nav className="flex flex-col gap-px" aria-label="Main">
      {LINKS.map(([href, label]) => {
        const active = href === "/" ? path === "/" : path.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`px-3 py-1.5 border-l-2 ${
              active
                ? "border-l-signal text-ink font-medium"
                : "border-l-transparent text-muted hover:text-ink"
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
      className="px-3 py-1.5 text-muted hover:text-ink text-left"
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
