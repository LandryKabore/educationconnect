import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check, Loader2, Rows3, Search, UserMinus, Users } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import type { AcademicYear, ClassSection, Subject } from "@/lib/types";
import { fetchAllTeachers } from "@/lib/scaleApi";
import { levelLabel, levelOrder, parseClass, type Level } from "@/lib/programmeGrid";
import { cn, fullName } from "@/lib/utils";
import { SetupGuideBar } from "@/components/SetupGuideBar";
import { SectionTabs } from "@/components/admin/SectionTabs";
import { PageBanner } from "@/components/PageBanner";
import { Modal } from "@/components/Modal";
import { WideGrid, scrollToColumn } from "@/components/WideGrid";
import { Button, EmptyState, Input, Select } from "@/components/ui";

type Assignment = { id: string; teacher_id: string; class_section_id: string; subject_id: string };
type Col = ClassSection & { level: Level | null };
type Teacher = { id: string; name: string; short: string };
/** The cell(s) the picker is choosing a teacher for. */
type Target =
  | { kind: "cell"; classId: string; subjectId: string }
  | { kind: "row"; subjectId: string };

const NO_ROWS: Assignment[] = [];
const key = (classId: string, subjectId: string) => `${classId}|${subjectId}`;

async function fetchAll<T>(build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>) {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build(from, from + 999);
    if (error) throw error;
    out.push(...(data ?? []));
    if (!data || data.length < 1000) return out;
  }
}

/**
 * Qui enseigne quoi: every class of the year in one grid — the subjects of the programmes in
 * rows, classes in columns, the teacher in each cell. A cell is open only where the subject is
 * in that class's programme. Pick a teacher for one cell, a level or a whole row at once.
 */
