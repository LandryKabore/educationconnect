import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Check, FileText } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import type { AcademicYear, ClassSection, Subject } from "@/lib/types";
import { TRIMESTER_PERIODS } from "@/lib/averages";
import { fetchAllTeachers, fetchClassStudentCounts } from "@/lib/scaleApi";
import { levelLabel, levelOrder, parseClass, type Level } from "@/lib/programmeGrid";
import { cn, fullName } from "@/lib/utils";
import { PageBanner } from "@/components/PageBanner";
import { useAttendancePeriods } from "@/hooks/useAttendancePeriods";
import { calendarGradingPeriod } from "@/lib/gradingPeriod";
import { WideGrid, scrollToColumn } from "@/components/WideGrid";
import { EmptyState, Select } from "@/components/ui";

type Eval = { id: string; class_section_id: string; subject_id: string; teacher_id: string | null; title: string | null; notes: { count: number }[] };
type Col = ClassSection & { level: Level | null };
type Status = "none" | "partial" | "done";

const key = (c: string, s: string) => `${c}|${s}`;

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
 * Suivi des notes: for one Trimestre, every subject of every class — has it a graded devoir,
 * are the grades complete, who teaches it — and which classes are ready for the bulletins.
 */
export default function SuiviNotes() {
  const { schoolId } = useAuth();
  const [yearId, setYearId] = useState("");
  // Open on the Trimestre we are in (the school's dates, like Aujourd'hui), until the admin picks one.
  const [picked, setPicked] = useState<string | null>(null);
  const currentTrimester = useAttendancePeriods().find((p) => p.key === "trimester")?.label;
  const period =
    picked ??
    (currentTrimester && (TRIMESTER_PERIODS as readonly string[]).includes(currentTrimester)
      ? currentTrimester
      : calendarGradingPeriod());
  const setPeriod = (p: string) => setPicked(p);
  const [onlyMissing, setOnlyMissing] = useState(false);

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
      const { data } = await supabase.from("matieres").select("*").eq("school_id", schoolId!).order("name");
      return (data ?? []) as Subject[];
    },
  });
  const { data: teachers = [] } = useQuery({
    queryKey: ["affectation-grid-teachers", schoolId],
    enabled: !!schoolId,
    queryFn: () => fetchAllTeachers(schoolId!),
  });
  const teacherName = useMemo(() => new Map(teachers.map((t) => [t.id, fullName(t.first_name, t.last_name)])), [teachers]);

  const { data: classes = [], isLoading: loadingClasses } = useQuery({
    queryKey: ["classes", schoolId, "year", yearId],
    enabled: !!schoolId && !!yearId,
    queryFn: async () => {
      const { data } = await supabase.from("classes").select("*").eq("school_id", schoolId!).eq("academic_year_id", yearId);
      return (data ?? []) as ClassSection[];
    },
  });
  const classIds = useMemo(() => classes.map((c) => c.id), [classes]);
  const ids = classIds.join(",");

  const { data: programme = [], isLoading: loadingProg } = useQuery({
    queryKey: ["programme-grid", schoolId, yearId, ids, "pairs"],
    enabled: classIds.length > 0,
    queryFn: () =>
      fetchAll<{ class_section_id: string; subject_id: string }>((f, t) =>
        supabase.from("programme_classe").select("class_section_id, subject_id").in("class_section_id", classIds).order("id").range(f, t),
      ),
  });
  const { data: assignments = [] } = useQuery({
    queryKey: ["affectation-grid", schoolId, ids],
    enabled: classIds.length > 0,
    queryFn: () =>
      fetchAll<{ id: string; teacher_id: string; class_section_id: string; subject_id: string }>((f, t) =>
        supabase.from("affectations_enseignement").select("id, teacher_id, class_section_id, subject_id").in("class_section_id", classIds).order("id").range(f, t),
      ),
  });
  const { data: evals = [], isLoading: loadingEvals } = useQuery({
    queryKey: ["suivi-notes-evals", schoolId, ids, period],
    enabled: classIds.length > 0,
    queryFn: () =>
      fetchAll<Eval>((f, t) =>
        supabase
          .from("evaluations")
          .select("id, class_section_id, subject_id, teacher_id, title, notes(count)")
          .in("class_section_id", classIds)
          .eq("period_label", period)
          .order("id")
          .range(f, t),
      ),
  });
  const { data: studentCounts = {} } = useQuery({
    queryKey: ["eleves-class-counts", schoolId],
    enabled: !!schoolId,
    queryFn: () => fetchClassStudentCounts(schoolId!),
  });

  const cols: Col[] = useMemo(
    () =>
      classes
        .map((c) => ({ ...c, level: parseClass(c.name, c.grade_level)?.level ?? null }))
        .sort((a, b) => levelOrder(a.level) - levelOrder(b.level) || a.name.localeCompare(b.name, "fr", { numeric: true })),
    [classes],
  );
  const inProgramme = useMemo(() => new Set(programme.map((p) => key(p.class_section_id, p.subject_id))), [programme]);
  const rows = useMemo(() => {
    const used = new Set(programme.map((p) => p.subject_id));
    return subjects.filter((s) => used.has(s.id));
  }, [subjects, programme]);
  const teacherOf = useMemo(() => {
    const m = new Map<string, string>();
    for (const a of assignments) if (!m.has(key(a.class_section_id, a.subject_id))) m.set(key(a.class_section_id, a.subject_id), a.teacher_id);
    return m;
  }, [assignments]);

  // per cell: devoirs of the Trimestre and how many still lack grades for some students
  const cells = useMemo(() => {
    const m = new Map<string, { evals: number; incomplete: number }>();
    const counts = studentCounts as Record<string, number>;
    for (const e of evals) {
      const k = key(e.class_section_id, e.subject_id);
      const c = m.get(k) ?? { evals: 0, incomplete: 0 };
      c.evals += 1;
      const graded = e.notes?.[0]?.count ?? 0;
      if (graded < (counts[e.class_section_id] ?? 0)) c.incomplete += 1;
      m.set(k, c);
    }
    return m;
  }, [evals, studentCounts]);
  const statusOf = (classId: string, subjectId: string): Status => {
    const c = cells.get(key(classId, subjectId));
    if (!c?.evals) return "none";
    return c.incomplete ? "partial" : "done";
  };

  const classState = (classId: string) => {
    let none = 0;
    let partial = 0;
    for (const r of rows) {
      if (!inProgramme.has(key(classId, r.id))) continue;
      const s = statusOf(classId, r.id);
      if (s === "none") none += 1;
      else if (s === "partial") partial += 1;
    }
    return { none, partial, ready: none === 0 && partial === 0 };
  };
  const states = cols.map((c) => ({ c, ...classState(c.id) }));
  const ready = states.filter((s) => s.ready);
  const notReady = states.filter((s) => !s.ready);
  const rowMissing = (subjectId: string) => cols.filter((c) => inProgramme.has(key(c.id, subjectId)) && statusOf(c.id, subjectId) !== "done").length;
  const shownRows = onlyMissing ? rows.filter((r) => rowMissing(r.id) > 0) : rows;

  // who to chase: teachers with subjects missing grades
  const chase = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const c of cols)
      for (const r of rows) {
        if (!inProgramme.has(key(c.id, r.id)) || statusOf(c.id, r.id) === "done") continue;
        const t = teacherOf.get(key(c.id, r.id)) ?? "";
        m.set(t, [...(m.get(t) ?? []), `${r.name} ${c.name}`]);
      }
    return [...m].sort((a, b) => b[1].length - a[1].length);
    // statusOf reads cells
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cols, rows, inProgramme, cells, teacherOf]);

  const levels = useMemo(() => {
    const out: { label: string; span: number }[] = [];
    for (const c of cols) {
      const label = c.level ? levelLabel(c.level) : "Autres";
      if (out.length && out[out.length - 1].label === label) out[out.length - 1].span += 1;
      else out.push({ label, span: 1 });
    }
    return out;
  }, [cols]);

  const loading = loadingClasses || (classIds.length > 0 && (loadingProg || loadingEvals));

  return (
    <div>
      <PageBanner
        title="Suivi des notes"
        subtitle="Pour chaque classe et chaque matière : y a-t-il des notes ce Trimestre, sont-elles complètes, et qui doit les saisir."
        actions={
          <div className="flex flex-wrap gap-2">
            <Select aria-label="Trimestre" value={period} onChange={(e) => setPeriod(e.target.value)} className="h-10 min-w-36 bg-white text-slate-900">
              {TRIMESTER_PERIODS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </Select>
            {years.length > 1 ? (
              <Select aria-label="Année scolaire" value={yearId} onChange={(e) => setYearId(e.target.value)} className="h-10 min-w-40 bg-white text-slate-900">
                {years.map((y) => (
                  <option key={y.id} value={y.id}>
                    {y.label}
                    {y.is_current ? " (courante)" : ""}
                  </option>
                ))}
              </Select>
            ) : null}
          </div>
        }
      />

      {years.length === 0 ? (
        <EmptyState message="Créez d’abord une année scolaire." />
      ) : loading ? (
        <p className="text-sm text-slate-500">Chargement…</p>
      ) : cols.length === 0 || rows.length === 0 ? (
        <EmptyState message={cols.length === 0 ? "Pas encore de classe pour cette année." : "Les classes n’ont pas encore de programme."} />
      ) : (
        <>
          <div className="mb-4 grid gap-3 md:grid-cols-2">
            <div className={cn("rounded-md border px-4 py-3", ready.length === cols.length ? "border-emerald-300 bg-emerald-50" : "border-slate-200 bg-white dark:border-[var(--border)] dark:bg-[var(--surface)]")}>
              <p className="text-sm text-slate-600 dark:text-slate-300">Prêtes pour les bulletins · {period}</p>
              <p className="mt-0.5 text-2xl font-bold text-slate-900 dark:text-slate-50">
                {ready.length} / {cols.length} classes
              </p>
              {ready.length > 0 ? (
                <Link to="/bulletins" className="mt-1 inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:underline">
                  <FileText className="h-4 w-4" /> Aller aux bulletins
                </Link>
              ) : null}
              {notReady.length > 0 ? (
                <span className="mt-2 flex flex-wrap gap-1.5">
                  {notReady.slice(0, 24).map((s) => (
                    <button
                      key={s.c.id}
                      type="button"
                      onClick={() => scrollToColumn(s.c.id)}
                      className="rounded border border-amber-400 bg-white px-2 py-0.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 dark:bg-transparent dark:text-amber-100"
                      title={`${s.none} sans note · ${s.partial} incomplète(s)`}
                    >
                      {s.c.name}
                    </button>
                  ))}
                  {notReady.length > 24 ? <span className="text-xs text-slate-500">et {notReady.length - 24} autres</span> : null}
                </span>
              ) : null}
            </div>
            <div className="rounded-md border border-slate-200 bg-white px-4 py-3 dark:border-[var(--border)] dark:bg-[var(--surface)]">
              <p className="text-sm text-slate-600 dark:text-slate-300">À relancer</p>
              {chase.length === 0 ? (
                <p className="mt-1 flex items-center gap-1.5 font-semibold text-emerald-700">
                  <Check className="h-4 w-4" /> Toutes les notes sont saisies
                </p>
              ) : (
                <ul className="mt-1 max-h-40 space-y-1 overflow-y-auto text-sm">
                  {chase.map(([t, list]) => (
                    <li key={t || "none"} className="flex items-baseline gap-2">
                      <span className="min-w-0 flex-1 truncate" title={list.join(", ")}>
                        <span className="font-semibold text-slate-900 dark:text-slate-50">{t ? teacherName.get(t) ?? "Enseignant" : "Sans enseignant"}</span>
                        <span className="text-slate-500"> · {list.length} matière{list.length > 1 ? "s" : ""}</span>
                      </span>
                      {t ? (
                        <Link to={`/saisie-enseignant?teacherId=${t}`} className="shrink-0 text-xs font-semibold text-brand-700 hover:underline">
                          Saisir à sa place
                        </Link>
                      ) : (
                        <Link to="/affectations" className="shrink-0 text-xs font-semibold text-brand-700 hover:underline">
                          Choisir l’enseignant
                        </Link>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div data-tour="suivi-legend" className="mb-3 flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-300">
            <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm bg-emerald-500" /> Notes complètes</span>
            <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm bg-amber-400" /> Des élèves sans note</span>
            <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm bg-rose-400" /> Aucun devoir noté</span>
            <label className="ml-auto flex cursor-pointer items-center gap-2 text-sm">
              <input type="checkbox" checked={onlyMissing} onChange={(e) => setOnlyMissing(e.target.checked)} className="h-4 w-4 accent-brand-700" />
              Seulement ce qui manque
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
                  <th className="sticky left-0 z-10 border-b border-r border-slate-200 bg-white px-3 py-2 text-left text-xs font-semibold text-slate-600 dark:border-[var(--border)] dark:bg-[var(--surface)] dark:text-slate-300">Matière</th>
                  {states.map(({ c, ready: ok, none, partial }) => (
                    <th key={c.id} data-col={c.id} className="min-w-24 border-b border-r border-slate-200 px-2 py-2 align-top dark:border-[var(--border)]">
                      <Link to={`/classes/${c.id}?tab=notes`} className="block truncate text-center text-sm font-semibold text-slate-900 hover:text-brand-700 hover:underline dark:text-slate-50">
                        {c.name}
                      </Link>
                      <span className={cn("mt-0.5 block text-center text-[11px] font-semibold", ok ? "text-emerald-700" : "text-amber-700")}>
                        {ok ? "Prête" : `${none + partial} à finir`}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shownRows.map((r) => (
                  <tr key={r.id}>
                    <th scope="row" className="sticky left-0 z-10 max-w-64 truncate border-b border-r border-slate-100 bg-white px-3 py-1 text-left font-medium text-slate-800 dark:border-[var(--border)] dark:bg-[var(--surface)] dark:text-slate-100">
                      {r.name}
                    </th>
                    {cols.map((c) => {
                      const k = key(c.id, r.id);
                      if (!inProgramme.has(k)) {
                        return <td key={c.id} className="border-b border-r border-slate-100 bg-slate-50/60 text-center text-slate-300 dark:border-[var(--border)] dark:bg-slate-900/30 dark:text-slate-600">·</td>;
                      }
                      const st = statusOf(c.id, r.id);
                      const cell = cells.get(k);
                      const t = teacherOf.get(k);
                      const who = t ? teacherName.get(t) ?? "Enseignant" : "Sans enseignant";
                      const label = st === "none" ? "Aucun" : st === "partial" ? `${cell!.incomplete}/${cell!.evals} incompl.` : `${cell!.evals} devoir${cell!.evals > 1 ? "s" : ""}`;
                      return (
                        <td key={c.id} className="border-b border-r border-slate-100 p-0.5 dark:border-[var(--border)]">
                          <Link
                            to={t ? `/saisie-enseignant?teacherId=${t}` : "/affectations"}
                            title={`${r.name} · ${c.name} · ${who}\n${st === "none" ? "Aucun devoir noté ce Trimestre" : st === "partial" ? `${cell!.incomplete} devoir(s) où des élèves n’ont pas de note` : "Notes complètes"}`}
                            className={cn(
                              "flex h-8 min-w-20 items-center justify-center rounded px-1.5 text-xs font-semibold",
                              st === "done" && "bg-emerald-100 text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-100",
                              st === "partial" && "bg-amber-100 text-amber-900 dark:bg-amber-950/50 dark:text-amber-100",
                              st === "none" && "bg-rose-100 text-rose-900 dark:bg-rose-950/50 dark:text-rose-100",
                            )}
                          >
                            {label}
                          </Link>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </WideGrid>
          <p className="mt-2 text-xs text-slate-500">
            Touchez une case pour saisir les notes à la place de son enseignant. Un élève noté absent compte comme noté.
          </p>
        </>
      )}
    </div>
  );
}
