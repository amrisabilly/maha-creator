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
    <header className="flex items-baseline justify-between gap-4 border-b border-line pb-3 mb-4">
      <h1 className="text-lg font-medium">{title}</h1>
      {children ? <div className="flex items-center gap-3 text-muted">{children}</div> : null}
    </header>
  );
}

/** Dashboard tile. Every tile links into a pre-filtered list (PRD §10.2). */
export function Stat({ label, value, href, hint }: {
  label: string; value: string; href?: string; hint?: string;
}) {
  const inner = (
    <>
      <div className="text-xs text-muted">{label}</div>
      <div className="text-xl tnum mt-1">{value}</div>
      {hint ? <div className="text-xs text-muted mt-1">{hint}</div> : null}
    </>
  );
  return href ? (
    <Link href={href} className="block border border-line bg-raised p-3 hover:border-ink">{inner}</Link>
  ) : (
    <div className="border border-line bg-raised p-3">{inner}</div>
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
      <span className="w-16 h-1.5 bg-line" aria-hidden>
        <span className="block h-full bg-signal" style={{ width: `${score}%` }} />
      </span>
      <span className="text-xs text-muted capitalize">{band}</span>
    </span>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-muted py-10 text-center border border-line border-dashed">{children}</p>;
}

export function DemoBanner() {
  return (
    <div className="border border-line bg-raised px-3 py-2 mb-4 text-xs text-muted">
      <span className="text-signal font-medium">Demo data.</span>{" "}
      No database is connected, so every figure below is generated and not real.
      Set <code>NEXT_PUBLIC_SUPABASE_URL</code> and apply{" "}
      <code>supabase/migrations</code> to switch to live data.
    </div>
  );
}

export function Table({ children }: { children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto border border-line">
      <table className="w-full border-collapse text-left">{children}</table>
    </div>
  );
}

export function Th({ children, right }: { children: React.ReactNode; right?: boolean }) {
  return (
    <th className={`bg-raised border-b border-line px-3 py-2 text-xs font-medium text-muted whitespace-nowrap ${right ? "text-right" : ""}`}>
      {children}
    </th>
  );
}

export function Td({ children, right, tnum }: {
  children: React.ReactNode; right?: boolean; tnum?: boolean;
}) {
  return (
    <td className={`border-b border-line px-3 py-1.5 whitespace-nowrap ${right ? "text-right" : ""} ${tnum ? "tnum" : ""}`}>
      {children}
    </td>
  );
}
