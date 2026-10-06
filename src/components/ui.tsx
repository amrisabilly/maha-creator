import Link from "next/link";
import type { Band } from "@/lib/types";
import { ArrowUpRightIcon } from "@/components/icons";

export const idr = (n: number | null | undefined) =>
  n == null ? "—" : "Rp " + Math.round(n).toLocaleString("id-ID");

/** Headline-sized rupiah: "Rp 265,8 jt", "Rp 1,2 M". Use `idr` wherever the exact figure matters. */
export const idrShort = (n: number | null | undefined) => {
  if (n == null) return "—";
  const [div, unit] = Math.abs(n) >= 1e9 ? [1e9, " M"] : Math.abs(n) >= 1e6 ? [1e6, " jt"] : [1, ""];
  return "Rp " + (n / div).toLocaleString("id-ID", { maximumFractionDigits: div === 1 ? 0 : 1 }) + unit;
};

export const num = (n: number | null | undefined) =>
  n == null ? "—" : n.toLocaleString("id-ID");

export const date = (iso: string | null | undefined) =>
  !iso ? "—" : new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });

/** Page title with an optional small line above it (a date, a breadcrumb). */
export function PageHeader({ title, eyebrow, children }: {
  title: string; eyebrow?: React.ReactNode; children?: React.ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4 pb-6">
      <div className="min-w-0">
        {eyebrow ? <div className="text-xs text-muted mb-1.5">{eyebrow}</div> : null}
        <h1 className="text-[1.75rem] md:text-[2rem] leading-tight font-semibold tracking-tight">{title}</h1>
      </div>
      {children ? <div className="flex flex-wrap items-center gap-3 text-muted">{children}</div> : null}
    </header>
  );
}

const pill = "inline-flex items-center justify-center gap-1.5 rounded-full min-h-10 px-5 text-xs font-medium " +
  "cursor-pointer transition-colors duration-150 disabled:opacity-40 disabled:cursor-not-allowed";

/** The primary action: a solid pill in the ink colour. */
export function PillButton({ href, onClick, children, type = "button" }: {
  href?: string; onClick?: () => void; children: React.ReactNode; type?: "button" | "submit";
}) {
  const cls = `${pill} bg-ink text-paper hover:bg-ink/85`;
  return href ? <Link href={href} className={cls}>{children}</Link>
    : <button type={type} onClick={onClick} className={cls}>{children}</button>;
}

/** Outline counterpart, for secondary actions next to a PillButton. */
export function GhostPillButton({ onClick, children, disabled }: {
  onClick?: () => void; children: React.ReactNode; disabled?: boolean;
}) {
  return (
    <button type="button" onClick={onClick} disabled={disabled}
      className={`${pill} border border-line text-ink hover:border-muted`}>
      {children}
    </button>
  );
}

/**
 * A metric tile: small label, a large numeral, optional trend chip and hint.
 * A tile with a link shows a ↗ in the corner and links into the pre-filtered
 * list behind the number (PRD §10.2). No trend is shown unless there's a
 * real prior-period number to compare against.
 */
