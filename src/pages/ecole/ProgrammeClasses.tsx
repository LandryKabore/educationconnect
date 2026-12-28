import { SectionTabs } from "@/components/admin/SectionTabs";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check, Minus, Plus } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import type { AcademicYear, ClassSection, Subject } from "@/lib/types";
import { SetupGuideBar } from "@/components/SetupGuideBar";
import { Modal } from "@/components/Modal";
import { cn } from "@/lib/utils";
import {
  SUBJECT_CATEGORIES,
  resolveSubjectCategory,
} from "@/lib/subjectCatalog";
import { sortClassesByProgression } from "@/lib/classCatalog";
import { fetchProgrammeCountsByClass } from "@/lib/programmeCounts";
import {
  PROGRAMME_TEMPLATES,
  classMatchesTemplate,
  getTemplate,
  matchTemplateToSchoolSubjects,
  type ProgrammeTemplateId,
} from "@/lib/programmeTemplates";
import { Button, Card, EmptyState, Select } from "@/components/ui";
import { PageBanner } from "@/components/PageBanner";

function SubjectRow({
  subject,
  checked,
  coef,
  onToggle,
  onCoefChange,
}: {
  subject: Subject;
  checked: boolean;
  coef: string;
  onToggle: () => void;
  onCoefChange: (value: string) => void;
}) {
  const n = Number(coef) || 1;
  const step = (d: number) => onCoefChange(String(Math.max(0.5, Math.round((n + d) * 2) / 2)));
  return (
    <div
      className={cn(
        "flex items-center gap-2 rounded-md border px-2.5 py-2 text-sm transition",
        checked
          ? "border-brand-600 bg-brand-50 dark:bg-emerald-950/30"
          : "border-slate-200 bg-white hover:border-brand-600 dark:border-[var(--border)] dark:bg-[var(--surface)]",
      )}
    >
      <button type="button" onClick={onToggle} aria-pressed={checked} className="flex min-w-0 flex-1 items-center gap-2 text-left">
        <span
          className={cn(
            "flex h-5 w-5 shrink-0 items-center justify-center rounded border",
            checked ? "border-brand-700 bg-brand-700 text-white" : "border-slate-300",
          )}
        >
          {checked ? <Check className="h-3.5 w-3.5" /> : null}
        </span>
        <span className="min-w-0 flex-1 truncate font-medium text-slate-900 dark:text-slate-50">{subject.name}</span>
      </button>
      {checked ? (
        <span className="flex shrink-0 items-center gap-1">
          <span className="text-xs text-slate-500">Coef.</span>
          <button type="button" onClick={() => step(-0.5)} className="flex h-7 w-7 items-center justify-center rounded border border-slate-300 bg-white text-slate-700 hover:border-brand-600 dark:border-[var(--border)] dark:bg-[var(--surface)] dark:text-slate-200" aria-label={`Baisser le coefficient de ${subject.name}`}>
            <Minus className="h-3.5 w-3.5" />
          </button>
          <input
            type="number"
            min="0.5"
            step="0.5"
            aria-label={`Coefficient ${subject.name}`}
            value={coef}
            onChange={(e) => onCoefChange(e.target.value)}
            className="h-7 w-11 rounded border border-slate-300 bg-white text-center text-sm font-semibold outline-none [appearance:textfield] focus:border-brand-600 dark:border-[var(--border)] dark:bg-[var(--surface)] [&::-webkit-inner-spin-button]:appearance-none"
          />
          <button type="button" onClick={() => step(0.5)} className="flex h-7 w-7 items-center justify-center rounded border border-slate-300 bg-white text-slate-700 hover:border-brand-600 dark:border-[var(--border)] dark:bg-[var(--surface)] dark:text-slate-200" aria-label={`Monter le coefficient de ${subject.name}`}>
            <Plus className="h-3.5 w-3.5" />
          </button>
        </span>
      ) : null}
    </div>
  );
}

