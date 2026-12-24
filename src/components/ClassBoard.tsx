import { useMemo } from "react";
import { Link } from "react-router-dom";
import { Check, Plus, X } from "lucide-react";
import type { ClassSection } from "@/lib/types";
import { CLASS_CATALOG, CLASS_CATEGORIES, normalizeClassName } from "@/lib/classCatalog";
import { cn } from "@/lib/utils";

export type PendingClass = { name: string; gradeLevel: string };

type Row = {
  key: string;
  category: string;
  level: string;
  /** names suggested by the catalogue for this level */
  suggested: string[];
  created: ClassSection[];
  prefix: string;
};

type Props = {
  /** classes of the chosen year */
  created: ClassSection[];
  pending: Map<string, PendingClass>;
  togglePending: (c: PendingClass) => void;
  addPending: (list: PendingClass[]) => void;
  onRemove: (c: ClassSection) => void;
  disabled?: boolean;
};

const chipBase =
  "group inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-sm font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600";

/** « A » → « B »…, « G2 » → « G3 »: the next free section name of a level. */
function nextSection(prefix: string, used: string[]) {
  const suffixes = used.map((n) => n.slice(prefix.length).trim());
  const g = suffixes.map((s) => /^G(\d+)$/i.exec(s)?.[1]).filter(Boolean).map(Number);
  if (g.length && g.length === suffixes.length) return `${prefix} G${Math.max(...g) + 1}`;
  const taken = new Set(suffixes.map((s) => s.toUpperCase()));
  for (let i = 0; i < 26; i++) {
    const letter = String.fromCharCode(65 + i);
    if (!taken.has(letter)) return `${prefix} ${letter}`;
  }
  return `${prefix} ${used.length + 1}`;
}

/**
 * The year's classes as one row per level (CP1 … Terminale): created classes as solid
 * chips that open the class, ticked ones to create as dashed chips, the catalogue's other
 * sections to tick, and « + Section » for one more. Classes that fit no level: « Autres ».
 */
