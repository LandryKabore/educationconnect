import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Search, X } from "lucide-react";
import type { ClassSection, Subject } from "@/lib/types";
import { cn } from "@/lib/utils";

export type AssignStep = 1 | 2 | 3;
export const ASSIGN_STEPS = ["Classes", "Matières", "Vérifier"] as const;

type Props = {
  /** shown in the hints: « les matières qu’Aïcha Bationo enseigne » */
  teacherName?: string;
  step: AssignStep;
  /** jump back to an earlier step from the header */
  onStep: (step: AssignStep) => void;
  classes: ClassSection[];
  classIds: string[];
  setClassIds: (ids: string[]) => void;
  subjectsByClass: Record<string, Subject[]>;
  loadingSubjects: boolean;
  selection: Record<string, string[]>;
  setSelection: (next: Record<string, string[]>) => void;
};

/** "Terminale C" → "Terminale", "CM2 A" → "CM2", "1ère A" → "1ère". */
function levelOf(c: ClassSection) {
  const level = (c as { grade_level?: string | null }).grade_level?.trim();
  if (level) return level;
  const parts = c.name.trim().split(/\s+/);
  return parts.length > 1 ? parts.slice(0, -1).join(" ") : c.name;
}

const chip =
  "inline-flex min-h-9 items-center gap-1.5 rounded-md border px-3 text-sm font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600";
const chipOn = "border-brand-700 bg-brand-700 text-white hover:bg-brand-800";
const chipOff =
  "border-slate-200 bg-white text-slate-700 hover:border-brand-600 hover:text-brand-800 dark:border-[var(--border)] dark:bg-[var(--surface)] dark:text-slate-200";

/**
 * Classes, then subjects, for « Affecter un enseignant ».
 * Built for many classes: classes as chips grouped by level, subjects chosen once for
 * all the chosen classes, and a compact per-class view to adjust exceptions.
 */
/** « que » + name, elided before a vowel: « qu’Aïcha », « que Moussa ». */
function queName(name: string) {
  return /^[aeiouyhàâäéèêëîïôöùûüÿæœ]/i.test(name) ? `qu’${name}` : `que ${name}`;
}

