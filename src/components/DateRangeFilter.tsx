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

/** « Dates : Toutes · Cette semaine · Ce mois · Choisir… » with Du / Au when choosing. */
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
  const btn = (p: Preset, label: string) => (
    <button
      key={p}
      type="button"
      onClick={() => pick(p)}
      className={cn(
        "rounded px-2.5 py-1 text-xs font-medium transition",
        preset === p ? "bg-brand-700 text-white" : "bg-white text-slate-600 hover:text-brand-800 dark:bg-[var(--surface)] dark:text-slate-300",
      )}
    >
      {label}
    </button>
  );
  const input =
    "h-8 rounded border border-slate-200 bg-white px-2 text-sm text-slate-800 dark:border-[var(--border)] dark:bg-[var(--surface)] dark:text-slate-100";
  return (
    <div className="flex flex-wrap items-center gap-1">
      <span className="mr-1 text-xs font-semibold text-slate-500">Dates</span>
      {btn("all", "Toutes")}
      {btn("week", "Cette semaine")}
      {btn("month", "Ce mois")}
      {btn("custom", "Choisir…")}
      {preset === "custom" ? (
        <span className="ml-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
          du
          <input type="date" value={value.from} max={value.to || undefined} onChange={(e) => onChange({ ...value, from: e.target.value })} className={input} aria-label="Du" />
          au
          <input type="date" value={value.to} min={value.from || undefined} onChange={(e) => onChange({ ...value, to: e.target.value })} className={input} aria-label="Au" />
        </span>
      ) : null}
    </div>
  );
}
