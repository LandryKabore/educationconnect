import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

export type DateRange = { from: string; to: string };
export type DatePreset = "all" | "today" | "week" | "month" | "last7" | "last30" | "custom";

const LABELS: Record<DatePreset, string> = {
  all: "Toutes les dates",
  today: "Aujourd’hui",
  week: "Cette semaine",
  month: "Ce mois-ci",
  last7: "7 derniers jours",
  last30: "30 derniers jours",
  custom: "Entre deux dates…",
};

function iso(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function presetRange(p: DatePreset): DateRange {
  const now = new Date();
  const ago = (n: number) => {
    const d = new Date(now);
    d.setDate(now.getDate() - n);
    return d;
  };
  if (p === "today") return { from: iso(now), to: iso(now) };
  if (p === "last7") return { from: iso(ago(6)), to: iso(now) };
  if (p === "last30") return { from: iso(ago(29)), to: iso(now) };
  if (p === "week") {
    const monday = ago((now.getDay() + 6) % 7);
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

/** Which preset a range is, if any (a deep link or a reload keeps its name). */
function presetOf(value: DateRange, presets: DatePreset[]): DatePreset {
  for (const p of presets) {
    if (p === "custom") continue;
    const r = presetRange(p);
    if (r.from === value.from && r.to === value.to) return p;
  }
  return presets.includes("custom") ? "custom" : presets[0];
}

/**
 * « Dates [Toutes les dates ▾] », the same dropdown on every page that filters by date,
 * with « du … au … » next to it for « Entre deux dates… ».
 */
export function DateRangeFilter({
  value,
  onChange,
  presets = ["all", "week", "month", "custom"],
  label = "Dates",
  large = false,
}: {
  value: DateRange;
  onChange: (r: DateRange) => void;
  /** the choices, in order */
  presets?: DatePreset[];
  label?: string;
  /** form-sized (h-10) instead of the compact filter-bar size */
  large?: boolean;
}) {
  const [preset, setPreset] = useState<DatePreset>(() => presetOf(value, presets));
  // changed from outside (« Effacer les filtres », a link): show the matching choice
  useEffect(() => {
    setPreset((current) => {
      if (current === "custom" && !value.from && !value.to && !presets.includes("all")) return current;
      const match = presets.find((p) => p !== "custom" && presetRange(p).from === value.from && presetRange(p).to === value.to);
      return match ?? (current === "custom" ? current : presets.includes("custom") ? "custom" : current);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value.from, value.to]);
  const pick = (p: DatePreset) => {
    setPreset(p);
    if (p !== "custom") onChange(presetRange(p));
  };
  const input = cn(
    "rounded border border-slate-200 bg-white px-2 text-sm text-slate-800 dark:border-[var(--border)] dark:bg-[var(--surface)] dark:text-slate-100",
    large ? "h-10" : "h-8",
  );
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
        {label}
        <select value={preset} onChange={(e) => pick(e.target.value as DatePreset)} className={cn(input, "font-normal")}>
          {presets.map((p) => (
            <option key={p} value={p}>
              {LABELS[p]}
            </option>
          ))}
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
