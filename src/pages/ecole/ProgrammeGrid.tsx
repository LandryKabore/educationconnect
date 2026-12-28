import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, Copy, Info, Loader2, MoveHorizontal, Sparkles, Wand2 } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import type { AcademicYear, ClassSection, Subject } from "@/lib/types";
import { findSubject, gridFor, levelLabel, levelOrder, parseClass, type GridSpec, type Level } from "@/lib/programmeGrid";
import { cn } from "@/lib/utils";
import { SetupGuideBar } from "@/components/SetupGuideBar";
import { SectionTabs } from "@/components/admin/SectionTabs";
import { PageBanner } from "@/components/PageBanner";
import { Modal } from "@/components/Modal";
import { ConfirmPasswordDialog } from "@/components/ConfirmPasswordDialog";
import { Button, EmptyState, Select } from "@/components/ui";

type ProgRow = { id: string; class_section_id: string; subject_id: string; coefficient: number };
/** A subject of the grid: one the school has, or one a model will create when saving. */
type Row = { id: string; name: string; isNew: boolean; code?: string };
type ClassCol = ClassSection & { level: Level | null; series: string | null; grid: GridSpec[] | null };

const NO_ROWS: ProgRow[] = [];
const key = (classId: string, subjectId: string) => `${classId}|${subjectId}`;
const newId = (code: string) => `new:${code}`;
const fmt = (n: number) => String(n).replace(".", ",");
const parseCoef = (v: string) => Number(v.replace(",", ".").trim());

/** Fetch every row of a large query, 1,000 at a time (the API's page size). */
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
 * Programmes: every class of the year in one grid — subjects in rows, classes in columns,
 * the coefficient in each cell (empty = not taught in that class). Each class can be
 * filled with its level's usual programme; missing subjects are created on saving.
 */
