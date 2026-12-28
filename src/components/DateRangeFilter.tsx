import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

export type DateRange = { from: string; to: string };
type Preset = "all" | "week" | "month" | "custom";

function iso(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function presetRange(p: Preset): DateRange {
  const now = new Date();
  if (p === "week") {
    const monday = new Date(now);
    monday.setDate(now.getDate() - ((now.getDay() + 6) % 7));
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);
    return { from: iso(monday), to: iso(sunday) };
  }
  if (p === "month") {
    return { from: iso(new Date(now.getFullYear(), now.getMonth(), 1)), to: iso(new Date(now.getFullYear(), now.getMonth() + 1, 0)) };
  }
  return { from: "", to: "" };
}

/** True when [start, end] touches the range (empty bounds are open). */
export function inDateRange(range: DateRange, start: string | null | undefined, end?: string | null) {
  if (!range.from && !range.to) return true;
  if (!start) return false;
  const last = end || start;
  if (range.from && last < range.from) return false;
  if (range.to && start > range.to) return false;
  return true;
}

/** « Dates : [Toutes les dates ▾] », with Du / Au for « Entre deux dates… ». */
export function DateRangeFilter({ value, onChange }: { value: DateRange; onChange: (r: DateRange) => void }) {
  const [preset, setPreset] = useState<Preset>(value.from || value.to ? "custom" : "all");
  // cleared from outside (« Effacer les filtres »): back to « Toutes »
  useEffect(() => {
    if (!value.from && !value.to) setPreset((p) => (p === "week" || p === "month" || p === "custom" ? "all" : p));
  }, [value]);
  const pick = (p: Preset) => {
    setPreset(p);
    if (p !== "custom") onChange(presetRange(p));
  };
  const input =
    "h-8 rounded border border-slate-200 bg-white px-2 text-sm text-slate-800 dark:border-[var(--border)] dark:bg-[var(--surface)] dark:text-slate-100";
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {/* a dropdown like its neighbours (Matière, Enseignant), not a second row of buttons */}
      <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
        Dates
        <select
          value={preset}
          onChange={(e) => pick(e.target.value as Preset)}
          className={cn(input, "font-normal")}
        >
          <option value="all">Toutes les dates</option>
          <option value="week">Cette semaine</option>
          <option value="month">Ce mois-ci</option>
          <option value="custom">Entre deux dates…</option>
        </select>
      </label>
      {preset === "custom" ? (
        <span className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
          du
          <input type="date" value={value.from} max={value.to || undefined} onChange={(e) => onChange({ ...value, from: e.target.value })} className={input} aria-label="Du" />
          au
          <input type="date" value={value.to} min={value.from || undefined} onChange={(e) => onChange({ ...value, to: e.target.value })} className={input} aria-label="Au" />
        </span>
      ) : null}
    </div>
  );
}