const WIZARD_STEPS = ["Classes", "Matières", "Vérifier"] as const;

export default function ProgrammeClasses() {
  const { schoolId } = useAuth();
  const qc = useQueryClient();

  const [yearId, setYearId] = useState("");
  const [templateId, setTemplateId] = useState<ProgrammeTemplateId | "">("");
  const [progSubjects, setProgSubjects] = useState<Set<string>>(
    () => new Set(),
  );
  const [progClasses, setProgClasses] = useState<Set<string>>(
    () => new Set(),
  );
  const [subjectCoefs, setSubjectCoefs] = useState<Record<string, string>>({});
  const [applying, setApplying] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [showAllClasses, setShowAllClasses] = useState(false);
  const [showExtraSubjects, setShowExtraSubjects] = useState(false);
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3>(1);

  const { data: years = [] } = useQuery({
    queryKey: ["annees", schoolId],
    enabled: !!schoolId,
    queryFn: async () => {
      const { data } = await supabase
        .from("annees_scolaires")
        .select("*")
        .eq("school_id", schoolId!)
        .order("start_date", { ascending: false });
      return (data ?? []) as AcademicYear[];
    },
  });

  useEffect(() => {
    if (!yearId && years.length) {
      const current = years.find((y) => y.is_current) ?? years[0];
      setYearId(current.id);
    }
  }, [years, yearId]);

  const { data: subjects = [], isLoading: loadingSubjects } = useQuery({
    queryKey: ["matieres", schoolId],
    enabled: !!schoolId,
    queryFn: async () => {
      const { data } = await supabase
        .from("matieres")
        .select("*")
        .eq("school_id", schoolId!)
        .order("name");
      return (data ?? []) as Subject[];
    },
  });

  const { data: classes = [], isLoading: loadingClasses } = useQuery({
    queryKey: ["classes", schoolId],
    enabled: !!schoolId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("classes")
        .select("*")
        .eq("school_id", schoolId!)
        .order("name");
      if (error) throw error;
      return (data ?? []) as ClassSection[];
    },
  });

  const classesForYear = useMemo(
    () =>
      sortClassesByProgression(
        yearId ? classes.filter((c) => c.academic_year_id === yearId) : classes,
      ),
    [classes, yearId],
  );

  const subjectsByCategory = useMemo(() => {
    const map = new Map<string, Subject[]>();
    for (const s of subjects) {
      const cat = resolveSubjectCategory(s);
      const list = map.get(cat) ?? [];
      list.push(s);
      map.set(cat, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.name.localeCompare(b.name, "fr"));
    }
    const order = [...SUBJECT_CATEGORIES, "Autres"];
    return order
      .filter((cat) => (map.get(cat)?.length ?? 0) > 0)
      .map((cat) => ({ category: cat, items: map.get(cat)! }));
  }, [subjects]);

  const {
    data: programmeCounts = {},
    isError: programmeCountsError,
    error: programmeCountsErr,
    refetch: refetchProgrammeCounts,
  } = useQuery({
    queryKey: ["classes-with-programme", schoolId, "v4"],
    enabled: !!schoolId,
    queryFn: () => fetchProgrammeCountsByClass(schoolId!),
  });

  useEffect(() => {
    if (!programmeCountsError) return;
    const msg =
      programmeCountsErr instanceof Error
        ? programmeCountsErr.message
        : "Impossible de charger les programmes.";
    toast.error(msg);
  }, [programmeCountsError, programmeCountsErr]);

  const classesWithProg = useMemo(
    () => new Set(Object.keys(programmeCounts)),
    [programmeCounts],
  );

  const selectedTemplate = templateId ? getTemplate(templateId) : null;
  const isCustom = templateId === "custom";

  const templateMatch = useMemo(() => {
    if (!selectedTemplate || selectedTemplate.id === "custom") {
      return { matched: [], missing: [] as ReturnType<
        typeof matchTemplateToSchoolSubjects
      >["missing"] };
    }
    return matchTemplateToSchoolSubjects(subjects, selectedTemplate);
  }, [subjects, selectedTemplate]);

  const suggestedClasses = useMemo(() => {
    if (!selectedTemplate || selectedTemplate.id === "custom") {
      return classesForYear;
    }
    return classesForYear.filter((c) =>
      classMatchesTemplate(c, selectedTemplate),
    );
  }, [classesForYear, selectedTemplate]);

  const classesToShow = useMemo(() => {
    if (isCustom || showAllClasses || suggestedClasses.length === 0) {
      return classesForYear;
    }
    return suggestedClasses;
  }, [isCustom, showAllClasses, suggestedClasses, classesForYear]);

  const matchedSubjectIds = useMemo(
    () => new Set(templateMatch.matched.map((m) => m.subject.id)),
    [templateMatch],
  );

  const extraSchoolSubjects = useMemo(() => {
    if (isCustom) return [];
    return subjects.filter((s) => !matchedSubjectIds.has(s.id));
  }, [subjects, matchedSubjectIds, isCustom]);

  const applyTemplateSelection = (id: ProgrammeTemplateId) => {
    setTemplateId(id);
    setShowAllClasses(false);
    setShowExtraSubjects(false);
    const template = getTemplate(id);
    if (id === "custom") {
      setProgSubjects(new Set());
      setSubjectCoefs({});
      setProgClasses(new Set());
      setWizardStep(1);
      setModalOpen(true);
      return;
    }
    const { matched } = matchTemplateToSchoolSubjects(subjects, template);
    setProgSubjects(new Set(matched.map((m) => m.subject.id)));
    const coefs: Record<string, string> = {};
    for (const m of matched) coefs[m.subject.id] = String(m.coefficient);
    setSubjectCoefs(coefs);
    // the template's classes that still have no programme, else all of them
    const forTemplate = classesForYear.filter((c) => classMatchesTemplate(c, template));
    const todo = forTemplate.filter((c) => !classesWithProg.has(c.id));
    setProgClasses(new Set((todo.length ? todo : forTemplate).map((c) => c.id)));
    setWizardStep(1);
    setModalOpen(true);
    if (matched.length === 0) {
      toast.message(
        "Aucune matière de votre école ne correspond à ce modèle. Ajoutez-en dans Matières, ou choisissez Personnalisé.",
      );
    }
  };

  const toggleSubject = (id: string) => {
    setProgSubjects((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
        setSubjectCoefs((coefs) => {
          const copy = { ...coefs };
          delete copy[id];
          return copy;
        });
      } else {
        next.add(id);
        setSubjectCoefs((coefs) => ({
          ...coefs,
          [id]: coefs[id] && coefs[id] !== "" ? coefs[id] : "1",
        }));
      }
      return next;
    });
  };

  const setCoef = (id: string, value: string) => {
    setSubjectCoefs((prev) => ({ ...prev, [id]: value }));
  };

  const toggleClass = (id: string) => {
    setProgClasses((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleApply = async () => {
    if (!templateId) {
      toast.error("Choisissez d’abord un modèle de programme.");
      return;
    }
    if (progSubjects.size === 0) {
      toast.error("Cochez au moins une matière.");
      return;
    }
    if (progClasses.size === 0) {
      toast.error("Cochez au moins une classe.");
      return;
    }

    const bad = [...progSubjects].find((id) => {
      const coef = Number(subjectCoefs[id] ?? "0");
      return !coef || coef <= 0;
    });
    if (bad) {
      const name = subjects.find((s) => s.id === bad)?.name ?? "une matière";
      toast.error(`Coefficient invalide pour « ${name} » (doit être > 0).`);
      return;
    }

    setApplying(true);
    const payload = [...progClasses].flatMap((classId) =>
      [...progSubjects].map((subjectId) => ({
        class_section_id: classId,
        subject_id: subjectId,
        coefficient: Number(subjectCoefs[subjectId] ?? "1"),
      })),
    );

    const { error } = await supabase.from("programme_classe").upsert(payload, {
      onConflict: "class_section_id,subject_id",
    });
    setApplying(false);

    if (error) {
      toast.error(error.message || "Application impossible");
      return;
    }

    toast.success(
      `Programme appliqué : ${progSubjects.size} matière(s) → ${progClasses.size} classe(s)`,
    );
    setProgClasses(new Set());
    setModalOpen(false);
    void qc.invalidateQueries({
      queryKey: ["classes-with-programme", schoolId],
    });
    void qc.invalidateQueries({ queryKey: ["school-setup", schoolId] });
    void qc.invalidateQueries({ queryKey: ["programme-classe"] });
  };

  const isLoading = loadingSubjects || loadingClasses;
  /** the year's classes by level, in school order: [["CM2", [CM2 A, …]], …] */
  const classLevels = useMemo(() => {
    const map = new Map<string, ClassSection[]>();
    for (const c of classesForYear) {
      const parts = c.name.trim().split(/\s+/);
      const level = c.grade_level?.trim() || (parts.length > 1 ? parts.slice(0, -1).join(" ") : c.name);
      map.set(level, [...(map.get(level) ?? []), c]);
    }
    return [...map.entries()];
  }, [classesForYear]);
  const doneCount = classesForYear.filter((c) =>
    classesWithProg.has(c.id),
  ).length;
  const todoCount = classesForYear.length - doneCount;

  return (
    <div>
      <SetupGuideBar />
      <PageBanner
        title="Programme par classe"
        subtitle="Les matières et coefficients de chaque classe — un modèle pour plusieurs classes d’un coup, ou une classe à la fois"
        actions={
          years.length > 0 ? (
            <Select
              id="prog-annee"
              aria-label="Année scolaire"
              value={yearId}
              onChange={(e) => {
                setYearId(e.target.value);
                setProgClasses(new Set());
              }}
              className="h-10 min-w-44 bg-white text-slate-900"
            >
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
        <Card className="mb-6">
          <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
            Créez d’abord une année dans{" "}
            <Link to="/annees" className="font-medium underline">
              Années scolaires
            </Link>
            .
          </p>
        </Card>
      ) : null}

      {isLoading ? (
        <p className="text-slate-500">Chargement…</p>
      ) : subjects.length === 0 ? (
        <EmptyState message="Ajoutez d’abord des matières au catalogue." />
      ) : classesForYear.length === 0 ? (
        <EmptyState message="Créez d’abord des classes pour cette année." />
      ) : (
        <>
          {/* Progress */}
          <div className="mb-6 rounded-md border border-slate-200 bg-white p-4 dark:border-[var(--border)] dark:bg-[var(--surface)]">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-sm text-slate-900 dark:text-slate-50">
                <span className="text-2xl font-bold">{doneCount}</span>
                <span className="text-slate-500"> / {classesForYear.length}</span> classes ont un programme
              </p>
              <p className={cn("text-sm font-semibold", todoCount ? "text-amber-700" : "text-brand-700")}>
                {todoCount ? `${todoCount} à faire` : "Tout est prêt"}
              </p>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div className="h-full rounded-full bg-brand-600 transition-all" style={{ width: `${classesForYear.length ? (doneCount / classesForYear.length) * 100 : 0}%` }} />
            </div>
            {todoCount > 0 ? (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="text-xs text-slate-500">Sans programme :</span>
                {classesForYear
                  .filter((c) => !classesWithProg.has(c.id))
                  .slice(0, 12)
                  .map((c) => (
                    <Link
                      key={c.id}
                      to={`/classes/${c.id}?tab=programme`}
                      className="inline-flex h-8 items-center rounded-md border border-amber-300 bg-amber-50 px-2.5 text-xs font-semibold text-amber-900 hover:border-amber-500 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200"
                    >
                      {c.name}
                    </Link>
                  ))}
                {todoCount > 12 ? <span className="text-xs text-slate-500">+ {todoCount - 12}</span> : null}
              </div>
            ) : null}
            {programmeCountsError ? (
              <div className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
                Impossible de charger les programmes enregistrés.{" "}
                <button type="button" className="font-medium underline" onClick={() => void refetchProgrammeCounts()}>
                  Réessayer
                </button>
              </div>
            ) : null}
          </div>

          {/* Templates */}
          <section className="mb-6">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">Appliquer un modèle</h3>
            <p className="mb-3 mt-0.5 text-sm text-slate-500">Pour donner les mêmes matières à plusieurs classes d’un coup.</p>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {PROGRAMME_TEMPLATES.map((t) => {
                const custom = t.id === "custom";
                const matching = custom ? [] : classesForYear.filter((c) => classMatchesTemplate(c, t));
                const sansProg = matching.filter((c) => !classesWithProg.has(c.id)).length;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => applyTemplateSelection(t.id)}
                    className={cn(
                      "flex flex-col rounded-md border bg-white p-3 text-left transition hover:border-brand-600 hover:shadow-sm dark:bg-[var(--surface)]",
                      custom ? "border-dashed border-slate-300 dark:border-[var(--border)]" : "border-slate-200 dark:border-[var(--border)]",
                    )}
                  >
                    <span className="flex items-start justify-between gap-2">
                      <span className="font-semibold text-slate-900 dark:text-slate-50">{t.label}</span>
                      {custom ? null : sansProg > 0 ? (
                        <span className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800">{sansProg} à faire</span>
                      ) : matching.length ? (
                        <Check className="h-4 w-4 shrink-0 text-brand-700" aria-label="Toutes ont un programme" />
                      ) : null}
                    </span>
                    <span className="mt-1 line-clamp-2 text-xs text-slate-500">{t.description}</span>
                    <span className="mt-auto pt-2 text-xs font-medium text-slate-600 dark:text-slate-300">
                      {custom ? "Toutes les classes, au choix" : matching.length ? `${matching.length} classe${matching.length > 1 ? "s" : ""}` : "Aucune classe de ce type"}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* One class */}
          <section className="mb-6">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">Ajuster une classe</h3>
            <p className="mb-3 mt-0.5 text-sm text-slate-500">Touchez une classe pour changer un coefficient, ajouter une matière ou voir qui enseigne quoi.</p>
            <div className="divide-y divide-slate-100 rounded-md border border-slate-200 bg-white dark:divide-[var(--border)] dark:border-[var(--border)] dark:bg-[var(--surface)]">
              {classLevels.map(([level, items]) => (
                <div key={level} className="flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-center">
                  <span className="text-sm font-bold text-slate-900 sm:w-28 sm:shrink-0 dark:text-slate-50">{level}</span>
                  <div className="flex flex-1 flex-wrap gap-1.5">
                    {items.map((c) => {
                      const count = programmeCounts[c.id] ?? 0;
                      return (
                        <Link
                          key={c.id}
                          to={`/classes/${c.id}?tab=programme`}
                          className={cn(
                            "inline-flex h-9 items-center gap-2 rounded-md border px-3 text-sm font-medium transition",
                            count
                              ? "border-slate-200 bg-white text-slate-800 hover:border-brand-600 hover:text-brand-800 dark:border-[var(--border)] dark:bg-[var(--surface)] dark:text-slate-100"
                              : "border-amber-300 bg-amber-50 text-amber-900 hover:border-amber-500 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200",
                          )}
                        >
                          {c.name}
                          <span className={cn("text-xs font-normal", count ? "text-slate-500" : "text-amber-700")}>{count ? `${count} mat.` : "à faire"}</span>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </>
      )}

      <Modal
        open={modalOpen && !!templateId}
        onClose={() => setModalOpen(false)}
        title={selectedTemplate ? selectedTemplate.label : "Programme"}
        size="lg"
      >
        <ol className="mb-5 flex items-center gap-2">
          {WIZARD_STEPS.map((label, i) => {
            const n = (i + 1) as 1 | 2 | 3;
            const done = n < wizardStep;
            const current = n === wizardStep;
            return (
              <li key={label} className="flex flex-1 items-center gap-2">
                <button
                  type="button"
                  disabled={!done}
                  onClick={() => setWizardStep(n)}
                  className={cn("flex items-center gap-2 text-sm font-semibold", current ? "text-slate-900 dark:text-slate-50" : done ? "text-brand-700 hover:underline" : "text-slate-400")}
                >
                  <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-xs font-bold", current ? "bg-brand-700 text-white" : done ? "bg-brand-100 text-brand-800" : "bg-slate-100 text-slate-500 dark:bg-slate-800")}>
                    {done ? <Check className="h-3.5 w-3.5" /> : n}
                  </span>
                  <span className={current ? "inline" : "hidden sm:inline"}>{label}</span>
                </button>
                {i < WIZARD_STEPS.length - 1 ? <span className={cn("h-px flex-1", done ? "bg-brand-600" : "bg-slate-200 dark:bg-slate-700")} /> : null}
              </li>
            );
          })}
        </ol>

        {wizardStep === 1 ? (
          <div>
            <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-base font-semibold text-slate-900 dark:text-slate-50">À quelles classes l’appliquer ?</p>
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <button type="button" className="font-semibold text-brand-700 hover:underline" onClick={() => setProgClasses(new Set(classesToShow.map((c) => c.id)))}>
                  Toutes
                </button>
                <button type="button" className="font-semibold text-brand-700 hover:underline" onClick={() => setProgClasses(new Set(classesToShow.filter((c) => !classesWithProg.has(c.id)).map((c) => c.id)))}>
                  Sans programme
                </button>
                {progClasses.size > 0 ? (
                  <button type="button" className="font-semibold text-slate-500 hover:underline" onClick={() => setProgClasses(new Set())}>
                    Aucune
                  </button>
                ) : null}
              </div>
            </div>
            <p className="mb-4 text-sm text-slate-500">
              {isCustom
                ? "Touchez les classes qui recevront ces matières."
                : suggestedClasses.length === 0
                  ? "Aucune classe ne correspond d’elle-même à ce modèle : touchez les vôtres."
                  : `Les classes du modèle sans programme sont déjà cochées. Touchez une classe pour l’ajouter ou la retirer.`}
            </p>
            <div className="grid max-h-[22rem] gap-2 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3">
              {classesToShow.map((c) => {
                  const on = progClasses.has(c.id);
                  const count = programmeCounts[c.id] ?? 0;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggleClass(c.id)}
                      className={cn(
                        "flex items-center gap-2 rounded-md border px-3 py-2 text-left transition",
                        on
                          ? "border-brand-700 bg-brand-700 text-white"
                          : "border-slate-200 bg-white text-slate-800 hover:border-brand-600 dark:border-[var(--border)] dark:bg-[var(--surface)] dark:text-slate-100",
                      )}
                    >
                      <span className={cn("flex h-5 w-5 shrink-0 items-center justify-center rounded border", on ? "border-white bg-white text-brand-700" : "border-slate-300")}>
                        {on ? <Check className="h-3.5 w-3.5" /> : null}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold">{c.name}</span>
                        <span className={cn("block text-xs", on ? "text-white/80" : count ? "text-slate-500" : "text-amber-700")}>
                          {count ? `${count} matière${count > 1 ? "s" : ""} déjà` : "Pas de programme"}
                        </span>
                      </span>
                    </button>
                  );
                })}
            </div>
            {!isCustom && suggestedClasses.length > 0 ? (
              <button type="button" className="mt-3 text-xs font-semibold text-brand-700 hover:underline" onClick={() => setShowAllClasses((v) => !v)}>
                {showAllClasses ? `Seulement les ${suggestedClasses.length} classes du modèle` : `Voir aussi les autres classes (${classesForYear.length - suggestedClasses.length})`}
              </button>
            ) : null}
          </div>
        ) : null}

        {wizardStep === 2 ? (
          <div>
            <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-base font-semibold text-slate-900 dark:text-slate-50">Quelles matières, avec quel coefficient ?</p>
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <span className="text-slate-500">{progSubjects.size} cochée{progSubjects.size > 1 ? "s" : ""}</span>
                {isCustom ? (
                  <button
                    type="button"
                    className="font-semibold text-brand-700 hover:underline"
                    onClick={() => {
                      setProgSubjects(new Set(subjects.map((s) => s.id)));
                      setSubjectCoefs((prev) => {
                        const next = { ...prev };
                        for (const s of subjects) if (!next[s.id]) next[s.id] = "1";
                        return next;
                      });
                    }}
                  >
                    Tout cocher
                  </button>
                ) : null}
              </div>
            </div>
            <p className="mb-4 text-sm text-slate-500">
              {isCustom
                ? "Touchez les matières de votre école à mettre dans ces classes, puis réglez leur coefficient."
                : "Les matières du modèle déjà présentes dans votre école sont cochées, avec leur coefficient habituel."}
            </p>

            <div className="max-h-[22rem] space-y-4 overflow-y-auto pr-1">
              {isCustom ? (
                subjectsByCategory.map(({ category, items }) => (
                  <div key={category}>
                    <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">{category}</p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {items.map((s) => (
                        <SubjectRow key={s.id} subject={s} checked={progSubjects.has(s.id)} coef={subjectCoefs[s.id] ?? "1"} onToggle={() => toggleSubject(s.id)} onCoefChange={(v) => setCoef(s.id, v)} />
                      ))}
                    </div>
                  </div>
                ))
              ) : (
                <>
                  {matchedSubjectIds.size === 0 && !extraSchoolSubjects.some((s) => progSubjects.has(s.id)) ? (
                    <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
                      Aucune matière de ce modèle n’existe encore dans votre école. Ajoutez-en une ci-dessous, ou créez-la dans{" "}
                      <Link to="/matieres" className="font-medium underline" onClick={() => setModalOpen(false)}>
                        Matières
                      </Link>
                      .
                    </p>
                  ) : (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {subjects
                        .filter((s) => matchedSubjectIds.has(s.id) || progSubjects.has(s.id))
                        .map((s) => (
                          <SubjectRow key={s.id} subject={s} checked={progSubjects.has(s.id)} coef={subjectCoefs[s.id] ?? "1"} onToggle={() => toggleSubject(s.id)} onCoefChange={(v) => setCoef(s.id, v)} />
                        ))}
                    </div>
                  )}
                  {extraSchoolSubjects.some((s) => !progSubjects.has(s.id)) ? (
                    <div>
                      <button type="button" className="text-sm font-semibold text-brand-700 hover:underline" onClick={() => setShowExtraSubjects((v) => !v)}>
                        {showExtraSubjects ? "Masquer les autres matières" : `+ Une autre matière de l’école (${extraSchoolSubjects.filter((s) => !progSubjects.has(s.id)).length})`}
                      </button>
                      {showExtraSubjects ? (
                        <div className="mt-2 grid gap-2 sm:grid-cols-2">
                          {extraSchoolSubjects
                            .filter((s) => !progSubjects.has(s.id))
                            .map((s) => (
                              <SubjectRow key={s.id} subject={s} checked={false} coef={subjectCoefs[s.id] ?? "1"} onToggle={() => toggleSubject(s.id)} onCoefChange={(v) => setCoef(s.id, v)} />
                            ))}
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </>
              )}
              <p className="text-xs text-slate-500">
                Une matière manque ? Créez-la dans{" "}
                <Link to="/matieres" className="font-medium text-brand-700 underline" onClick={() => setModalOpen(false)}>
                  Matières
                </Link>
                .
              </p>
            </div>
          </div>
        ) : null}

        {wizardStep === 3 ? (
          <div className="space-y-4">
            <p className="text-base font-semibold text-slate-900 dark:text-slate-50">
              {progSubjects.size} matière{progSubjects.size > 1 ? "s" : ""} → {progClasses.size} classe{progClasses.size > 1 ? "s" : ""}
            </p>
            <div className="rounded-md border border-slate-200 p-3 dark:border-[var(--border)]">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Matières</p>
              <div className="flex flex-wrap gap-1.5">
                {subjects
                  .filter((s) => progSubjects.has(s.id))
                  .map((s) => (
                    <span key={s.id} className="inline-flex items-center gap-1.5 rounded-md bg-brand-50 px-2.5 py-1 text-sm font-medium text-brand-900 dark:bg-emerald-950/40 dark:text-brand-100">
                      {s.name}
                      <span className="text-xs font-normal text-brand-700">coef. {subjectCoefs[s.id] ?? "1"}</span>
                    </span>
                  ))}
              </div>
              <p className="mb-2 mt-4 text-xs font-semibold uppercase tracking-wide text-slate-500">Classes</p>
              <div className="flex flex-wrap gap-1.5">
                {classesForYear
                  .filter((c) => progClasses.has(c.id))
                  .map((c) => (
                    <span key={c.id} className="rounded-md bg-slate-100 px-2.5 py-1 text-sm font-medium text-slate-800 dark:bg-slate-800 dark:text-slate-100">
                      {c.name}
                    </span>
                  ))}
              </div>
            </div>
            <p className="rounded-md bg-slate-50 px-3 py-2 text-sm text-slate-600 dark:bg-slate-900/40 dark:text-slate-300">
              Les matières que ces classes ont déjà restent en place. Si une de ces matières y est déjà, son coefficient est remplacé par celui-ci.
            </p>
          </div>
        ) : null}

        <div className="sticky -bottom-5 -mx-5 -mb-5 mt-6 flex flex-wrap items-center gap-2 border-t border-slate-200 bg-white px-5 py-3 dark:border-[var(--border)] dark:bg-[var(--surface)]">
          <span className="mr-auto text-xs text-slate-500">
            {progClasses.size} classe{progClasses.size > 1 ? "s" : ""} · {progSubjects.size} matière{progSubjects.size > 1 ? "s" : ""}
          </span>
          {wizardStep === 1 ? (
            <Button type="button" variant="ghost" onClick={() => setModalOpen(false)}>
              Annuler
            </Button>
          ) : (
            <Button type="button" variant="ghost" disabled={applying} onClick={() => setWizardStep((wizardStep - 1) as 1 | 2)}>
              Retour
            </Button>
          )}
          {wizardStep < 3 ? (
            <Button
              type="button"
              disabled={wizardStep === 1 ? progClasses.size === 0 : progSubjects.size === 0}
              onClick={() => setWizardStep((wizardStep + 1) as 2 | 3)}
            >
              Suivant
            </Button>
          ) : (
            <Button type="button" disabled={applying || progSubjects.size === 0 || progClasses.size === 0} onClick={() => void handleApply()}>
              {applying ? "Application…" : "Appliquer"}
            </Button>
          )}
        </div>
      </Modal>

      {subjects.length === 0 ? (
        <p className="text-sm text-slate-500">
          <Link to="/matieres" className="font-medium text-brand-700 underline">
            Aller aux matières
          </Link>
        </p>
      ) : classesForYear.length === 0 ? (
        <p className="text-sm text-slate-500">
          <Link to="/classes" className="font-medium text-brand-700 underline">
            Aller aux classes
          </Link>
        </p>
      ) : null}
    </div>
  );
}