export default function ProgrammeGrid() {
  const { schoolId } = useAuth();
  const qc = useQueryClient();
  const [yearId, setYearId] = useState("");
  const [draft, setDraft] = useState<Map<string, string>>(() => new Map());
  const [pendingNew, setPendingNew] = useState<Map<string, GridSpec>>(() => new Map());
  const [copyFrom, setCopyFrom] = useState<ClassCol | null>(null);
  const [copyTo, setCopyTo] = useState<Set<string>>(() => new Set());
  const [review, setReview] = useState(false);
  const [askPassword, setAskPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  // the grid is wider than the screen as soon as there are a few classes: show it clearly
  const scroller = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false, hidden: 0 });
  const measure = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    const left = el.scrollLeft > 4;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
    // how many class columns are out of view
    const box = el.getBoundingClientRect();
    let hidden = 0;
    el.querySelectorAll<HTMLElement>("[data-col]").forEach((th) => {
      const r = th.getBoundingClientRect();
      if (r.right > box.right + 2 || r.left < box.left + 208) hidden += r.right > box.right + 2 ? 1 : 0;
    });
    setEdges({ left, right, hidden });
  }, []);
  const scrollBy = (dir: 1 | -1) => scroller.current?.scrollBy({ left: dir * Math.max(240, (scroller.current?.clientWidth ?? 600) * 0.7), behavior: "smooth" });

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

  const { data: subjects = [], isLoading: loadingSubjects } = useQuery({
    queryKey: ["matieres", schoolId],
    enabled: !!schoolId,
    queryFn: async () => {
      const { data, error } = await supabase.from("matieres").select("*").eq("school_id", schoolId!).order("name");
      if (error) throw error;
      return (data ?? []) as Subject[];
    },
  });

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

  const { data: savedData, isLoading: loadingProg, dataUpdatedAt } = useQuery({
    queryKey: ["programme-grid", schoolId, yearId, classIds.join(",")],
    enabled: classIds.length > 0,
    queryFn: () =>
      fetchAll<ProgRow>((from, to) =>
        supabase.from("programme_classe").select("id, class_section_id, subject_id, coefficient").in("class_section_id", classIds).order("id").range(from, to),
      ),
  });

  const { data: assignments = [] } = useQuery({
    queryKey: ["programme-grid-assignments", schoolId, classIds.join(",")],
    enabled: classIds.length > 0,
    queryFn: () =>
      fetchAll<{ class_section_id: string; subject_id: string }>((from, to) =>
        supabase.from("affectations_enseignement").select("class_section_id, subject_id").in("class_section_id", classIds).order("id").range(from, to),
      ),
  });
  const saved = savedData ?? NO_ROWS;
  const assigned = useMemo(() => new Set(assignments.map((a) => key(a.class_section_id, a.subject_id))), [assignments]);

  const savedMap = useMemo(() => {
    const m = new Map<string, ProgRow>();
    for (const r of saved) m.set(key(r.class_section_id, r.subject_id), r);
    return m;
  }, [saved]);

  // a new year, or fresh data after saving: start again from what is saved
  useEffect(() => {
    setDraft(new Map());
    setPendingNew(new Map());
  }, [yearId, dataUpdatedAt]);

  const cols: ClassCol[] = useMemo(
    () =>
      classes
        .map((c) => {
          const parsed = parseClass(c.name, c.grade_level);
          return { ...c, level: parsed?.level ?? null, series: parsed?.series ?? null, grid: parsed ? gridFor(parsed.level, parsed.series) : null };
        })
        .sort((a, b) => levelOrder(a.level) - levelOrder(b.level) || a.name.localeCompare(b.name, "fr", { numeric: true })),
    [classes],
  );

  const valueOf = (classId: string, subjectId: string): string => {
    const k = key(classId, subjectId);
    if (draft.has(k)) return draft.get(k)!;
    const r = savedMap.get(k);
    return r ? fmt(r.coefficient) : "";
  };
  const isChanged = (classId: string, subjectId: string) => {
    const k = key(classId, subjectId);
    if (!draft.has(k)) return false;
    const r = savedMap.get(k);
    const v = draft.get(k)!.trim();
    return r ? v === "" || parseCoef(v) !== Number(r.coefficient) : v !== "";
  };

  const rows: Row[] = useMemo(() => {
    const used = new Set(saved.map((r) => r.subject_id));
    for (const [k, v] of draft) if (v.trim()) used.add(k.split("|")[1]);
    const own: Row[] = subjects.map((x) => ({ id: x.id, name: x.name, isNew: false }));
    const fresh: Row[] = [...pendingNew.values()].map((x) => ({ id: newId(x.code), name: x.name, isNew: true, code: x.code }));
    return [...own, ...fresh].sort((a, b) => Number(used.has(b.id)) - Number(used.has(a.id)) || a.name.localeCompare(b.name, "fr"));
  }, [subjects, pendingNew, saved, draft]);

  const setCell = (classId: string, subjectId: string, v: string) =>
    setDraft((prev) => {
      const next = new Map(prev);
      next.set(key(classId, subjectId), v.replace(/[^0-9.,]/g, ""));
      return next;
    });

  /** Put a class's level programme in its column (other subjects of the class stay). */
  const applyModel = (cs: ClassCol[]) => {
    const created = new Map(pendingNew);
    const next = new Map(draft);
    for (const c of cs) {
      for (const spec of c.grid ?? []) {
        const subject = findSubject(subjects, spec);
        const id = subject?.id ?? newId(spec.code);
        if (!subject) created.set(spec.code, spec);
        next.set(key(c.id, id), fmt(spec.coefficient));
      }
    }
    setPendingNew(created);
    setDraft(next);
  };

  // a class with no subject at all: shown in amber, with a way to reach it
  const isEmpty = (c: ClassCol) => rows.every((r) => !valueOf(c.id, r.id).trim());
  const emptyCols = cols.filter(isEmpty);
  const emptyWithModel = emptyCols.filter((c) => c.grid);
  const goTo = (classId: string) =>
    scroller.current?.querySelector<HTMLElement>(`[data-col="${classId}"]`)?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  const noModel = cols.filter((c) => !c.grid);

  const copyColumn = () => {
    if (!copyFrom) return;
    const next = new Map(draft);
    for (const target of copyTo) for (const r of rows) next.set(key(target, r.id), valueOf(copyFrom.id, r.id));
    setDraft(next);
    toast.success(`Programme de ${copyFrom.name} copié dans ${copyTo.size} classe${copyTo.size > 1 ? "s" : ""} — pensez à enregistrer`);
    setCopyFrom(null);
  };

  // what saving will do
  const plan = useMemo(() => {
    const inserts: { classId: string; subjectId: string; coefficient: number }[] = [];
    const updates: { classId: string; subjectId: string; coefficient: number }[] = [];
    const deletes: ProgRow[] = [];
    let invalid = 0;
    for (const [k, raw] of draft) {
      const [classId, subjectId] = k.split("|");
      const v = raw.trim();
      const before = savedMap.get(k);
      if (!v) {
        if (before) deletes.push(before);
        continue;
      }
      const n = parseCoef(v);
      if (!(n > 0) || n > 20) {
        invalid += 1;
        continue;
      }
      if (!before) inserts.push({ classId, subjectId, coefficient: n });
      else if (Number(before.coefficient) !== n) updates.push({ classId, subjectId, coefficient: n });
    }
    const newSubjects = [...pendingNew.values()].filter((spec) => inserts.some((i) => i.subjectId === newId(spec.code)));
    const lostAssignments = deletes.filter((d) => assigned.has(key(d.class_section_id, d.subject_id))).length;
    return { inserts, updates, deletes, invalid, newSubjects, lostAssignments, count: inserts.length + updates.length + deletes.length };
  }, [draft, savedMap, pendingNew, assigned]);

  const save = async () => {
    if (!schoolId) return;
    setSaving(true);
    try {
      // 1. the subjects a model needs and the school does not have yet
      const idFor = new Map<string, string>();
      if (plan.newSubjects.length) {
        const { data, error } = await supabase
          .from("matieres")
          .insert(plan.newSubjects.map((x) => ({ school_id: schoolId, name: x.name, code: x.code, coefficient: 1 })))
          .select("id, code");
        if (error) throw error;
        for (const r of (data ?? []) as { id: string; code: string }[]) idFor.set(newId(r.code), r.id);
      }
      const real = (id: string) => idFor.get(id) ?? id;
      // 2. added and changed coefficients
      const upserts = [...plan.inserts, ...plan.updates]
        .filter((x) => !x.subjectId.startsWith("new:") || idFor.has(x.subjectId))
        .map((x) => ({ class_section_id: x.classId, subject_id: real(x.subjectId), coefficient: x.coefficient }));
      for (let i = 0; i < upserts.length; i += 500) {
        const { error } = await supabase.from("programme_classe").upsert(upserts.slice(i, i + 500), { onConflict: "class_section_id,subject_id" });
        if (error) throw error;
      }
      // 3. subjects taken out of a class, with their teacher assignments there
      for (const d of plan.deletes) {
        const { error } = await supabase.from("programme_classe").delete().eq("id", d.id);
        if (error) throw error;
        await supabase.from("affectations_enseignement").delete().eq("class_section_id", d.class_section_id).eq("subject_id", d.subject_id);
      }
      toast.success("Programmes enregistrés");
      for (const k of [["programme-grid"], ["programme-grid-assignments"], ["matieres", schoolId], ["school-setup", schoolId], ["classes-with-programme", schoolId], ["programme-classe"], ["class-assignments"], ["affectations", schoolId]])
        void qc.invalidateQueries({ queryKey: k });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Enregistrement impossible");
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [measure, classes, subjects, savedData]);

  const loading = loadingSubjects || loadingClasses || (classIds.length > 0 && loadingProg);
  const levels = useMemo(() => {
    const out: { label: string; span: number }[] = [];
    for (const c of cols) {
      const label = c.level ? levelLabel(c.level) : "Autres";
      if (out.length && out[out.length - 1].label === label) out[out.length - 1].span += 1;
      else out.push({ label, span: 1 });
    }
    return out;
  }, [cols]);

  const summary = [
    plan.newSubjects.length ? `${plan.newSubjects.length} matière${plan.newSubjects.length > 1 ? "s" : ""} créée${plan.newSubjects.length > 1 ? "s" : ""} (${plan.newSubjects.map((x) => x.name).join(", ")})` : null,
    plan.inserts.length ? `${plan.inserts.length} matière${plan.inserts.length > 1 ? "s" : ""} ajoutée${plan.inserts.length > 1 ? "s" : ""} à des classes` : null,
    plan.updates.length ? `${plan.updates.length} coefficient${plan.updates.length > 1 ? "s" : ""} changé${plan.updates.length > 1 ? "s" : ""}` : null,
    plan.deletes.length ? `${plan.deletes.length} matière${plan.deletes.length > 1 ? "s" : ""} retirée${plan.deletes.length > 1 ? "s" : ""} de classes${plan.lostAssignments ? `, avec ${plan.lostAssignments} affectation${plan.lostAssignments > 1 ? "s" : ""} d’enseignant` : ""}` : null,
  ].filter(Boolean) as string[];

  return (
    <div className={cn(plan.count > 0 && "pb-24")}>
      <SetupGuideBar />
      <PageBanner
        title="Programmes"
        subtitle="Les matières et coefficients de toutes les classes, sur une seule grille. Une case vide : la matière n’est pas enseignée dans cette classe."
        actions={
          years.length > 0 ? (
            <Select id="prog-annee" aria-label="Année scolaire" value={yearId} onChange={(e) => setYearId(e.target.value)} className="h-10 min-w-44 bg-white text-slate-900">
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
      ) : cols.length === 0 ? (
        <div className="rounded-md border border-slate-200 bg-white px-4 py-6 text-sm text-slate-600 dark:border-[var(--border)] dark:bg-[var(--surface)] dark:text-slate-300">
          Pas encore de classe pour cette année.{" "}
          <Link to="/classes" className="font-semibold text-brand-700 hover:underline">
            Créer les classes
          </Link>
        </div>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-3">
            {emptyWithModel.length > 0 ? (
              <Button type="button" onClick={() => applyModel(emptyWithModel)}>
                <Wand2 className="h-4 w-4" />
                {emptyWithModel.length > 1
                  ? `Remplir les ${emptyWithModel.length} classes vides avec leur programme habituel`
                  : `Remplir ${emptyWithModel[0].name} avec son programme habituel`}
              </Button>
            ) : null}
            <p className="flex items-start gap-1.5 text-xs text-slate-500">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              Les programmes habituels utilisent des coefficients courants : vérifiez-les avec la grille officielle et changez une case si besoin.
            </p>
          </div>
          {emptyCols.length > 0 ? (
            <div className="mb-3 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-100">
              <span className="font-semibold">
                {emptyCols.length > 1 ? `${emptyCols.length} classes n’ont aucune matière` : "1 classe n’a aucune matière"}
              </span>{" "}
              : elles ne peuvent pas avoir de notes ni de bulletin. Touchez-en une pour la voir dans la grille :
              <span className="mt-1.5 flex flex-wrap gap-1.5">
                {emptyCols.map((c) => (
                  <button key={c.id} type="button" onClick={() => goTo(c.id)} className="rounded border border-amber-400 bg-white px-2 py-0.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 dark:bg-transparent dark:text-amber-100">
                    {c.name}
                  </button>
                ))}
              </span>
            </div>
          ) : null}
          {noModel.length > 0 ? (
            <p className="mb-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
              Pas de programme habituel pour {noModel.map((c) => c.name).join(", ")} : remplissez {noModel.length > 1 ? "ces classes" : "cette classe"} à la main, ou copiez une autre classe.
            </p>
          ) : null}

          {edges.left || edges.right ? (
            <div className="mb-2 flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
              <MoveHorizontal className="h-4 w-4 shrink-0 text-brand-700" />
              <span className="min-w-0 flex-1">
                Faites défiler la grille vers la droite ou la gauche pour voir toutes les classes
                {edges.hidden > 0 ? <span className="font-semibold text-slate-900 dark:text-slate-50"> · encore {edges.hidden} classe{edges.hidden > 1 ? "s" : ""} à droite</span> : null}
              </span>
              <span className="flex shrink-0 gap-1">
                <Button type="button" size="sm" variant="outline" disabled={!edges.left} onClick={() => scrollBy(-1)} aria-label="Voir les classes à gauche">
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <Button type="button" size="sm" variant="outline" disabled={!edges.right} onClick={() => scrollBy(1)} aria-label="Voir les classes à droite">
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </span>
            </div>
          ) : null}
          <div className="relative">
          {edges.left ? <div className="pointer-events-none absolute inset-y-0 left-52 z-20 w-8 bg-gradient-to-r from-slate-900/15 to-transparent" aria-hidden /> : null}
          {edges.right ? (
            <button
              type="button"
              onClick={() => scrollBy(1)}
              className="absolute inset-y-0 right-0 z-20 flex w-12 items-center justify-end bg-gradient-to-l from-white via-white/80 to-transparent pr-1.5 text-brand-700 dark:from-[var(--surface)] dark:via-[var(--surface)]/80"
              aria-label="Voir les classes à droite"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-700 text-white shadow-md">
                <ChevronRight className="h-4 w-4" />
              </span>
            </button>
          ) : null}
          {edges.left ? (
            <button
              type="button"
              onClick={() => scrollBy(-1)}
              className="absolute inset-y-0 left-52 z-20 flex w-10 items-center justify-start pl-1 text-brand-700"
              aria-label="Voir les classes à gauche"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-700 text-white shadow-md">
                <ChevronLeft className="h-4 w-4" />
              </span>
            </button>
          ) : null}
          <div ref={scroller} onScroll={measure} className="overflow-x-auto rounded-md border border-slate-200 bg-white dark:border-[var(--border)] dark:bg-[var(--surface)]">
            <table className="border-collapse text-sm">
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
                  {cols.map((c) => (
                    <th key={c.id} data-col={c.id} className={cn("min-w-24 border-b border-r border-slate-200 px-2 py-2 align-top dark:border-[var(--border)]", isEmpty(c) && "bg-amber-50 dark:bg-amber-950/30")}>
                      <Link to={`/classes/${c.id}?tab=programme`} className="block truncate text-center text-sm font-semibold text-slate-900 hover:text-brand-700 hover:underline dark:text-slate-50">
                        {c.name}
                      </Link>
                      {isEmpty(c) ? <span className="mx-auto mt-1 block w-fit rounded bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">Aucune matière</span> : null}
                      <span className="mt-1 flex justify-center gap-1">
                        <button
                          type="button"
                          disabled={!c.grid}
                          onClick={() => applyModel([c])}
                          className="rounded p-1 text-slate-400 hover:bg-brand-50 hover:text-brand-700 disabled:opacity-30"
                          title={c.grid ? "Remplir avec le programme habituel" : "Pas de programme habituel pour cette classe"}
                          aria-label={`Remplir ${c.name} avec le programme habituel`}
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCopyFrom(c);
                            setCopyTo(new Set(cols.filter((x) => x.id !== c.id && x.level && x.level === c.level && x.series === c.series).map((x) => x.id)));
                          }}
                          className="rounded p-1 text-slate-400 hover:bg-brand-50 hover:text-brand-700"
                          title="Copier vers d’autres classes"
                          aria-label={`Copier le programme de ${c.name}`}
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-900/30">
                    <th scope="row" className="sticky left-0 z-10 max-w-64 truncate border-b border-r border-slate-100 bg-white px-3 py-1 text-left font-medium text-slate-800 dark:border-[var(--border)] dark:bg-[var(--surface)] dark:text-slate-100">
                      {r.name}
                      {r.isNew ? <span className="ml-1.5 rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-semibold text-sky-800">nouvelle</span> : null}
                    </th>
                    {cols.map((c) => {
                      const v = valueOf(c.id, r.id);
                      const changed = isChanged(c.id, r.id);
                      const bad = v.trim() !== "" && !(parseCoef(v) > 0 && parseCoef(v) <= 20);
                      return (
                        <td key={c.id} className={cn("border-b border-r border-slate-100 p-0.5 text-center dark:border-[var(--border)]", isEmpty(c) && "bg-amber-50/70 dark:bg-amber-950/20")}>
                          <input
                            value={v}
                            onChange={(e) => setCell(c.id, r.id, e.target.value)}
                            inputMode="decimal"
                            aria-label={`Coefficient de ${r.name} en ${c.name}`}
                            placeholder="—"
                            title={v ? undefined : `${r.name} n’est pas enseignée en ${c.name} : tapez un coefficient pour l’ajouter`}
                            className={cn(
                              "h-8 w-16 rounded border text-center text-sm tabular-nums outline-none focus:border-brand-600 focus:ring-1 focus:ring-brand-600",
                              bad
                                ? "border-rose-400 bg-rose-50 text-rose-900"
                                : changed
                                  ? "border-amber-400 bg-amber-50 font-semibold text-amber-950"
                                  : v
                                    ? "border-transparent bg-brand-50 font-semibold text-brand-900 dark:bg-emerald-950/40 dark:text-brand-100"
                                    : "border-transparent bg-transparent text-slate-400 placeholder:text-slate-300 hover:border-slate-200 focus:placeholder:text-transparent dark:placeholder:text-slate-600 dark:hover:border-[var(--border)]",
                            )}
                          />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Une matière manque ?{" "}
            <Link to="/matieres" className="font-semibold text-brand-700 hover:underline">
              Ajoutez-la dans Matières
            </Link>
            , elle apparaîtra ici.
          </p>
        </>
      )}

      {plan.count > 0 || plan.invalid > 0 ? (
        <div className="fixed inset-x-3 bottom-3 z-40 mx-auto max-w-4xl rounded-md border border-slate-200 bg-white px-4 py-3 shadow-xl lg:left-[19.5rem] lg:right-6 dark:border-[var(--border)] dark:bg-[var(--surface)]">
          <div className="flex flex-wrap items-center gap-3">
            <p className="min-w-0 flex-1 text-sm text-slate-700 dark:text-slate-200">
              {plan.invalid > 0 ? (
                <span className="font-semibold text-rose-700">
                  {plan.invalid} coefficient{plan.invalid > 1 ? "s" : ""} à corriger (entre 0,5 et 20)
                </span>
              ) : (
                <>
                  <span className="font-semibold">
                    {plan.count} changement{plan.count > 1 ? "s" : ""}
                  </span>{" "}
                  <span className="text-slate-500">non enregistré{plan.count > 1 ? "s" : ""}</span>
                </>
              )}
            </p>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={saving}
              onClick={() => {
                setDraft(new Map());
                setPendingNew(new Map());
              }}
            >
              Tout annuler
            </Button>
            <Button type="button" disabled={saving || plan.invalid > 0} onClick={() => setReview(true)}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Enregistrer
            </Button>
          </div>
        </div>
      ) : null}

      {review ? (
        <Modal open title="Enregistrer les programmes ?" onClose={() => setReview(false)}>
          <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700 dark:text-slate-200">
            {summary.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
          {plan.deletes.length ? (
            <p className="mt-3 text-sm text-slate-500">Les notes déjà saisies restent ; la matière ne compte plus dans la moyenne de ces classes.</p>
          ) : null}
          <div className="mt-5 flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setReview(false)}>
              Revenir
            </Button>
            <Button
              type="button"
              onClick={() => {
                setReview(false);
                if (plan.deletes.length) setAskPassword(true);
                else void save();
              }}
            >
              Enregistrer
            </Button>
          </div>
        </Modal>
      ) : null}

      <ConfirmPasswordDialog
        open={askPassword}
        title="Retirer des matières de classes"
        description={`${summary.join(" · ")}. Saisissez votre mot de passe administrateur pour confirmer.`}
        confirmLabel="Enregistrer"
        onCancel={() => setAskPassword(false)}
        onVerified={async () => {
          setAskPassword(false);
          await save();
        }}
      />

      {copyFrom ? (
        <Modal open title={`Copier le programme de ${copyFrom.name}`} onClose={() => setCopyFrom(null)}>
          <p className="text-sm text-slate-600 dark:text-slate-300">Les classes cochées auront exactement les mêmes matières et coefficients que {copyFrom.name}.</p>
          <div className="mt-3 max-h-72 space-y-1 overflow-y-auto rounded-md border border-slate-200 p-2 dark:border-[var(--border)]">
            {cols
              .filter((c) => c.id !== copyFrom.id)
              .map((c) => (
                <label key={c.id} className={cn("flex cursor-pointer items-center gap-3 rounded px-2 py-1.5 text-sm", copyTo.has(c.id) ? "bg-brand-50 dark:bg-emerald-950/40" : "hover:bg-slate-50 dark:hover:bg-slate-900/40")}>
                  <input
                    type="checkbox"
                    className="h-4 w-4"
                    checked={copyTo.has(c.id)}
                    onChange={() =>
                      setCopyTo((prev) => {
                        const next = new Set(prev);
                        if (next.has(c.id)) next.delete(c.id);
                        else next.add(c.id);
                        return next;
                      })
                    }
                  />
                  <span className="flex-1 font-medium text-slate-900 dark:text-slate-100">{c.name}</span>
                  <span className="text-xs text-slate-500">{c.level ? levelLabel(c.level) : ""}</span>
                </label>
              ))}
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCopyFrom(null)}>
              Annuler
            </Button>
            <Button type="button" disabled={copyTo.size === 0} onClick={copyColumn}>
              Copier dans {copyTo.size} classe{copyTo.size > 1 ? "s" : ""}
            </Button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