export function Stat({ label, value, href, hint, trend }: {
  label: string; value: string; href?: string; hint?: string;
  trend?: { value: string; positive: boolean };
}) {
  const inner = (
    <>
      <div className="flex items-start justify-between gap-2">
        <span className="text-xs text-muted">{label}</span>
        {trend ? (
          <span className={`trend ${trend.positive ? "trend-up" : "trend-down"}`}>
            {trend.positive ? "↑" : "↓"} {trend.value}
          </span>
        ) : href ? (
          <span className="w-8 h-8 -mt-1 -mr-1 rounded-full border border-line flex items-center justify-center
                           text-muted group-hover:text-ink group-hover:border-muted transition-colors">
            <ArrowUpRightIcon className="w-3.5 h-3.5" />
            <span className="sr-only">See details</span>
          </span>
        ) : null}
      </div>
      {/* Long figures ("Rp 356,1 jt") step down a size so they stay on one line in a narrow tile. */}
      <div className={`${value.length > 9 ? "text-[1.75rem] md:text-[2rem]" : "text-[2.25rem] md:text-[2.5rem]"}
                       leading-none font-medium tracking-tight tnum mt-4 whitespace-nowrap`}>{value}</div>
      {hint ? <div className="text-xs text-muted mt-3">{hint}</div> : null}
    </>
  );
  return href ? (
    <Link href={href} className="card group block p-5 hover:border-muted/40 transition-colors">{inner}</Link>
  ) : (
    <div className="card p-5">{inner}</div>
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
      <span className="w-16 h-1.5 rounded-full bg-sunken" aria-hidden>
        <span className="block h-full rounded-full bg-signal" style={{ width: `${score}%` }} />
      </span>
      <span className="text-xs text-muted capitalize">{band}</span>
    </span>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-muted py-10 text-center card border-dashed shadow-none">{children}</p>;
}

export function DemoBanner() {
  return (
    <div className="card px-5 py-3 mb-5 text-xs text-muted shadow-none">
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
      <table className="data-table w-full border-collapse text-left">{children}</table>
    </div>
  );
}

export function Th({ children, right }: { children: React.ReactNode; right?: boolean }) {
  return (
    <th className={`border-b border-line px-5 py-3 text-xs font-medium text-muted whitespace-nowrap ${right ? "text-right" : ""}`}>
      {children}
    </th>
  );
}

export function Td({ children, right, tnum }: {
  children: React.ReactNode; right?: boolean; tnum?: boolean;
}) {
  return (
    <td className={`border-b border-line px-5 py-3 whitespace-nowrap ${right ? "text-right" : ""} ${tnum ? "tnum" : ""}`}>
      {children}
    </td>
  );
}

/**
 * A ring of short radial ticks, filled clockwise to `value` (0–1) — the
 * "working format" dial from the reference. The number in the middle is the
 * figure; the ring only shows the share at a glance.
 */
export function RadialTicks({ value, size = 168, ticks = 72, center, caption, label }: {
  value: number; size?: number; ticks?: number; center: React.ReactNode; caption?: string; label: string;
}) {
  const c = size / 2;
  const filled = Math.round(Math.max(0, Math.min(1, value)) * ticks);
  return (
    <div className="relative inline-flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
        {Array.from({ length: ticks }, (_, i) => {
          const a = (i / ticks) * 2 * Math.PI - Math.PI / 2;
          const on = i < filled;
          const r1 = c * (on ? 0.62 : 0.7);
          const r2 = c * 0.96;
          return (
            <line key={i} x1={c + r1 * Math.cos(a)} y1={c + r1 * Math.sin(a)} x2={c + r2 * Math.cos(a)} y2={c + r2 * Math.sin(a)}
                  stroke={on ? "var(--signal)" : "var(--line)"} strokeWidth={on ? 2 : 1.5} strokeLinecap="round"
                  opacity={on ? 0.45 + 0.55 * (i / Math.max(filled, 1)) : 1} />
          );
        })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-2xl font-medium tnum leading-none">{center}</span>
        {caption ? <span className="text-xs text-muted mt-1">{caption}</span> : null}
      </div>
      <span className="sr-only">{label}</span>
    </div>
  );
}

/**
 * A thin line over a soft fill, for a series over time. Scales to its
 * container's width; the y axis starts at zero so heights stay honest.
 */
export function LineChart({ points, height = 140, label }: {
  points: { x: string; y: number }[]; height?: number; label: string;
}) {
  if (!points.length) return null;
  const w = 600;
  const max = Math.max(...points.map((p) => p.y), 1);
  const step = points.length > 1 ? w / (points.length - 1) : 0;
  const xy = points.map((p, i) => [points.length > 1 ? i * step : w / 2, height - 6 - (p.y / max) * (height - 18)] as const);
  const line = xy.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const peak = points.reduce((best, p, i) => (p.y > points[best].y ? i : best), 0);
  return (
    <figure>
      <svg viewBox={`0 0 ${w} ${height}`} preserveAspectRatio="none" className="w-full" style={{ height }}
           role="img" aria-label={label}>
        <defs>
          <linearGradient id="line-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--signal)" stopOpacity="0.22" />
            <stop offset="100%" stopColor="var(--signal)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={`${line} L${xy.at(-1)![0]},${height} L${xy[0][0]},${height} Z`} fill="url(#line-fill)" />
        <path d={line} fill="none" stroke="var(--signal)" strokeWidth={1.75} vectorEffect="non-scaling-stroke" />
        {points.map((p, i) => (
          <rect key={p.x} x={xy[i][0] - step / 2} y={0} width={Math.max(step, 1)} height={height} fill="transparent">
            <title>{`${p.x}: ${p.y.toLocaleString("id-ID")}`}</title>
          </rect>
        ))}
      </svg>
      <figcaption className="flex justify-between text-xs text-muted mt-2 tnum">
        <span>{points[0].x}</span>
        <span>Peak {points[peak].y.toLocaleString("id-ID")} · {points[peak].x}</span>
        <span>{points.at(-1)!.x}</span>
      </figcaption>
    </figure>
  );
}

/**
 * Circular score gauge — the reference's headline "82 of 100 points" ring.
 * Table rows keep the compact ScoreCell bar; this is for a single-person
 * focal view where the space (and the emphasis) is warranted.
 */
export function ScoreGauge({ score, band, size = 148 }: {
  score: number; band: Band | null; size?: number;
}) {
  return <RadialTicks value={score / 100} size={size} center={score} caption="of 100"
                      label={`Buying power ${score} of 100, ${band ?? "no"} band`} />;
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

/**
 * Several cumulative lines on one axis — sales pace per edition, by days
 * before the show. The newest line is the signal colour; older ones step down
 * in contrast and are dashed, so the comparison reads without a colour key.
 */
export function PaceChart({ series, span, height = 180, label }: {
  series: { id: string; name: string; points: { daysBefore: number; tickets: number }[] }[];
  span: number; height?: number; label: string;
}) {
  if (!series.length) return null;
  const w = 600;
  const max = Math.max(...series.flatMap((s) => s.points.map((p) => p.tickets)), 1);
  const x = (daysBefore: number) => (span ? ((span - daysBefore) / span) * w : w / 2);
  const y = (tickets: number) => height - 6 - (tickets / max) * (height - 18);
  const newest = series.length - 1;
  return (
    <figure>
      <svg viewBox={`0 0 ${w} ${height}`} preserveAspectRatio="none" className="w-full" style={{ height }} role="img" aria-label={label}>
        {[0.25, 0.5, 0.75].map((f) => (
          <line key={f} x1={0} x2={w} y1={y(max * f)} y2={y(max * f)} stroke="var(--line)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        ))}
        {series.map((s, i) => (
          <path key={s.id}
            d={s.points.map((p, j) => `${j ? "L" : "M"}${x(p.daysBefore).toFixed(1)},${y(p.tickets).toFixed(1)}`).join(" ")}
            fill="none" stroke={i === newest ? "var(--signal)" : "var(--muted)"}
            strokeOpacity={i === newest ? 1 : 0.45 + 0.4 * (i / Math.max(newest, 1))}
            strokeDasharray={i === newest ? undefined : "5 4"} strokeWidth={i === newest ? 2 : 1.5}
            vectorEffect="non-scaling-stroke">
            <title>{`${s.name}: ${s.points.at(-1)?.tickets.toLocaleString("id-ID")} tickets`}</title>
          </path>
        ))}
      </svg>
      <figcaption className="flex flex-wrap justify-between gap-2 text-xs text-muted mt-2 tnum">
        <span>{span} days before</span>
        <span className="flex flex-wrap gap-3">
          {series.map((s, i) => (
            <span key={s.id} className="inline-flex items-center gap-1.5">
              <span className={`inline-block w-4 border-t-2 ${i === newest ? "border-signal" : "border-muted border-dashed"}`} aria-hidden />
              {s.name}
            </span>
          ))}
        </span>
        <span>Show day</span>
      </figcaption>
    </figure>
  );
}