export default function AffectationGrid() {
  const { schoolId } = useAuth();
  const qc = useQueryClient();
  const [yearId, setYearId] = useState("");
  /** class|subject → the teacher chosen (null: no teacher any more) */
  const [draft, setDraft] = useState<Map<string, string | null>>(() => new Map());
  const [target, setTarget] = useState<Target | null>(null);
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [review, setReview] = useState(false);
  const [saving, setSaving] = useState(false);

  const { data: years = [] } = useQuery({
    queryKey: ["annees", schoolId],
    enabled: !!schoolId,
    queryFn: async () => {
      const { data } = await supabase.from("annees_scolaires").select("*").eq("school_id", schoolId!).order("start_date", { ascending: false });
      return (data ?? []) as AcademicYear[];
    },
  });
  useEffect(() => {
    if (!yearId && years.length) setYearId((years.find((y) => y.is_current) ?? years[0]).id);
  }, [years, yearId]);

  const { data: subjects = [] } = useQuery({
    queryKey: ["matieres", schoolId],
    enabled: !!schoolId,
    queryFn: async () => {
      const { data, error } = await supabase.from("matieres").select("*").eq("school_id", schoolId!).order("name");
      if (error) throw error;
      return (data ?? []) as Subject[];
    },
  });

  const { data: teacherRows = [], isLoading: loadingTeachers } = useQuery({
    queryKey: ["affectation-grid-teachers", schoolId],
    enabled: !!schoolId,
    queryFn: () => fetchAllTeachers(schoolId!),
  });
  const teachers: Teacher[] = useMemo(
    () =>
      teacherRows
        .map((t) => ({
          id: t.id,
          name: fullName(t.first_name, t.last_name),
          short: t.last_name ? `${t.first_name ? `${t.first_name[0]}. ` : ""}${t.last_name}` : fullName(t.first_name, t.last_name),
        }))
        .sort((a, b) => a.name.localeCompare(b.name, "fr")),
    [teacherRows],
  );
  const teacherById = useMemo(() => new Map(teachers.map((t) => [t.id, t])), [teachers]);

  const { data: classes = [], isLoading: loadingClasses } = useQuery({
    queryKey: ["classes", schoolId, "year", yearId],
    enabled: !!schoolId && !!yearId,
    queryFn: async () => {
      const { data, error } = await supabase.from("classes").select("*").eq("school_id", schoolId!).eq("academic_year_id", yearId);
      if (error) throw error;
      return (data ?? []) as ClassSection[];
    },
  });
  const classIds = useMemo(() => classes.map((c) => c.id), [classes]);

  const { data: programme = [], isLoading: loadingProg } = useQuery({
    queryKey: ["programme-grid", schoolId, yearId, classIds.join(","), "pairs"],
    enabled: classIds.length > 0,
    queryFn: () =>
      fetchAll<{ class_section_id: string; subject_id: string }>((from, to) =>
        supabase.from("programme_classe").select("class_section_id, subject_id").in("class_section_id", classIds).order("id").range(from, to),
      ),
  });

  const { data: savedData, isLoading: loadingAssign, dataUpdatedAt } = useQuery({
    queryKey: ["affectation-grid", schoolId, classIds.join(",")],
    enabled: classIds.length > 0,
    queryFn: () =>
      fetchAll<Assignment>((from, to) =>
        supabase.from("affectations_enseignement").select("id, teacher_id, class_section_id, subject_id").in("class_section_id", classIds).order("id").range(from, to),
      ),
  });
  const saved = savedData ?? NO_ROWS;

  useEffect(() => setDraft(new Map()), [yearId, dataUpdatedAt]);

  const inProgramme = useMemo(() => new Set(programme.map((p) => key(p.class_section_id, p.subject_id))), [programme]);
  const savedMap = useMemo(() => {
    const m = new Map<string, Assignment[]>();
    for (const a of saved) {
      const k = key(a.class_section_id, a.subject_id);
      m.set(k, [...(m.get(k) ?? []), a]);
    }
    return m;
  }, [saved]);

  const cols: Col[] = useMemo(
    () =>
      classes
        .map((c) => ({ ...c, level: parseClass(c.name, c.grade_level)?.level ?? null }))
        .sort((a, b) => levelOrder(a.level) - levelOrder(b.level) || a.name.localeCompare(b.name, "fr", { numeric: true })),
    [classes],
  );
  const levelOf = (classId: string) => cols.find((c) => c.id === classId)?.level ?? null;

  /** The teachers of a cell as it will be after saving. */
  const teachersOf = (classId: string, subjectId: string): string[] => {
    const k = key(classId, subjectId);
    if (draft.has(k)) {
      const t = draft.get(k);
      return t ? [t] : [];
    }
    return (savedMap.get(k) ?? []).map((a) => a.teacher_id);
  };
  const isChanged = (k: string) => {
    if (!draft.has(k)) return false;
    const before = (savedMap.get(k) ?? []).map((a) => a.teacher_id);
    const t = draft.get(k);
    return t ? !(before.length === 1 && before[0] === t) : before.length > 0;
  };

  // subjects taught somewhere this year, then how many of their cells still have no teacher
  const rows = useMemo(() => {
    const used = new Set(programme.map((p) => p.subject_id));
    return subjects.filter((s) => used.has(s.id));
  }, [subjects, programme]);
  const missingIn = (subjectId: string) =>
    cols.filter((c) => inProgramme.has(key(c.id, subjectId)) && teachersOf(c.id, subjectId).length === 0);
  const totalMissing = rows.reduce((n, r) => n + missingIn(r.id).length, 0);
  const shownRows = onlyMissing ? rows.filter((r) => missingIn(r.id).length > 0) : rows;
  const classMissing = (classId: string) => rows.filter((r) => inProgramme.has(key(classId, r.id)) && teachersOf(classId, r.id).length === 0).length;

  // how many cells each teacher has, and in which subjects
  const load = useMemo(() => {
    const m = new Map<string, { cells: number; subjects: Map<string, string[]> }>();
    for (const c of cols)
      for (const r of rows) {
        if (!inProgramme.has(key(c.id, r.id))) continue;
        for (const t of teachersOf(c.id, r.id)) {
          const e = m.get(t) ?? { cells: 0, subjects: new Map() };
          e.cells += 1;
          e.subjects.set(r.id, [...(e.subjects.get(r.id) ?? []), c.name]);
          m.set(t, e);
        }
      }
    return m;
    // teachersOf reads draft and savedMap
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cols, rows, inProgramme, draft, savedMap]);

  const assign = (cells: { classId: string; subjectId: string }[], teacherId: string | null) => {
    setDraft((prev) => {
      const next = new Map(prev);
      for (const c of cells) next.set(key(c.classId, c.subjectId), teacherId);
      return next;
    });
  };

  const plan = useMemo(() => {
    let added = 0;
    let changed = 0;
    let removed = 0;
    const deletes: string[] = [];
    const inserts: { teacher_id: string; class_section_id: string; subject_id: string }[] = [];
    for (const [k, t] of draft) {
      if (!isChanged(k)) continue;
      const [classId, subjectId] = k.split("|");
      const before = savedMap.get(k) ?? [];
      if (!before.length) added += 1;
      else if (t) changed += 1;
      else removed += 1;
      deletes.push(...before.map((a) => a.id));
      if (t) inserts.push({ teacher_id: t, class_section_id: classId, subject_id: subjectId });
    }
    return { added, changed, removed, deletes, inserts, count: added + changed + removed };
    // isChanged reads draft and savedMap
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, savedMap]);

  const save = async () => {
    setSaving(true);
    try {
      for (let i = 0; i < plan.deletes.length; i += 200) {
        const { error } = await supabase.from("affectations_enseignement").delete().in("id", plan.deletes.slice(i, i + 200));
        if (error) throw error;
      }
      for (let i = 0; i < plan.inserts.length; i += 500) {
        const { error } = await supabase.from("affectations_enseignement").insert(plan.inserts.slice(i, i + 500));
        if (error) throw error;
      }
      toast.success("Affectations enregistrées");
      setReview(false);
      for (const k of [["affectation-grid"], ["programme-grid-assignments"], ["affectations", schoolId], ["school-setup", schoolId], ["class-assignments"]])
        void qc.invalidateQueries({ queryKey: k });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Enregistrement impossible");
    } finally {
      setSaving(false);
    }
  };

  const loading = loadingClasses || loadingTeachers || (classIds.length > 0 && (loadingProg || loadingAssign));
  const levels = useMemo(() => {
    const out: { label: string; span: number }[] = [];
    for (const c of cols) {
      const label = c.level ? levelLabel(c.level) : "Autres";
      if (out.length && out[out.length - 1].label === label) out[out.length - 1].span += 1;
      else out.push({ label, span: 1 });
    }
    return out;
  }, [cols]);

  return (
    <div className={cn(plan.count > 0 && "pb-24")}>
      <SetupGuideBar />
      <PageBanner
        title="Qui enseigne quoi"
        subtitle="L’enseignant de chaque matière dans chaque classe, sur une seule grille. Touchez une case pour choisir, ou une matière pour toute la ligne."
        actions={
          years.length > 0 ? (
            <Select id="aff-annee" aria-label="Année scolaire" value={yearId} onChange={(e) => setYearId(e.target.value)} className="h-10 min-w-44 bg-white text-slate-900">
              {years.map((y) => (
                <option key={y.id} value={y.id}>
                  {y.label}
                  {y.is_current ? " (courante)" : ""}
                </option>
              ))}
            </Select>
          ) : null
        }
      />
      <SectionTabs group="structure" />

      {years.length === 0 ? (
        <EmptyState message="Créez d’abord une année scolaire." />
      ) : loading ? (
        <p className="text-sm text-slate-500">Chargement…</p>
      ) : cols.length === 0 || rows.length === 0 ? (
        <div className="rounded-md border border-slate-200 bg-white px-4 py-6 text-sm text-slate-600 dark:border-[var(--border)] dark:bg-[var(--surface)] dark:text-slate-300">
          {cols.length === 0 ? "Pas encore de classe pour cette année." : "Les classes n’ont pas encore de programme."}{" "}
          <Link to={cols.length === 0 ? "/classes" : "/programmes"} className="font-semibold text-brand-700 hover:underline">
            {cols.length === 0 ? "Créer les classes" : "Remplir les programmes"}
          </Link>
        </div>
      ) : teachers.length === 0 ? (
        <div className="rounded-md border border-slate-200 bg-white px-4 py-6 text-sm text-slate-600 dark:border-[var(--border)] dark:bg-[var(--surface)] dark:text-slate-300">
          Aucun enseignant pour l’instant.{" "}
          <Link to="/enseignants" className="font-semibold text-brand-700 hover:underline">
            Créer les comptes enseignants
          </Link>
        </div>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-3">
            {totalMissing > 0 ? (
              <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-100">
                {totalMissing} matière{totalMissing > 1 ? "s" : ""} sans enseignant, toutes classes confondues
              </p>
            ) : (
              <p className="flex items-center gap-1.5 rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-900">
                <Check className="h-4 w-4" /> Chaque matière de chaque classe a son enseignant
              </p>
            )}
            <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
              <input type="checkbox" checked={onlyMissing} onChange={(e) => setOnlyMissing(e.target.checked)} className="h-4 w-4 accent-brand-700" />
              Seulement les matières à compléter
            </label>
          </div>

          <WideGrid>
            <table data-tour="grid-table" className="border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 dark:bg-slate-900/40">
                  <th className="sticky left-0 z-10 min-w-52 border-b border-r border-slate-200 bg-slate-50 px-3 py-1.5 text-left dark:border-[var(--border)] dark:bg-slate-900" />
                  {levels.map((l, i) => (
                    <th key={i} colSpan={l.span} className="border-b border-r border-slate-200 px-2 py-1.5 text-center font-semibold dark:border-[var(--border)]">
                      {l.label}
                    </th>
                  ))}
                </tr>
                <tr>
                  <th className="sticky left-0 z-10 border-b border-r border-slate-200 bg-white px-3 py-2 text-left text-xs font-semibold text-slate-600 dark:border-[var(--border)] dark:bg-[var(--surface)] dark:text-slate-300">
                    Matière
                  </th>
                  {cols.map((c) => {
                    const miss = classMissing(c.id);
                    return (
                      <th key={c.id} data-col={c.id} className="min-w-32 border-b border-r border-slate-200 px-2 py-2 align-top dark:border-[var(--border)]">
                        <Link to={`/classes/${c.id}?tab=programme`} className="block truncate text-center text-sm font-semibold text-slate-900 hover:text-brand-700 hover:underline dark:text-slate-50">
                          {c.name}
                        </Link>
                        <span className={cn("mt-0.5 block text-center text-[11px] font-semibold", miss ? "text-amber-700" : "text-emerald-700")}>
                          {miss ? `${miss} à choisir` : "Complet"}
                        </span>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {shownRows.map((r) => {
                  const miss = missingIn(r.id).length;
                  return (
                    <tr key={r.id}>
                      <th scope="row" className="sticky left-0 z-10 max-w-64 border-b border-r border-slate-100 bg-white px-2 py-1 text-left dark:border-[var(--border)] dark:bg-[var(--surface)]">
                        <button
                          type="button"
                          data-tour={r.id === shownRows[0]?.id ? "aff-row" : undefined}
                          onClick={() => setTarget({ kind: "row", subjectId: r.id })}
                          className="group flex w-full items-center gap-2 rounded px-1 py-1 text-left hover:bg-brand-50 dark:hover:bg-emerald-950/40"
                          title={`Choisir un enseignant de ${r.name} pour plusieurs classes`}
                        >
                          <span className="min-w-0 flex-1 truncate font-medium text-slate-800 dark:text-slate-100">{r.name}</span>
                          {miss ? <span className="shrink-0 rounded bg-amber-100 px-1.5 text-[11px] font-semibold text-amber-800">{miss}</span> : null}
                          <Rows3 className="h-3.5 w-3.5 shrink-0 text-slate-300 group-hover:text-brand-700" />
                        </button>
                      </th>
                      {cols.map((c) => {
                        const k = key(c.id, r.id);
                        if (!inProgramme.has(k)) {
                          return (
                            <td key={c.id} className="border-b border-r border-slate-100 bg-slate-50/60 text-center text-slate-300 dark:border-[var(--border)] dark:bg-slate-900/30 dark:text-slate-600" title={`${r.name} n’est pas au programme de ${c.name}`}>
                              ·
                            </td>
                          );
                        }
                        const ts = teachersOf(c.id, r.id);
                        const changed = isChanged(k);
                        const first = ts[0] ? teacherById.get(ts[0]) : null;
                        return (
                          <td key={c.id} data-tour="aff-cell" className="border-b border-r border-slate-100 p-0.5 dark:border-[var(--border)]">
                            <button
                              type="button"
                              onClick={() => setTarget({ kind: "cell", classId: c.id, subjectId: r.id })}
                              aria-label={`${r.name} en ${c.name} : ${first ? first.name : "aucun enseignant"}`}
                              title={ts.length ? ts.map((t) => teacherById.get(t)?.name ?? "Enseignant").join(", ") : "Choisir l’enseignant"}
                              className={cn(
                                "h-8 w-full min-w-28 truncate rounded border px-1.5 text-center text-xs",
                                changed
                                  ? "border-amber-400 bg-amber-50 font-semibold text-amber-950"
                                  : ts.length
                                    ? "border-transparent bg-brand-50 font-medium text-brand-900 hover:border-brand-300 dark:bg-emerald-950/40 dark:text-brand-100"
                                    : "border-dashed border-amber-300 bg-white font-semibold text-amber-700 hover:bg-amber-50 dark:bg-transparent",
                              )}
                            >
                              {first ? first.short : ts.length ? "Enseignant" : "À choisir"}
                              {ts.length > 1 ? ` +${ts.length - 1}` : ""}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </WideGrid>

          <section className="mt-6">
            <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
              <Users className="h-4 w-4 text-brand-700" /> Charge par enseignant
            </h2>
            <div className="flex flex-wrap gap-2">
              {teachers.map((t) => {
                const l = load.get(t.id);
                return (
                  <span
                    key={t.id}
                    title={l ? [...l.subjects].map(([sid, cls]) => `${subjects.find((s) => s.id === sid)?.name ?? "Matière"} : ${cls.join(", ")}`).join("\n") : "Aucune classe"}
                    className={cn(
                      "rounded-md border px-2.5 py-1 text-xs",
                      l ? "border-slate-200 bg-white text-slate-700 dark:border-[var(--border)] dark:bg-[var(--surface)] dark:text-slate-200" : "border-dashed border-slate-300 text-slate-400",
                    )}
                  >
                    <span className="font-semibold">{t.name}</span> · {l ? `${l.cells} cours` : "aucun cours"}
                  </span>
                );
              })}
            </div>
          </section>
        </>
      )}

      {plan.count > 0 ? (
        <div className="fixed inset-x-3 bottom-3 z-40 mx-auto max-w-4xl rounded-md border border-slate-200 bg-white px-4 py-3 shadow-xl lg:left-[19.5rem] lg:right-6 dark:border-[var(--border)] dark:bg-[var(--surface)]">
          <div className="flex flex-wrap items-center gap-3">
            <p className="min-w-0 flex-1 text-sm text-slate-700 dark:text-slate-200">
              <span className="font-semibold">
                {plan.count} changement{plan.count > 1 ? "s" : ""}
              </span>{" "}
              <span className="text-slate-500">non enregistré{plan.count > 1 ? "s" : ""}</span>
            </p>
            <Button type="button" variant="ghost" size="sm" disabled={saving} onClick={() => setDraft(new Map())}>
              Tout annuler
            </Button>
            <Button data-tour="aff-save" type="button" disabled={saving} onClick={() => setReview(true)}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Enregistrer
            </Button>
          </div>
        </div>
      ) : null}

      {target ? (
        <TeacherPicker
          target={target}
          subjectName={subjects.find((s) => s.id === target.subjectId)?.name ?? "Matière"}
          className={target.kind === "cell" ? cols.find((c) => c.id === target.classId)?.name ?? "" : ""}
          teachers={teachers}
          current={target.kind === "cell" ? teachersOf(target.classId, target.subjectId) : []}
          load={load}
          /* classes of the same level that still have no teacher for this subject */
          sameLevelMissing={
            target.kind === "cell"
              ? missingIn(target.subjectId).filter((c) => c.id !== target.classId && c.level && c.level === levelOf(target.classId))
              : []
          }
          rowCols={target.kind === "row" ? cols.filter((c) => inProgramme.has(key(c.id, target.subjectId))) : []}
          rowMissing={target.kind === "row" ? missingIn(target.subjectId) : []}
          onClose={() => setTarget(null)}
          onPick={(teacherId, classIdsToSet) => {
            assign(classIdsToSet.map((classId) => ({ classId, subjectId: target.subjectId })), teacherId);
            setTarget(null);
            if (classIdsToSet.length > 1) scrollToColumn(classIdsToSet[0]);
          }}
        />
      ) : null}

      {review ? (
        <Modal open title="Enregistrer les affectations ?" onClose={() => setReview(false)}>
          <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700 dark:text-slate-200">
            {plan.added ? <li>{plan.added} matière{plan.added > 1 ? "s" : ""} reçoi{plan.added > 1 ? "vent" : "t"} un enseignant</li> : null}
            {plan.changed ? <li>{plan.changed} matière{plan.changed > 1 ? "s" : ""} change{plan.changed > 1 ? "nt" : ""} d’enseignant</li> : null}
            {plan.removed ? <li>{plan.removed} matière{plan.removed > 1 ? "s" : ""} n’aur{plan.removed > 1 ? "ont" : "a"} plus d’enseignant</li> : null}
          </ul>
          {plan.changed || plan.removed ? (
            <p className="mt-3 text-sm text-slate-500">Les notes déjà saisies restent. L’ancien enseignant ne verra plus cette matière dans cette classe.</p>
          ) : null}
          <div className="mt-5 flex justify-end gap-2">
            <Button type="button" variant="outline" disabled={saving} onClick={() => setReview(false)}>
              Revoir
            </Button>
            <Button type="button" disabled={saving} onClick={() => void save()}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Enregistrer
            </Button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}

function TeacherPicker(props: {
  target: Target;
  subjectName: string;
  className: string;
  teachers: Teacher[];
  current: string[];
  load: Map<string, { cells: number; subjects: Map<string, string[]> }>;
  sameLevelMissing: Col[];
  rowCols: Col[];
  rowMissing: Col[];
  onClose: () => void;
  onPick: (teacherId: string | null, classIds: string[]) => void;
}) {
  const { target, subjectName, teachers, current, load, sameLevelMissing, rowCols, rowMissing } = props;
  const [q, setQ] = useState("");
  const [alsoLevel, setAlsoLevel] = useState(false);
  // row mode: which classes get the teacher (by default the ones still without one)
  const [picked, setPicked] = useState<Set<string>>(() => new Set(rowMissing.map((c) => c.id)));

  const norm = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
  // teachers already teaching this subject come first, with where
  const list = useMemo(() => {
    const where = (t: Teacher) => load.get(t.id)?.subjects.get(target.subjectId) ?? [];
    return teachers
      .filter((t) => !q || norm(t.name).includes(norm(q)))
      .map((t) => ({ ...t, here: where(t), cells: load.get(t.id)?.cells ?? 0 }))
      .sort((a, b) => Number(b.here.length > 0) - Number(a.here.length > 0) || a.name.localeCompare(b.name, "fr"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teachers, q, load, target.subjectId]);

  const classIds =
    target.kind === "cell" ? [target.classId, ...(alsoLevel ? sameLevelMissing.map((c) => c.id) : [])] : [...picked];

  const byLevel = useMemo(() => {
    const out: { label: string; cols: Col[] }[] = [];
    for (const c of rowCols) {
      const label = c.level ? levelLabel(c.level) : "Autres";
      if (out.length && out[out.length - 1].label === label) out[out.length - 1].cols.push(c);
      else out.push({ label, cols: [c] });
    }
    return out;
  }, [rowCols]);

  const toggle = (ids: string[], on: boolean) =>
    setPicked((prev) => {
      const next = new Set(prev);
      for (const id of ids) (on ? next.add(id) : next.delete(id));
      return next;
    });

  return (
    <Modal
      open
      size={target.kind === "row" ? "lg" : undefined}
      title={target.kind === "cell" ? `${subjectName} · ${props.className}` : `${subjectName} · plusieurs classes`}
      onClose={props.onClose}
    >
      {target.kind === "row" ? (
        <div className="mb-4">
          <p className="mb-2 text-sm text-slate-600 dark:text-slate-300">
            Les classes cochées recevront l’enseignant choisi. Par défaut : celles qui n’en ont pas encore.
          </p>
          <div className="max-h-48 space-y-2 overflow-y-auto rounded-md border border-slate-200 p-2 dark:border-[var(--border)]">
            {byLevel.map((g) => {
              const ids = g.cols.map((c) => c.id);
              const all = ids.every((id) => picked.has(id));
              return (
                <div key={g.label} className="flex flex-wrap items-center gap-1.5">
                  <button type="button" onClick={() => toggle(ids, !all)} className="w-20 shrink-0 text-left text-xs font-semibold uppercase text-slate-500 hover:text-brand-700">
                    {g.label}
                  </button>
                  {g.cols.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => toggle([c.id], !picked.has(c.id))}
                      className={cn(
                        "rounded border px-2 py-0.5 text-xs font-semibold",
                        picked.has(c.id) ? "border-brand-700 bg-brand-700 text-white" : "border-slate-300 text-slate-600 hover:border-brand-400 dark:text-slate-300",
                      )}
                    >
                      {c.name}
                    </button>
                  ))}
                </div>
              );
            })}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {picked.size} classe{picked.size > 1 ? "s" : ""} cochée{picked.size > 1 ? "s" : ""} · touchez un niveau pour le cocher en entier
          </p>
        </div>
      ) : null}

      <div className="relative mb-2">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher un enseignant" className="pl-9" />
      </div>
      <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-md border border-slate-200 dark:divide-[var(--border)] dark:border-[var(--border)]">
        {list.map((t) => {
          const isCurrent = current.includes(t.id);
          return (
            <li key={t.id}>
              <button
                type="button"
                disabled={classIds.length === 0}
                onClick={() => props.onPick(t.id, classIds)}
                className={cn("flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-brand-50 disabled:opacity-40 dark:hover:bg-emerald-950/40", isCurrent && "bg-brand-50 dark:bg-emerald-950/40")}
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-medium text-slate-900 dark:text-slate-50">{t.name}</span>
                  <span className="block truncate text-xs text-slate-500">
                    {t.here.length ? `Enseigne déjà ${subjectName} en ${t.here.join(", ")}` : t.cells ? `${t.cells} cours dans d’autres matières` : "Aucun cours pour l’instant"}
                  </span>
                </span>
                {isCurrent ? <Check className="h-4 w-4 shrink-0 text-brand-700" /> : null}
              </button>
            </li>
          );
        })}
        {list.length === 0 ? <li className="px-3 py-4 text-sm text-slate-500">Aucun enseignant ne correspond.</li> : null}
      </ul>

      {target.kind === "cell" && sameLevelMissing.length > 0 ? (
        <label className="mt-3 flex cursor-pointer items-start gap-2 text-sm text-slate-700 dark:text-slate-200">
          <input type="checkbox" checked={alsoLevel} onChange={(e) => setAlsoLevel(e.target.checked)} className="mt-0.5 h-4 w-4 accent-brand-700" />
          <span>
            Aussi pour {subjectName} en {sameLevelMissing.map((c) => c.name).join(", ")}
            <span className="block text-xs text-slate-500">les autres classes du même niveau qui n’ont pas encore d’enseignant</span>
          </span>
        </label>
      ) : null}

      <div className="mt-4 flex flex-wrap justify-between gap-2">
        {target.kind === "cell" && current.length > 0 ? (
          <Button type="button" variant="ghost" onClick={() => props.onPick(null, [target.classId])}>
            <UserMinus className="h-4 w-4" /> Retirer l’enseignant
          </Button>
        ) : (
          <span />
        )}
        <Button type="button" variant="outline" onClick={props.onClose}>
          Annuler
        </Button>
      </div>
    </Modal>
  );
}
