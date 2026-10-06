"use client";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { signOut } from "@/app/actions";
import {
  CalendarIcon, HomeIcon, LogoutIcon, MenuIcon, PeopleIcon, SendIcon, SettingsIcon, ThemeIcon, ImportIcon,
} from "@/components/icons";

const LINKS = [
  ["/", "Dashboard", HomeIcon],
  ["/people", "People", PeopleIcon],
  ["/events", "Events", CalendarIcon],
  ["/import", "Import", ImportIcon],
  ["/campaigns", "Campaigns", SendIcon],
  ["/settings", "Settings", SettingsIcon],
] as const;

const isActive = (path: string, href: string) => (href === "/" ? path === "/" : path.startsWith(href));

const circle = "group relative w-12 h-12 shrink-0 rounded-full border flex items-center justify-center cursor-pointer " +
  "transition-colors duration-150";
const idle = "border-line text-muted hover:text-ink hover:border-muted";

/** The Maha mark, transparent: white on the dark theme, black on the light one. */
export function MahaMark({ size }: { size: number }) {
  return (
    <>
      <Image src="/maha-mark-light.png" alt="" width={size} height={size} priority className="only-dark" />
      <Image src="/maha-mark-dark.png" alt="" width={size} height={size} priority className="only-light" />
    </>
  );
}

export function Logo() {
  return (
    <Link href="/" aria-label="Maha Creators — dashboard" className="w-12 h-12 flex items-center justify-center shrink-0">
      <MahaMark size={48} />
    </Link>
  );
}

/** Desktop: a column of circular icon buttons, each with a hover/focus label. */
export function Rail() {
  const path = usePathname();
  return (
    <nav className="flex flex-col items-center gap-3" aria-label="Main">
      {LINKS.map(([href, label, Icon]) => {
        const active = isActive(path, href);
        return (
          <Link key={href} href={href} aria-label={label} aria-current={active ? "page" : undefined}
                className={`${circle} ${active ? "bg-ink text-paper border-ink" : idle}`}>
            <Icon />
            <span className="rail-tip" aria-hidden="true">{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

/** Theme switch. Dark is the default; the choice is remembered per browser. */
function useTheme() {
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  useEffect(() => {
    // Read once after mount: the server can't know the stored theme.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTheme(document.documentElement.dataset.theme === "light" ? "light" : "dark");
  }, []);
  const toggle = () => {
    const next = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("theme", next); } catch {}
    setTheme(next);
  };
  return { theme, toggle, label: theme === "dark" ? "Switch to light theme" : "Switch to dark theme" };
}

export function RailFooter() {
  const { toggle, label } = useTheme();
  return (
    <div className="flex flex-col items-center gap-3">
      <button type="button" onClick={toggle} aria-label={label} className={`${circle} ${idle}`}>
        <ThemeIcon />
        <span className="rail-tip" aria-hidden="true">{label}</span>
      </button>
      <form action={signOut}>
        <button type="submit" aria-label="Sign out" className={`${circle} border-signal/40 text-signal hover:bg-signal/10`}>
          <LogoutIcon />
          <span className="rail-tip" aria-hidden="true">Sign out</span>
        </button>
      </form>
    </div>
  );
}

/** Rows with icon and label, for the phone menu. */
function NavList() {
  const path = usePathname();
  return (
    <nav className="flex flex-col gap-1 px-3" aria-label="Main">
      {LINKS.map(([href, label, Icon]) => {
        const active = isActive(path, href);
        return (
          <Link key={href} href={href} aria-current={active ? "page" : undefined}
                className={`flex items-center gap-3 px-3 min-h-11 rounded-full text-sm ${
                  active ? "bg-ink text-paper font-medium" : "text-muted hover:bg-sunken hover:text-ink"}`}>
            <Icon className="w-[18px] h-[18px]" />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

/**
 * Phones get a top bar and a slide-in menu instead of the rail. The menu
 * closes when a link is tapped, on Escape and on tapping outside it, and
 * hands focus back to its button.
 */
export function MobileNav() {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const { toggle, label } = useTheme();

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
      <header className="flex items-center justify-between px-4 py-3">
        <span className="flex items-center gap-3">
          <Logo />
          <span className="font-semibold">Maha Creators</span>
        </span>
        <button ref={button} type="button" onClick={() => setOpen(true)} aria-label="Open menu"
                aria-expanded={open} aria-controls="mobile-menu" className={`${circle} ${idle}`}>
          <MenuIcon />
        </button>
      </header>
      {open ? (
        <div className="fixed inset-0 z-50">
          <button type="button" aria-label="Close menu" onClick={() => setOpen(false)}
                  className="absolute inset-0 bg-black/60" />
          <div ref={panel} id="mobile-menu" role="dialog" aria-modal="true" aria-label="Menu"
               onClick={(e) => { if ((e.target as HTMLElement).closest("a")) setOpen(false); }}
               className="absolute inset-y-0 left-0 w-72 max-w-[85vw] bg-raised border-r border-line py-5 flex flex-col">
            <div className="px-5 pb-6 flex items-center justify-between">
              <span>
                <span className="font-semibold">Maha Creators</span>
                <span className="block text-xs text-muted">Audience CRM</span>
              </span>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close menu"
                      className="w-11 h-11 rounded-full text-muted hover:text-ink text-xl leading-none">×</button>
            </div>
            <NavList />
            <div className="mt-auto px-3 pt-4 flex flex-col gap-1">
              <button type="button" onClick={toggle}
                      className="flex items-center gap-3 px-3 min-h-11 rounded-full text-sm text-muted hover:bg-sunken hover:text-ink">
                <ThemeIcon className="w-[18px] h-[18px]" />
                {label}
              </button>
              <form action={signOut}>
                <button type="submit"
                        className="w-full flex items-center gap-3 px-3 min-h-11 rounded-full text-sm text-signal hover:bg-signal/10">
                  <LogoutIcon className="w-[18px] h-[18px]" />
                  Sign out
                </button>
              </form>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
