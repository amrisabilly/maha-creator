"use client";

export function EventMatchSelect({ value, onChange }: {
  value: "any" | "all";
  onChange: (value: "any" | "all") => void;
}) {
  return (
    <label className="block text-xs text-muted mb-2">
      Match selected events
      <select className="input mt-1 w-full" value={value}
        onChange={(event) => onChange(event.target.value === "all" ? "all" : "any")}>
        <option value="any">Any selected event (OR)</option>
        <option value="all">All selected events (AND)</option>
      </select>
    </label>
  );
}