export function ClassBoard({ created, pending, togglePending, addPending, onRemove, disabled }: Props) {
  const { rows, others } = useMemo(() => {
    const rowMap = new Map<string, Row>();
    for (const item of CLASS_CATALOG) {
      const key = `${item.category}|${item.gradeLevel}`;
      const prefix = item.name.slice(0, item.name.lastIndexOf(" ")).trim() || item.gradeLevel;
      const row = rowMap.get(key) ?? { key, category: item.category, level: item.gradeLevel, suggested: [], created: [], prefix };
      row.suggested.push(item.name);
      rowMap.set(key, row);
    }
    const all = [...rowMap.values()];
    const exact = new Map<string, Row>();
    for (const r of all) for (const n of r.suggested) exact.set(normalizeClassName(n), r);

    const leftovers: ClassSection[] = [];
    for (const c of created) {
      const norm = normalizeClassName(c.name);
      let row = exact.get(norm);
      if (!row) {
        // « 3ème D », « Seconde G3 »: same level, another section
        row = all.find((r) => {
          const p = normalizeClassName(r.prefix);
          return norm.startsWith(`${p} `) && norm.slice(p.length + 1).length <= 3;
        });
      }
      if (row) row.created.push(c);
      else leftovers.push(c);
    }
    return { rows: all, others: leftovers };
  }, [created]);

  const byCategory = CLASS_CATEGORIES.map((cat) => ({ cat, rows: rows.filter((r) => r.category === cat) })).filter((g) => g.rows.length);

  return (
    <div className="space-y-6">
      {byCategory.map(({ cat, rows: catRows }) => {
        const createdCount = catRows.reduce((n, r) => n + r.created.length, 0);
        const missing: PendingClass[] = [];
        for (const r of catRows) {
          const have = new Set(r.created.map((c) => normalizeClassName(c.name)));
          for (const n of r.suggested) if (!have.has(normalizeClassName(n)) && !pending.has(n)) missing.push({ name: n, gradeLevel: r.level });
        }
        return (
          <section key={cat}>
            <div className="mb-2 flex items-center justify-between gap-2">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                {cat}
                <span className="ml-2 text-xs font-normal text-slate-500">
                  {createdCount ? `${createdCount} classe${createdCount > 1 ? "s" : ""}` : "aucune classe"}
                </span>
              </h4>
              {missing.length && !disabled ? (
                <button type="button" onClick={() => addPending(missing)} className="text-xs font-semibold text-brand-700 hover:underline">
                  Tout cocher
                </button>
              ) : null}
            </div>
            <div className="divide-y divide-slate-100 rounded-md border border-slate-200 dark:divide-[var(--border)] dark:border-[var(--border)]">
              {catRows.map((r) => {
                const createdNames = new Set(r.created.map((c) => normalizeClassName(c.name)));
                const toTick = r.suggested.filter((n) => !createdNames.has(normalizeClassName(n)));
                const extraPending = [...pending.values()].filter(
                  (p) => p.gradeLevel === r.level && normalizeClassName(p.name).startsWith(normalizeClassName(r.prefix)) && !r.suggested.includes(p.name),
                );
                const used = [...r.created.map((c) => c.name), ...r.suggested, ...extraPending.map((p) => p.name)];
                const sortedCreated = [...r.created].sort((a, b) => a.name.localeCompare(b.name, "fr", { numeric: true }));
                return (
                  <div key={r.key} className="flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-center">
                    <div className="flex items-baseline gap-2 sm:w-28 sm:shrink-0">
                      <span className="text-sm font-bold text-slate-900 dark:text-slate-50">{r.level}</span>
                      {r.created.length ? <span className="text-xs text-slate-500">{r.created.length}</span> : null}
                    </div>
                    <div className="flex flex-1 flex-wrap items-center gap-1.5">
                      {sortedCreated.map((c) => (
                        <span key={c.id} className={cn(chipBase, "border-brand-700 bg-brand-700 pr-1 text-white")}>
                          <Link to={`/classes/${c.id}`} className="inline-flex items-center gap-1.5 hover:underline" title="Ouvrir la classe">
                            <Check className="h-3.5 w-3.5" />
                            {c.name}
                          </Link>
                          <button
                            type="button"
                            disabled={disabled}
                            onClick={() => onRemove(c)}
                            className="ml-0.5 rounded p-1 text-white/70 hover:bg-white/15 hover:text-white disabled:opacity-40"
                            aria-label={`Retirer ${c.name}`}
                            title="Retirer"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </span>
                      ))}
                      {[...toTick, ...extraPending.map((p) => p.name)].map((n) => {
                        const on = pending.has(n);
                        return (
                          <button
                            key={n}
                            type="button"
                            disabled={disabled}
                            aria-pressed={on}
                            onClick={() => togglePending({ name: n, gradeLevel: r.level })}
                            className={cn(
                              chipBase,
                              on
                                ? "border-dashed border-brand-600 bg-brand-50 text-brand-800 dark:bg-emerald-950/40 dark:text-brand-100"
                                : "border-slate-200 bg-white text-slate-500 hover:border-brand-600 hover:text-brand-800 dark:border-[var(--border)] dark:bg-[var(--surface)] dark:text-slate-400",
                              disabled && "opacity-50",
                            )}
                          >
                            {on ? <Plus className="h-3.5 w-3.5" /> : null}
                            {n}
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => togglePending({ name: nextSection(r.prefix, used), gradeLevel: r.level })}
                        className="inline-flex h-9 items-center gap-1 rounded-md px-2 text-xs font-semibold text-brand-700 hover:bg-brand-50 disabled:opacity-50 dark:hover:bg-emerald-950/40"
                        title="Ajouter une section à ce niveau"
                      >
                        <Plus className="h-3.5 w-3.5" /> Section
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}

      {others.length ? (
        <section>
          <h4 className="mb-2 text-sm font-semibold text-slate-900 dark:text-slate-50">
            Autres classes <span className="ml-2 text-xs font-normal text-slate-500">{others.length}</span>
          </h4>
          <div className="flex flex-wrap gap-1.5 rounded-md border border-slate-200 p-3 dark:border-[var(--border)]">
            {others.map((c) => (
              <span key={c.id} className={cn(chipBase, "border-brand-700 bg-brand-700 pr-1 text-white")}>
                <Link to={`/classes/${c.id}`} className="inline-flex items-center gap-1.5 hover:underline">
                  <Check className="h-3.5 w-3.5" />
                  {c.name}
                </Link>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onRemove(c)}
                  className="ml-0.5 rounded p-1 text-white/70 hover:bg-white/15 hover:text-white disabled:opacity-40"
                  aria-label={`Retirer ${c.name}`}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </span>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
