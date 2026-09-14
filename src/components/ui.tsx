import Link from "next/link";
import type { Band } from "@/lib/types";

export const idr = (n: number | null | undefined) =>
  n == null ? "—" : "Rp " + Math.round(n).toLocaleString("id-ID");

export const num = (n: number | null | undefined) =>
  n == null ? "—" : n.toLocaleString("id-ID");

export const date = (iso: string | null | undefined) =>
  !iso ? "—" : new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });

export function PageHeader({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <header className="flex items-baseline justify-between gap-4 pb-4 mb-6">
      <h1 className="text-xl font-semibold">{title}</h1>
      {children ? <div className="flex items-center gap-3 text-muted">{children}</div> : null}
    </header>
  );
}

/** A dark pill button — Orbit's "Export" / "Customize Widget" treatment. */
export function PillButton({ href, onClick, children, type = "button" }: {
  href?: string; onClick?: () => void; children: React.ReactNode; type?: "button" | "submit";
}) {
  const cls = "inline-flex items-center gap-1.5 rounded-full bg-ink text-paper px-4 py-2 text-xs font-medium hover:opacity-90";
  return href ? <Link href={href} className={cls}>{children}</Link>
    : <button type={type} onClick={onClick} className={cls}>{children}</button>;
}

/** Outline counterpart, for secondary actions next to a PillButton. */
export function GhostPillButton({ onClick, children, disabled }: {
  onClick?: () => void; children: React.ReactNode; disabled?: boolean;
}) {
  return (
    <button type="button" onClick={onClick} disabled={disabled}
      className="inline-flex items-center gap-1.5 rounded-full border border-line px-4 py-2 text-xs font-medium hover:border-ink disabled:opacity-40">
      {children}
    </button>
  );
}

/**
 * Dashboard tile in the Orbit style: label, big number, optional trend chip,
 * optional "See details" link. Every tile links into a pre-filtered list
 * (PRD §10.2). No trend is shown unless there's a real prior-period number to
 * compare against — a fabricated delta would be worse than none.
 */
export function Stat({ label, value, href, hint, trend }: {
  label: string; value: string; href?: string; hint?: string;
  trend?: { value: string; positive: boolean };
}) {
  const inner = (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-muted">{label}</span>
        {trend ? (
          <span className={`trend ${trend.positive ? "trend-up" : "trend-down"}`}>
            {trend.positive ? "↑" : "↓"} {trend.value}
          </span>
        ) : null}
      </div>
      <div className="text-2xl font-semibold tnum mt-2">{value}</div>
      {hint ? <div className="text-xs text-muted mt-2">{hint}</div> : null}
      {href ? <div className="text-xs text-signal mt-2 font-medium">See details →</div> : null}
    </>
  );
  return href ? (
    <Link href={href} className="card block p-4 hover:shadow-none transition-shadow">{inner}</Link>
  ) : (
    <div className="card p-4">{inner}</div>
  );
}

/**
 * The one place `signal` appears in a table: a score readable at a glance down
 * 900 rows (PRD §10.1).
 */
export function ScoreCell({ score, band }: { score: number | null; band: Band | null }) {
  if (score == null) return <span className="text-muted">—</span>;
  return (
    <span className="inline-flex items-center gap-2">
      <span className="tnum w-6 text-right">{score}</span>
      <span className="w-16 h-1.5 rounded-full bg-line" aria-hidden>
        <span className="block h-full rounded-full bg-signal" style={{ width: `${score}%` }} />
      </span>
      <span className="text-xs text-muted capitalize">{band}</span>
    </span>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-muted py-10 text-center card border border-dashed border-line shadow-none">{children}</p>;
}

export function DemoBanner() {
  return (
    <div className="card px-4 py-2.5 mb-4 text-xs text-muted shadow-none border border-line">
      <span className="text-signal font-medium">Demo data.</span>{" "}
      No database is connected, so every figure below is generated and not real.
      Set <code>NEXT_PUBLIC_SUPABASE_URL</code> and apply{" "}
      <code>supabase/migrations</code> to switch to live data.
    </div>
  );
}

export function Table({ children }: { children: React.ReactNode }) {
  return (
    <div className="card overflow-x-auto">
      <table className="w-full border-collapse text-left">{children}</table>
    </div>
  );
}

export function Th({ children, right }: { children: React.ReactNode; right?: boolean }) {
  return (
    <th className={`border-b border-line px-4 py-2.5 text-xs font-medium text-muted whitespace-nowrap ${right ? "text-right" : ""}`}>
      {children}
    </th>
  );
}

export function Td({ children, right, tnum }: {
  children: React.ReactNode; right?: boolean; tnum?: boolean;
}) {
  return (
    <td className={`border-b border-line px-4 py-2 whitespace-nowrap ${right ? "text-right" : ""} ${tnum ? "tnum" : ""}`}>
      {children}
    </td>
  );
}

/**
 * Circular score gauge — the reference's headline "82 of 100 points" ring.
 * Table rows keep the compact ScoreCell bar; this is for a single-person
 * focal view where the space (and the emphasis) is warranted.
 */
export function ScoreGauge({ score, band, size = 132 }: {
  score: number; band: Band | null; size?: number;
}) {
  const stroke = 10;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const filled = Math.max(0, Math.min(100, score)) / 100 * c;
  return (
    <div className="relative inline-flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
        <g transform={`rotate(-90 ${size / 2} ${size / 2})`}>
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--line)" strokeWidth={stroke} />
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--signal)" strokeWidth={stroke}
            strokeDasharray={`${filled} ${c - filled}`} strokeLinecap="round" />
        </g>
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-2xl font-semibold tnum">{score}</span>
        <span className="text-[10px] text-muted">of 100 points</span>
      </div>
      <span className="sr-only">Buying power {score} of 100, {band} band</span>
    </div>
  );
}

/** A quiet inline spinner — used wherever the operator is waiting on a request. */
export function Spinner({ className = "" }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={`inline-block w-3.5 h-3.5 rounded-full border-2 border-line border-t-signal animate-spin ${className}`}
    />
  );
}
