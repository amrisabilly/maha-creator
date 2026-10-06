"use client";
import { ATTENDANCE, ATTENDANCE_LABEL, type Filters } from "@/lib/types";
import { num } from "@/components/ui";

export type SentCampaign = { id: string; name: string; sent_at: string | null };

/**
 * Filters shared by People and the campaign composer: gate attendance and
 * campaigns received. Attendance is scoped to the events selected under
 * "Bought this event", or to every event when none are.
 */
export function AudienceExtraFilters({ f, setF, count, campaigns }: {
  f: Filters; setF: (next: Filters) => void;
  count: (group: string, value: string) => number;
  campaigns: SentCampaign[];
}) {
  const scoped = !!f.events?.length;
  return (
    <>
      <fieldset className="mb-4">
        <legend className="text-muted mb-1">Gate scan {scoped ? "(selected events)" : ""}</legend>
        <div className="flex flex-col gap-0.5">
          <Radio name="attendance" label="Anyone" on={!f.attendance} onChange={() => setF({ ...f, attendance: undefined })} />
          {ATTENDANCE.map((a) => (
            <Radio key={a} name="attendance" label={ATTENDANCE_LABEL[a]} on={f.attendance === a}
              count={count("attendance", a)} onChange={() => setF({ ...f, attendance: a })} />
          ))}
          <span className="text-muted leading-snug mt-1">
            Only events that scanned tickets at the gate can tell who came. Others count as &ldquo;no scan data&rdquo;.
          </span>
        </div>
      </fieldset>

      {campaigns.length ? (
        <fieldset className="mb-4">
          <legend className="text-muted mb-1">Received campaign</legend>
          <div className="flex flex-col gap-0.5">
            {campaigns.map((c) => {
              const on = !!f.campaigns?.includes(c.id);
              const next = on ? f.campaigns!.filter((x) => x !== c.id) : [...(f.campaigns ?? []), c.id];
              return (
                <label key={c.id} className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={on} className="w-3 h-3 accent-[var(--signal)]"
                    onChange={() => setF({ ...f, campaigns: next.length ? next : undefined })} />
                  <span className={`truncate ${on ? "text-ink" : "text-muted"}`} title={c.name}>{c.name}</span>
                  <span className="ml-auto tnum text-muted shrink-0">{num(count("campaigns", c.id))}</span>
                </label>
              );
            })}
          </div>
        </fieldset>
      ) : null}
    </>
  );
}

function Radio({ name, label, on, count, onChange }: {
  name: string; label: string; on: boolean; count?: number; onChange: () => void;
}) {
  return (
    <label className={`flex items-center gap-2 cursor-pointer ${count === 0 && !on ? "opacity-40" : ""}`}>
      <input type="radio" name={name} checked={on} onChange={onChange} className="w-3 h-3 accent-[var(--signal)]" />
      <span className={`truncate ${on ? "text-ink" : "text-muted"}`}>{label}</span>
      {count === undefined ? null : <span className="ml-auto tnum text-muted shrink-0">{num(count)}</span>}
    </label>
  );
}