export function AssignClassesPicker({
  teacherName,
  step,
  onStep,
  classes,
  classIds,
  setClassIds,
  subjectsByClass,
  loadingSubjects,
  selection,
  setSelection,
}: Props) {
  const [query, setQuery] = useState("");
  /** Subjects last applied with « Pour toutes les classes choisies ». */
  const forAll = useRef(new Set<string>());
  useEffect(() => {
    if (classIds.length === 0) forAll.current.clear();
  }, [classIds.length]);
  const chosen = useMemo(() => new Set(classIds), [classIds]);

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const map = new Map<string, ClassSection[]>();
    for (const c of classes) {
      if (q && !c.name.toLowerCase().includes(q)) continue;
      const key = levelOf(c);
      map.set(key, [...(map.get(key) ?? []), c]);
    }
    return [...map.entries()];
  }, [classes, query]);

  const setClasses = (ids: string[]) => {
    const keep = new Set(ids);
    const next: Record<string, string[]> = {};
    for (const [id, subs] of Object.entries(selection)) if (keep.has(id)) next[id] = subs;
    // a class added after subjects were chosen « pour toutes »: give it those subjects too
    for (const id of ids) {
      if (next[id]) continue;
      const available = new Set((subjectsByClass[id] ?? []).map((s) => s.id));
      const prefill = [...forAll.current].filter((s) => available.has(s));
      if (prefill.length) next[id] = prefill;
    }
    setSelection(next);
    setClassIds(ids);
  };

  const toggleClass = (id: string) =>
    setClasses(chosen.has(id) ? classIds.filter((x) => x !== id) : [...classIds, id]);

  const toggleGroup = (items: ClassSection[]) => {
    const allOn = items.every((c) => chosen.has(c.id));
    const ids = new Set(classIds);
    for (const c of items) {
      if (allOn) ids.delete(c.id);
      else ids.add(c.id);
    }
    setClasses(classes.filter((c) => ids.has(c.id)).map((c) => c.id));
  };

  /** Subjects of the chosen classes, with how many of them have it on their programme. */
  const union = useMemo(() => {
    const map = new Map<string, { subject: Subject; offeredIn: string[] }>();
    for (const id of classIds) {
      for (const s of subjectsByClass[id] ?? []) {
        const row = map.get(s.id) ?? { subject: s, offeredIn: [] };
        row.offeredIn.push(id);
        map.set(s.id, row);
      }
    }
    return [...map.values()].sort((a, b) =>
      a.subject.name.localeCompare(b.subject.name, "fr", { sensitivity: "base" }),
    );
  }, [classIds, subjectsByClass]);

  const toggleForAll = (subjectId: string, offeredIn: string[]) => {
    const allOn = offeredIn.every((id) => (selection[id] ?? []).includes(subjectId));
    const next = { ...selection };
    for (const id of offeredIn) {
      const cur = next[id] ?? [];
      next[id] = allOn ? cur.filter((s) => s !== subjectId) : cur.includes(subjectId) ? cur : [...cur, subjectId];
    }
    if (allOn) forAll.current.delete(subjectId);
    else forAll.current.add(subjectId);
    setSelection(next);
  };

  const toggleOne = (classId: string, subjectId: string) => {
    const cur = selection[classId] ?? [];
    setSelection({
      ...selection,
      [classId]: cur.includes(subjectId) ? cur.filter((s) => s !== subjectId) : [...cur, subjectId],
    });
  };

  const who = teacherName?.trim() ? queName(teacherName.trim()) : "que cette personne";
  const byId = useMemo(() => new Map(classes.map((c) => [c.id, c])), [classes]);
  const orderedChosen = classes.filter((c) => chosen.has(c.id));
  const missing = orderedChosen.filter((c) => (selection[c.id] ?? []).length === 0).length;

  return (
    <div className="space-y-6">
      <ol className="flex items-center gap-2">
        {ASSIGN_STEPS.map((label, i) => {
          const n = (i + 1) as AssignStep;
          const done = n < step;
          const current = n === step;
          return (
            <li key={label} className="flex flex-1 items-center gap-2">
              <button
                type="button"
                disabled={!done}
                onClick={() => onStep(n)}
                className={cn(
                  "flex items-center gap-2 text-sm font-semibold",
                  current ? "text-slate-900 dark:text-slate-50" : done ? "text-brand-700 hover:underline" : "text-slate-400",
                )}
              >
                <span
                  className={cn(
                    "flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-xs font-bold",
                    current ? "bg-brand-700 text-white" : done ? "bg-brand-100 text-brand-800" : "bg-slate-100 text-slate-500 dark:bg-slate-800",
                  )}
                >
                  {done ? <Check className="h-3.5 w-3.5" /> : n}
                </span>
                <span className={current ? "inline" : "hidden sm:inline"}>{label}</span>
              </button>
              {i < ASSIGN_STEPS.length - 1 ? (
                <span className={cn("h-px flex-1", done ? "bg-brand-600" : "bg-slate-200 dark:bg-slate-700")} />
              ) : null}
            </li>
          );
        })}
      </ol>

      {/* 1. Classes */}
      {step === 1 ? (
      <section>
        <div className="mb-2 flex items-center justify-between gap-2">
          <p className="text-base font-semibold text-slate-900 dark:text-slate-50">Choisissez les classes</p>
          <div className="flex items-center gap-3 text-xs">
            <span className="text-slate-500">
              {classIds.length} choisie{classIds.length > 1 ? "s" : ""}
            </span>
            {classIds.length > 0 ? (
              <button type="button" onClick={() => setClasses([])} className="font-semibold text-brand-700 hover:underline">
                Tout effacer
              </button>
            ) : null}
          </div>
        </div>

        {classes.length > 8 ? (
          <div className="relative mb-3">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Rechercher une classe"
              className="h-10 w-full rounded-md border border-slate-200 bg-white pl-9 pr-9 text-sm outline-none focus:border-brand-600 dark:border-[var(--border)] dark:bg-[var(--surface)]"
            />
            {query ? (
              <button type="button" onClick={() => setQuery("")} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700" aria-label="Effacer">
                <X className="h-4 w-4" />
              </button>
            ) : null}
          </div>
        ) : null}

        {classes.length === 0 ? (
          <p className="text-sm text-slate-400">Aucune classe</p>
        ) : groups.length === 0 ? (
          <p className="text-sm text-slate-400">Aucune classe ne correspond.</p>
        ) : (
          <div className="space-y-4">
            {groups.map(([level, items]) => {
              const allOn = items.every((c) => chosen.has(c.id));
              return (
                <div key={level}>
                  <div className="mb-1.5 flex items-center gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">{level}</span>
                    {items.length > 1 ? (
                      <button type="button" onClick={() => toggleGroup(items)} className="text-xs font-semibold text-brand-700 hover:underline">
                        {allOn ? "Aucune" : "Tout"}
                      </button>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {items.map((c) => {
                      const on = chosen.has(c.id);
                      return (
                        <button key={c.id} type="button" aria-pressed={on} onClick={() => toggleClass(c.id)} className={cn(chip, on ? chipOn : chipOff)}>
                          {on ? <Check className="h-3.5 w-3.5" /> : null}
                          {c.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
      ) : null}

      {/* 2. Subjects for all the chosen classes */}
      {step === 2 ? (
        <section>
          <p className="text-base font-semibold text-slate-900 dark:text-slate-50">Choisissez les matières</p>
          <p className="mb-4 mt-0.5 text-sm text-slate-500">{classIds.length > 1
            ? `Touchez les matières ${who} enseigne : chacune est ajoutée aux ${classIds.length} classes d’un coup. Vous pourrez ajuster classe par classe à l’étape suivante.`
            : `Touchez les matières ${who} enseigne dans cette classe.`}</p>
          {loadingSubjects && union.length === 0 ? (
            <p className="text-sm text-slate-500">Chargement des matières…</p>
          ) : classIds.length > 1 ? (
            <>
              {union.length > 0 ? (
                <div className="mb-4 rounded-md border border-brand-200 bg-brand-50/60 p-3 dark:border-emerald-800 dark:bg-emerald-950/40">
                  <p className="mb-2 text-xs font-semibold text-brand-900 dark:text-brand-200">Pour toutes les classes choisies</p>
                  <div className="flex flex-wrap gap-2">
                    {union.map(({ subject, offeredIn }) => {
                      const n = offeredIn.filter((id) => (selection[id] ?? []).includes(subject.id)).length;
                      const all = n === offeredIn.length;
                      return (
                        <button
                          key={subject.id}
                          type="button"
                          aria-pressed={all}
                          onClick={() => toggleForAll(subject.id, offeredIn)}
                          className={cn(chip, all ? chipOn : n > 0 ? "border-brand-600 bg-brand-100 text-brand-900 dark:bg-brand-900/40 dark:text-brand-100" : chipOff)}
                        >
                          {all ? <Check className="h-3.5 w-3.5" /> : null}
                          {subject.name}
                          {offeredIn.length < classIds.length || (n > 0 && !all) ? (
                            <span className={cn("text-xs font-normal", all ? "text-white/80" : "text-slate-500")}>
                              {n > 0 && !all ? `${n}/${offeredIn.length}` : `${offeredIn.length} cl.`}
                            </span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}

            </>
          ) : (
            <>
              <div className="divide-y divide-slate-100 rounded-md border border-slate-200 dark:divide-[var(--border)] dark:border-[var(--border)]">
                {orderedChosen.map((c) => {
                  const subjects = subjectsByClass[c.id] ?? [];
                  const picked = selection[c.id] ?? [];
                  return (
                    <div key={c.id} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-start">
                      <div className="flex items-center justify-between gap-2 sm:w-36 sm:shrink-0 sm:flex-col sm:items-start sm:pt-1.5">
                        <span className="text-sm font-semibold text-slate-900 dark:text-slate-50">{byId.get(c.id)?.name}</span>
                        {subjects.length === 0 ? null : picked.length ? (
                          <span className="text-xs text-brand-700">
                            {picked.length} matière{picked.length > 1 ? "s" : ""}
                          </span>
                        ) : (
                          <span className="text-xs text-amber-700">À choisir</span>
                        )}
                      </div>
                      {subjects.length === 0 ? (
                        <p className="text-xs text-amber-700 sm:pt-2">
                          {loadingSubjects ? "Chargement…" : "Définissez d’abord le programme de cette classe."}
                        </p>
                      ) : (
                        <div className="flex flex-1 flex-wrap gap-1.5">
                          {subjects.map((s) => {
                            const on = picked.includes(s.id);
                            return (
                              <button
                                key={s.id}
                                type="button"
                                aria-pressed={on}
                                onClick={() => toggleOne(c.id, s.id)}
                                className={cn(chip, "min-h-8 px-2.5 text-xs", on ? chipOn : chipOff)}
                              >
                                {on ? <Check className="h-3 w-3" /> : null}
                                {s.name}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </section>
      ) : null}

      {/* 3. Check and adjust class by class */}
      {step === 3 ? (
        <section>
          <p className="text-base font-semibold text-slate-900 dark:text-slate-50">Vérifiez classe par classe</p>
          <p className="mb-4 mt-0.5 text-sm text-slate-500">Retirez ou ajoutez une matière pour une classe précise, puis enregistrez.</p>
          {loadingSubjects && union.length === 0 ? (
            <p className="text-sm text-slate-500">Chargement des matières…</p>
          ) : (
            <>
              <div className="divide-y divide-slate-100 rounded-md border border-slate-200 dark:divide-[var(--border)] dark:border-[var(--border)]">
                {orderedChosen.map((c) => {
                  const subjects = subjectsByClass[c.id] ?? [];
                  const picked = selection[c.id] ?? [];
                  return (
                    <div key={c.id} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-start">
                      <div className="flex items-center justify-between gap-2 sm:w-36 sm:shrink-0 sm:flex-col sm:items-start sm:pt-1.5">
                        <span className="text-sm font-semibold text-slate-900 dark:text-slate-50">{byId.get(c.id)?.name}</span>
                        {subjects.length === 0 ? null : picked.length ? (
                          <span className="text-xs text-brand-700">
                            {picked.length} matière{picked.length > 1 ? "s" : ""}
                          </span>
                        ) : (
                          <span className="text-xs text-amber-700">À choisir</span>
                        )}
                      </div>
                      {subjects.length === 0 ? (
                        <p className="text-xs text-amber-700 sm:pt-2">
                          {loadingSubjects ? "Chargement…" : "Définissez d’abord le programme de cette classe."}
                        </p>
                      ) : (
                        <div className="flex flex-1 flex-wrap gap-1.5">
                          {subjects.map((s) => {
                            const on = picked.includes(s.id);
                            return (
                              <button
                                key={s.id}
                                type="button"
                                aria-pressed={on}
                                onClick={() => toggleOne(c.id, s.id)}
                                className={cn(chip, "min-h-8 px-2.5 text-xs", on ? chipOn : chipOff)}
                              >
                                {on ? <Check className="h-3 w-3" /> : null}
                                {s.name}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              {missing > 0 ? (
                <p className="mt-2 text-xs text-amber-700">
                  {missing === 1 ? "1 classe n’a" : `${missing} classes n’ont`} pas encore de matière.
                </p>
              ) : null}
            </>
          )}
        </section>
      ) : null}
    </div>
  );
}
