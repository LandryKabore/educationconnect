import { SectionTabs } from "@/components/admin/SectionTabs";
import { useEffect, useMemo, useRef, useState } from "react";
import { ReadOnlyBanner, useModuleReadOnly } from "@/components/ReadOnlyBanner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { isPast } from "date-fns";
import { fr } from "date-fns/locale";
import { toast } from "sonner";
import { CheckCircle2, PenLine, Plus, Trash2 } from "lucide-react";
import { Link } from "react-router-dom";
import { DateRangeFilter, inDateRange, type DateRange } from "@/components/DateRangeFilter";
import { useAuth } from "@/contexts/AuthContext";
import { formatExamSchedule } from "@/lib/assignmentKinds";
import { TRIMESTER_PERIODS } from "@/lib/averages";
import { ClassColorDot } from "@/components/ClassColor";
import { ConfirmPasswordDialog } from "@/components/ConfirmPasswordDialog";
import { Modal } from "@/components/Modal";
import { formatDateSafe, parseValidDate } from "@/lib/dateFr";
import { periodOptionLabel, writeStoredGradingPeriod } from "@/lib/gradingPeriod";
import { useResolvedGradingPeriod } from "@/hooks/useGradingPeriodState";
import { supabase } from "@/lib/supabase";
import type { ClassSection, Evaluation, Profile, Subject } from "@/lib/types";
import { sortClassesByProgression } from "@/lib/classCatalog";
import { cn, fullName, joinProfile } from "@/lib/utils";
import { Button, EmptyState, Input, Label, Select, Textarea, TimeInput24 } from "@/components/ui";
import { PageBanner } from "@/components/PageBanner";

type StatusFilter = "pending" | "upcoming" | "past" | "all";

function isExamPast(exam: {
  eval_date: string | null;
  end_time?: string | null;
}): boolean {
  if (!exam.eval_date) return false;
  const end = exam.end_time?.slice(0, 5);
  const iso = end
    ? `${exam.eval_date}T${end}:00`
    : `${exam.eval_date}T23:59:59`;
  const date = parseValidDate(iso);
  return !!date && isPast(date);
}

/** Created already confirmed (admin) — not a teacher proposal that was later approved. */
function wasCreatedConfirmed(exam: {
  admin_confirmed: boolean;
  confirmed_at: string | null;
  created_at: string;
}): boolean {
  if (!exam.admin_confirmed || !exam.confirmed_at) return false;
  const confirmed = new Date(exam.confirmed_at).getTime();
  const created = new Date(exam.created_at).getTime();
  if (Number.isNaN(confirmed) || Number.isNaN(created)) return false;
  return Math.abs(confirmed - created) < 10_000;
}

type ExamRow = Evaluation & {
  classes: { id: string; name: string } | null;
  matieres: { name: string } | null;
  teacher: { first_name: string; last_name: string } | null;
};

const TABS: [StatusFilter, string][] = [
  ["pending", "À confirmer"],
  ["upcoming", "À venir"],
  ["past", "Passés"],
  ["all", "Tous"],
];

export default function ExamensEcole() {
  const readOnly = useModuleReadOnly("devoirs");
  const { schoolId, user } = useAuth();
  const qc = useQueryClient();
  const [filter, setFilter] = useState<StatusFilter>("upcoming");
  const [classId, setClassId] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [examClassId, setExamClassId] = useState("");
  const [examSubjectId, setExamSubjectId] = useState("");
  const [examTeacherId, setExamTeacherId] = useState("");
  const { suggested: suggestedPeriod, closedLabels, ready: periodsReady } =
    useResolvedGradingPeriod(TRIMESTER_PERIODS, { schoolId });
  const examPeriodTouched = useRef(false);
  const [examPeriod, setExamPeriod] = useState(suggestedPeriod);
  useEffect(() => {
    if (!periodsReady || examPeriodTouched.current) return;
    setExamPeriod(suggestedPeriod);
  }, [periodsReady, suggestedPeriod]);
  const [examTitle, setExamTitle] = useState("");
  const [examDescription, setExamDescription] = useState("");
  const [examDueDate, setExamDueDate] = useState("");
  const [examStartTime, setExamStartTime] = useState("08:00");
  const [examEndTime, setExamEndTime] = useState("10:00");
  const [examSaving, setExamSaving] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<ExamRow | null>(null);

  const { data: classes = [] } = useQuery({
    queryKey: ["classes", schoolId],
    enabled: !!schoolId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("classes")
        .select("id, name, grade_level")
        .eq("school_id", schoolId!)
        .order("name");
      if (error) throw error;
      return sortClassesByProgression((data ?? []) as ClassSection[]);
    },
  });

  const classIds = useMemo(() => classes.map((c) => c.id), [classes]);

  const { data: subjects = [] } = useQuery({
    queryKey: ["matieres", schoolId],
    enabled: !!schoolId && showForm,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("matieres")
        .select("*")
        .eq("school_id", schoolId!)
        .order("name");
      if (error) throw error;
      return (data ?? []) as Subject[];
    },
  });

  const { data: teachers = [] } = useQuery({
    queryKey: ["enseignants-profils", schoolId],
    enabled: !!schoolId && showForm,
    queryFn: async () => {
      const { data: roles } = await supabase
        .from("roles_utilisateurs")
        .select("user_id, profils(*)")
        .eq("school_id", schoolId!)
        .eq("role", "teacher")
        .eq("active", true);
      return (roles ?? [])
        .map((r) => joinProfile<Profile>((r as { profils: unknown }).profils))
        .filter((p): p is Profile => !!p?.id);
    },
  });

  const { data: assignments = [] } = useQuery({
    queryKey: ["affectations", schoolId, "v2"],
    enabled: !!schoolId && showForm,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("classes")
        .select(
          "id, affectations_enseignement(teacher_id, class_section_id, subject_id)",
        )
        .eq("school_id", schoolId!);
      if (error) throw error;
      const rows: {
        teacher_id: string;
        class_section_id: string;
        subject_id: string;
      }[] = [];
      for (const cls of data ?? []) {
        const affs = (
          cls as {
            affectations_enseignement?: {
              teacher_id: string;
              class_section_id: string;
              subject_id: string;
            }[] | null;
          }
        ).affectations_enseignement;
        if (!Array.isArray(affs)) continue;
        for (const a of affs) rows.push(a);
      }
      return rows;
    },
  });

  const examTeachers = useMemo(() => {
    if (!examClassId) return teachers;
    const ids = new Set(
      assignments
        .filter((a) => a.class_section_id === examClassId)
        .map((a) => a.teacher_id),
    );
    if (examTeacherId) ids.add(examTeacherId);
    if (ids.size === 0) return teachers;
    return teachers.filter((t) => ids.has(t.id));
  }, [teachers, assignments, examClassId, examTeacherId]);

  const examSubjects = useMemo(() => {
    if (!examTeacherId || !examClassId) return [];
    const subjectIds = new Set(
      assignments
        .filter(
          (a) =>
            a.teacher_id === examTeacherId &&
            a.class_section_id === examClassId,
        )
        .map((a) => a.subject_id),
    );
    if (examSubjectId) subjectIds.add(examSubjectId);
    return subjects
      .filter((s) => subjectIds.has(s.id))
      .sort((a, b) => a.name.localeCompare(b.name, "fr"));
  }, [assignments, examTeacherId, examClassId, subjects, examSubjectId]);

  const { data: examsRaw = [], isLoading } = useQuery({
    queryKey: ["ecole-examens", schoolId, classId],
    enabled: !!schoolId && classIds.length > 0,
    queryFn: async () => {
      let q = supabase
        .from("evaluations")
        .select(
          "*, classes(id, name), matieres(name), teacher:profils!evaluations_teacher_id_fkey(first_name, last_name)",
        )
        .eq("type", "examen")
        .in("class_section_id", classId ? [classId] : classIds)
        .order("eval_date", { ascending: true, nullsFirst: false });

      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as unknown as ExamRow[];
    },
  });

  const [periodF, setPeriodF] = useState("");
  const [subjectF, setSubjectF] = useState("");
  const [teacherF, setTeacherF] = useState("");
  const [dates, setDates] = useState<DateRange>({ from: "", to: "" });
  const [openExam, setOpenExam] = useState<ExamRow | null>(null);
  const teacherOf = (e: ExamRow) => (e.teacher ? fullName(e.teacher.first_name, e.teacher.last_name) : "");

  /** what the sub-filters can offer: what's actually in the list */
  const subOptions = useMemo(() => {
    const periods = new Set<string>();
    const subjectsSet = new Set<string>();
    const teachersSet = new Set<string>();
    for (const e of examsRaw) {
      if (e.period_label) periods.add(e.period_label);
      if (e.matieres?.name) subjectsSet.add(e.matieres.name);
      const t = teacherOf(e);
      if (t) teachersSet.add(t);
    }
    const sortFr = (a: string, b: string) => a.localeCompare(b, "fr", { numeric: true });
    return { periods: [...periods].sort(sortFr), subjects: [...subjectsSet].sort(sortFr), teachers: [...teachersSet].sort(sortFr) };
  }, [examsRaw]);

  const narrowed = useMemo(
    () =>
      examsRaw.filter(
        (e) =>
          (!periodF || e.period_label === periodF) &&
          (!subjectF || e.matieres?.name === subjectF) &&
          (!teacherF || teacherOf(e) === teacherF) &&
          inDateRange(dates, e.eval_date),
      ),
    [examsRaw, periodF, subjectF, teacherF, dates],
  );
  const subActive = !!(periodF || subjectF || teacherF || dates.from || dates.to);

  const counts = useMemo(() => {
    const c: Record<StatusFilter, number> = { pending: 0, upcoming: 0, past: 0, all: narrowed.length };
    for (const e of narrowed) {
      if (isExamPast(e)) c.past += 1;
      else {
        c.upcoming += 1;
        if (!e.admin_confirmed) c.pending += 1;
      }
    }
    return c;
  }, [narrowed]);

  const exams = useMemo(() => {
    if (filter === "pending") return narrowed.filter((e) => !e.admin_confirmed && !isExamPast(e));
    if (filter === "upcoming") return narrowed.filter((e) => !isExamPast(e));
    if (filter === "past") return narrowed.filter((e) => isExamPast(e));
    return narrowed;
  }, [narrowed, filter]);

  // teachers' proposals waiting: open on « À confirmer » once
  const pickedTab = useRef(false);
  useEffect(() => {
    if (pickedTab.current || isLoading) return;
    pickedTab.current = true;
    if (counts.pending > 0) setFilter("pending");
  }, [isLoading, counts.pending]);

  const resetForm = () => {
    setShowForm(false);
    setExamClassId("");
    setExamSubjectId("");
    setExamTeacherId("");
    examPeriodTouched.current = false;
    setExamPeriod(suggestedPeriod);
    setExamTitle("");
    setExamDescription("");
    setExamDueDate("");
    setExamStartTime("08:00");
    setExamEndTime("10:00");
  };

  const openCreate = () => {
    setExamClassId(classId || classes[0]?.id || "");
    setExamSubjectId("");
    setExamTeacherId("");
    examPeriodTouched.current = false;
    setExamPeriod(suggestedPeriod);
    setExamTitle("");
    setExamDescription("");
    setExamDueDate("");
    setExamStartTime("08:00");
    setExamEndTime("10:00");
    setShowForm(true);
  };

  const handleSaveExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !examClassId) return;
    if (!examTeacherId || !examSubjectId) {
      toast.error("Choisissez l’enseignant et la matière");
      return;
    }
    if (!examTitle.trim()) {
      toast.error("Indiquez un titre");
      return;
    }
    if (!examDueDate) {
      toast.error("Indiquez la date du devoir");
      return;
    }
    if (!examStartTime || !examEndTime) {
      toast.error("Indiquez le créneau horaire (début et fin)");
      return;
    }
    if (examStartTime >= examEndTime) {
      toast.error("L’heure de fin doit être après l’heure de début");
      return;
    }

    const { data: conflicts, error: conflictError } = await supabase
      .from("evaluations")
      .select("id, title, start_time, end_time, matieres(name)")
      .eq("type", "examen")
      .eq("class_section_id", examClassId)
      .eq("eval_date", examDueDate)
      .limit(1);
    if (conflictError) {
      toast.error(conflictError.message || "Vérification impossible");
      return;
    }
    const conflict = conflicts?.[0] as
      unknown as | {
          title: string;
          matieres: { name: string } | null;
          start_time: string | null;
          end_time: string | null;
        }
      | undefined;
    if (conflict) {
      const subject = conflict.matieres?.name ?? "Matière";
      const slot = formatExamSchedule({
        due_date: examDueDate,
        start_time: conflict.start_time,
        end_time: conflict.end_time,
      });
      toast.error(
        `Un devoir est déjà prévu ce jour pour cette classe (${subject}${
          slot ? ` · ${slot}` : ""
        }). Choisissez une autre date.`,
      );
      return;
    }

    setExamSaving(true);
    const now = new Date().toISOString();
    const { error } = await supabase.from("evaluations").insert({
      class_section_id: examClassId,
      subject_id: examSubjectId,
      teacher_id: examTeacherId,
      period_label: examPeriod,
      title: examTitle.trim(),
      description: examDescription.trim() || null,
      eval_date: examDueDate,
      type: "examen",
      start_time: examStartTime,
      end_time: examEndTime,
      admin_confirmed: true,
      confirmed_at: now,
      confirmed_by: user.id,
    });
    setExamSaving(false);

    if (error) {
      if (error.code === "23505") {
        toast.error(
          "Un devoir est déjà prévu ce jour pour cette classe. Choisissez une autre date.",
        );
        return;
      }
      toast.error(error.message || "Création impossible");
      return;
    }

    toast.success("Devoir créé et confirmé — visible pour les élèves");
    resetForm();
    void qc.invalidateQueries({ queryKey: ["ecole-examens"] });
    void qc.invalidateQueries({ queryKey: ["examens-en-attente"] });
    void qc.invalidateQueries({ queryKey: ["evaluations"] });
    void qc.invalidateQueries({ queryKey: ["mes-devoirs"] });
    void qc.invalidateQueries({ queryKey: ["teacher-mes-devoirs"] });
    void qc.invalidateQueries({ queryKey: ["student-home"] });
    void qc.invalidateQueries({ queryKey: ["teacher-home"] });
    void qc.invalidateQueries({ queryKey: ["ecole-home"] });
  };

  const setConfirmed = async (exam: ExamRow, confirmed: boolean) => {
    if (!user) return;
    setBusyId(exam.id);
    const { error } = await supabase
      .from("evaluations")
      .update({
        admin_confirmed: confirmed,
        confirmed_at: confirmed ? new Date().toISOString() : null,
        confirmed_by: confirmed ? user.id : null,
      })
      .eq("id", exam.id);
    setBusyId(null);
    if (error) {
      toast.error(error.message || "Mise à jour impossible");
      return;
    }
    toast.success(
      confirmed
        ? "Devoir confirmé — visible pour les élèves"
        : "Confirmation retirée — le devoir n’est plus visible pour les élèves",
    );
    void qc.invalidateQueries({ queryKey: ["ecole-examens"] });
    void qc.invalidateQueries({ queryKey: ["examens-en-attente"] });
    void qc.invalidateQueries({ queryKey: ["evaluations"] });
    void qc.invalidateQueries({ queryKey: ["mes-devoirs"] });
    void qc.invalidateQueries({ queryKey: ["teacher-mes-devoirs"] });
    void qc.invalidateQueries({ queryKey: ["student-home"] });
    void qc.invalidateQueries({ queryKey: ["teacher-home"] });
    void qc.invalidateQueries({ queryKey: ["ecole-home"] });
  };

  // Two devoirs for one class on one day: overlapping times are a conflict, otherwise a warning.
  const clashes = useMemo(() => {
    const toMin = (t: string | null) => (t ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) : null);
    const byDay = new Map<string, ExamRow[]>();
    for (const e of examsRaw) {
      if (!e.eval_date) continue;
      const k = `${e.class_section_id}|${e.eval_date}`;
      byDay.set(k, [...(byDay.get(k) ?? []), e]);
    }
    const out = new Map<string, { overlap: ExamRow | null; sameDay: number }>();
    for (const list of byDay.values()) {
      if (list.length < 2) continue;
      for (const e of list) {
        const others = list.filter((o) => o.id !== e.id);
        const s1 = toMin(e.start_time);
        const e1 = toMin(e.end_time) ?? (s1 != null ? s1 + 60 : null);
        const overlap =
          others.find((o) => {
            const s2 = toMin(o.start_time);
            const e2 = toMin(o.end_time) ?? (s2 != null ? s2 + 60 : null);
            return s1 != null && e1 != null && s2 != null && e2 != null && s1 < e2 && s2 < e1;
          }) ?? null;
        out.set(e.id, { overlap, sameDay: list.length });
      }
    }
    return out;
  }, [examsRaw]);

  const pendingReady = useMemo(
    () => examsRaw.filter((e) => !e.admin_confirmed && !isExamPast(e) && !!e.eval_date && !clashes.get(e.id)?.overlap),
    [examsRaw, clashes],
  );
  const pendingBlocked = useMemo(
    () => examsRaw.filter((e) => !e.admin_confirmed && !isExamPast(e) && (!e.eval_date || !!clashes.get(e.id)?.overlap)).length,
    [examsRaw, clashes],
  );
  const [confirmAll, setConfirmAll] = useState(false);
  const [confirmingAll, setConfirmingAll] = useState(false);
  const confirmReady = async () => {
    if (!user || pendingReady.length === 0) return;
    setConfirmingAll(true);
    const now = new Date().toISOString();
    const ids = pendingReady.map((e) => e.id);
    let failed = false;
    for (let i = 0; i < ids.length; i += 200) {
      const { error } = await supabase
        .from("evaluations")
        .update({ admin_confirmed: true, confirmed_at: now, confirmed_by: user.id })
        .in("id", ids.slice(i, i + 200));
      if (error) {
        failed = true;
        toast.error(error.message || "Confirmation impossible");
        break;
      }
    }
    setConfirmingAll(false);
    setConfirmAll(false);
    if (!failed) toast.success(`${ids.length} devoir${ids.length > 1 ? "s" : ""} confirmé${ids.length > 1 ? "s" : ""} — visibles pour les élèves`);
    for (const k of ["ecole-examens", "examens-en-attente", "evaluations", "mes-devoirs", "teacher-mes-devoirs", "student-home", "teacher-home", "ecole-home"])
      void qc.invalidateQueries({ queryKey: [k] });
  };

  const deleteExam = async (exam: ExamRow) => {
    setBusyId(exam.id);
    const { error } = await supabase.from("evaluations").delete().eq("id", exam.id);
    setBusyId(null);
    if (error) {
      toast.error(error.message || "Suppression impossible");
      return;
    }
    toast.success("Devoir supprimé");
    setPendingDelete(null);
    void qc.invalidateQueries({ queryKey: ["ecole-examens"] });
    void qc.invalidateQueries({ queryKey: ["examens-en-attente"] });
    void qc.invalidateQueries({ queryKey: ["evaluations"] });
    void qc.invalidateQueries({ queryKey: ["mes-devoirs"] });
    void qc.invalidateQueries({ queryKey: ["teacher-mes-devoirs"] });
    void qc.invalidateQueries({ queryKey: ["student-home"] });
    void qc.invalidateQueries({ queryKey: ["teacher-home"] });
    void qc.invalidateQueries({ queryKey: ["ecole-home"] });
  };

  /** exams by day (agenda), most recent first for « Passés » */
  const days = useMemo(() => {
    const key = (e: ExamRow) => `${e.eval_date ?? "9999-99-99"}T${(e.start_time ?? "99:99").slice(0, 5)}`;
    const order = new Map(classes.map((c, i) => [c.id, i]));
    const sorted = [...exams].sort((a, b) => {
      const cmp = key(a).localeCompare(key(b)) || (order.get(a.class_section_id) ?? 999) - (order.get(b.class_section_id) ?? 999);
      return filter === "past" ? -cmp : cmp;
    });
    const map = new Map<string, ExamRow[]>();
    for (const e of sorted) {
      const d = e.eval_date ?? "_";
      map.set(d, [...(map.get(d) ?? []), e]);
    }
    return [...map.entries()];
  }, [exams, classes, filter]);

  return (
    <div>
      <ConfirmPasswordDialog
        open={!!pendingDelete}
        title={
          pendingDelete
            ? `Supprimer « ${pendingDelete.title} » ?`
            : "Confirmer"
        }
        description="Ce devoir et les notes associées seront définitivement retirés. Saisissez votre mot de passe administrateur pour confirmer."
        confirmLabel="Supprimer le devoir"
        onCancel={() => setPendingDelete(null)}
        onVerified={async () => {
          if (pendingDelete) await deleteExam(pendingDelete);
        }}
      />
      <PageBanner
        title="Devoirs"
        subtitle="Créez un devoir pour une classe, ou confirmez ceux proposés par les enseignants"
        actions={
          <Button type="button" onClick={openCreate} disabled={readOnly || classes.length === 0}>
            <Plus className="h-4 w-4" />
            Créer un devoir
          </Button>
        }
      />
      <SectionTabs group="notes" />
      {readOnly ? <ReadOnlyBanner module="devoirs" /> : null}

      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div className="inline-flex flex-wrap rounded-md border border-slate-200 bg-white p-1 dark:border-[var(--border)] dark:bg-[var(--surface)]">
          {TABS.map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={cn(
                "rounded px-3 py-1.5 text-sm font-medium transition",
                filter === key ? "bg-brand-700 text-white" : "text-slate-600 hover:text-brand-800 dark:text-slate-300",
              )}
            >
              {label}
              <span
                className={cn(
                  "ml-1.5 text-xs",
                  filter === key ? "text-white/80" : key === "pending" && counts.pending > 0 ? "rounded bg-amber-500 px-1.5 py-0.5 font-bold text-white" : "text-slate-400",
                )}
              >
                {counts[key]}
              </span>
            </button>
          ))}
        </div>
        <Select id="exam-classe" aria-label="Classe" value={classId} onChange={(e) => setClassId(e.target.value)} className="h-10 w-auto min-w-44">
          <option value="">Toutes les classes</option>
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
      </div>

      {examsRaw.length > 0 ? (
        <div className="-mt-2 mb-5 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 dark:border-[var(--border)] dark:bg-slate-900/40">
          <DateRangeFilter value={dates} onChange={setDates} />
          {subOptions.periods.length > 1 ? (
            <div className="flex flex-wrap items-center gap-1">
              <span className="mr-1 text-xs font-semibold text-slate-500">Trimestre</span>
              {["", ...subOptions.periods].map((p) => (
                <button
                  key={p || "_all"}
                  type="button"
                  onClick={() => setPeriodF(p)}
                  className={cn(
                    "rounded px-2.5 py-1 text-xs font-medium transition",
                    periodF === p ? "bg-brand-700 text-white" : "bg-white text-slate-600 hover:text-brand-800 dark:bg-[var(--surface)] dark:text-slate-300",
                  )}
                >
                  {p || "Tous"}
                </button>
              ))}
            </div>
          ) : null}
          <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
            Matière
            <select
              value={subjectF}
              onChange={(e) => setSubjectF(e.target.value)}
              className="h-8 rounded border border-slate-200 bg-white px-2 text-sm font-normal text-slate-800 dark:border-[var(--border)] dark:bg-[var(--surface)] dark:text-slate-100"
            >
              <option value="">Toutes</option>
              {subOptions.subjects.map((x) => (
                <option key={x} value={x}>
                  {x}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
            Enseignant
            <select
              value={teacherF}
              onChange={(e) => setTeacherF(e.target.value)}
              className="h-8 rounded border border-slate-200 bg-white px-2 text-sm font-normal text-slate-800 dark:border-[var(--border)] dark:bg-[var(--surface)] dark:text-slate-100"
            >
              <option value="">Tous</option>
              {subOptions.teachers.map((x) => (
                <option key={x} value={x}>
                  {x}
                </option>
              ))}
            </select>
          </label>
          {subActive ? (
            <button
              type="button"
              onClick={() => {
                setPeriodF("");
                setSubjectF("");
                setTeacherF("");
                setDates({ from: "", to: "" });
              }}
              className="ml-auto text-xs font-semibold text-brand-700 hover:underline"
            >
              Effacer les filtres
            </button>
          ) : null}
        </div>
      ) : null}

      {filter === "pending" && counts.pending > 0 ? (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          <p className="min-w-0 flex-1">
            Proposés par les enseignants : les élèves ne les voient qu’une fois la date confirmée.
            {pendingBlocked ? ` ${pendingBlocked} à regarder d’abord (sans date ou à la même heure qu’un autre devoir de la classe).` : ""}
          </p>
          {!readOnly && pendingReady.length > 0 ? (
            <Button type="button" size="sm" onClick={() => setConfirmAll(true)}>
              <CheckCircle2 className="h-4 w-4" />
              Confirmer les {pendingReady.length} sans conflit
            </Button>
          ) : null}
        </div>
      ) : null}

      {confirmAll ? (
        <Modal open title={`Confirmer ${pendingReady.length} devoir${pendingReady.length > 1 ? "s" : ""} ?`} onClose={() => setConfirmAll(false)}>
          <p className="text-sm text-slate-700 dark:text-slate-200">
            Ils deviennent visibles pour les élèves et leurs parents. Les devoirs sans date ou à la même heure qu’un autre devoir de la classe ne sont pas confirmés.
          </p>
          <ul className="mt-3 max-h-56 divide-y divide-slate-100 overflow-y-auto rounded-md border border-slate-200 text-sm dark:divide-[var(--border)] dark:border-[var(--border)]">
            {pendingReady.map((e) => (
              <li key={e.id} className="px-3 py-1.5">
                <span className="font-semibold">{e.classes?.name}</span> · {e.matieres?.name ?? "Matière"} ·{" "}
                <span className="text-slate-500">{e.eval_date ? formatDateSafe(e.eval_date, "EEE d MMM", { locale: fr }) : ""}{e.start_time ? ` ${e.start_time.slice(0, 5)}` : ""}</span>
                {(clashes.get(e.id)?.sameDay ?? 0) > 1 ? <span className="ml-1 text-xs text-amber-700">· {clashes.get(e.id)!.sameDay} devoirs ce jour</span> : null}
              </li>
            ))}
          </ul>
          <div className="mt-5 flex justify-end gap-2">
            <Button type="button" variant="outline" disabled={confirmingAll} onClick={() => setConfirmAll(false)}>
              Annuler
            </Button>
            <Button type="button" disabled={confirmingAll} onClick={() => void confirmReady()}>
              {confirmingAll ? "Confirmation…" : "Confirmer"}
            </Button>
          </div>
        </Modal>
      ) : null}

      {isLoading ? (
        <p className="text-slate-500">Chargement…</p>
      ) : exams.length === 0 ? (
        <EmptyState
          message={
            filter === "pending"
              ? "Aucun devoir en attente de confirmation."
              : filter === "past"
                ? "Aucun devoir passé pour cette sélection."
                : filter === "upcoming"
                  ? "Aucun devoir à venir."
                  : "Aucun devoir pour cette sélection."
          }
        />
      ) : (
        <div className="space-y-4">
          {days.map(([day, list]) => (
            <section key={day} className="overflow-hidden rounded-md border border-slate-200 bg-white dark:border-[var(--border)] dark:bg-[var(--surface)]">
              <h3 className="border-b border-slate-100 bg-slate-50 px-4 py-2 text-sm font-semibold capitalize text-slate-700 dark:border-[var(--border)] dark:bg-slate-900/40 dark:text-slate-200">
                {day === "_" ? "Date à fixer" : formatDateSafe(day, "EEEE d MMMM yyyy", { locale: fr })}
                <span className="ml-2 text-xs font-normal normal-case text-slate-500">
                  {list.length} devoir{list.length > 1 ? "s" : ""}
                </span>
              </h3>
              <ul className="divide-y divide-slate-100 dark:divide-[var(--border)]">
                {list.map((exam) => {
                  const past = isExamPast(exam);
                  const teacherName = exam.teacher ? fullName(exam.teacher.first_name, exam.teacher.last_name) : "Enseignant";
                  const time = exam.start_time ? `${exam.start_time.slice(0, 5)}${exam.end_time ? `–${exam.end_time.slice(0, 5)}` : ""}` : "—";
                  return (
                    <li key={exam.id} className={cn("flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-900/40", past && "opacity-70")}>
                      <button type="button" onClick={() => setOpenExam(exam)} className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1 text-left" title="Ouvrir le devoir">
                      <span className="w-24 shrink-0 text-sm tabular-nums text-slate-500">{time}</span>
                      <span className="flex w-28 shrink-0 items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-50">
                        <ClassColorDot id={exam.class_section_id} name={exam.classes?.name ?? ""} />
                        <span className="truncate">{exam.classes?.name ?? "Classe"}</span>
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-slate-900 dark:text-slate-50">
                          {exam.matieres?.name ?? "Matière"}
                          <span className="font-normal text-slate-500"> · {exam.title}</span>
                        </span>
                        <span className="block truncate text-xs text-slate-500">
                          {teacherName}
                          {exam.period_label ? ` · ${exam.period_label}` : ""}
                          {exam.description ? ` · ${exam.description}` : ""}
                        </span>
                        {!past && clashes.get(exam.id)?.overlap ? (
                          <span className="mt-0.5 block text-xs font-semibold text-rose-700">
                            Même heure que {clashes.get(exam.id)!.overlap!.matieres?.name ?? "un autre devoir"} dans cette classe
                          </span>
                        ) : !past && (clashes.get(exam.id)?.sameDay ?? 0) > 1 ? (
                          <span className="mt-0.5 block text-xs font-semibold text-amber-700">
                            {clashes.get(exam.id)!.sameDay} devoirs le même jour pour cette classe
                          </span>
                        ) : null}
                      </span>
                      <span
                        className={cn(
                          "shrink-0 rounded px-2 py-0.5 text-xs font-semibold",
                          past
                            ? "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                            : exam.admin_confirmed
                              ? "bg-brand-50 text-brand-800 dark:bg-emerald-950/40 dark:text-brand-100"
                              : "bg-amber-100 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200",
                        )}
                      >
                        {past ? "Passé" : exam.admin_confirmed ? "Confirmé" : "À confirmer"}
                      </span>
                      </button>
                      {readOnly ? null : (
                        <span className="flex shrink-0 items-center gap-1">
                          {!past && !exam.admin_confirmed ? (
                            <Button type="button" size="sm" disabled={busyId === exam.id || !exam.eval_date} onClick={() => void setConfirmed(exam, true)} title={!exam.eval_date ? "Fixez d’abord une date" : undefined}>
                              <CheckCircle2 className="h-4 w-4" />
                              {busyId === exam.id ? "…" : "Confirmer"}
                            </Button>
                          ) : !past && exam.admin_confirmed && !wasCreatedConfirmed(exam) ? (
                            <Button type="button" size="sm" variant="ghost" disabled={busyId === exam.id} onClick={() => void setConfirmed(exam, false)}>
                              Retirer la confirmation
                            </Button>
                          ) : null}
                          <button
                            type="button"
                            disabled={busyId === exam.id}
                            onClick={() => setPendingDelete(exam)}
                            className="rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50 dark:hover:bg-rose-950/40"
                            aria-label={`Supprimer ${exam.title}`}
                            title="Supprimer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}

      {openExam ? (
        <Modal open={!!openExam} title={`${openExam.matieres?.name ?? "Devoir"} · ${openExam.classes?.name ?? ""}`} onClose={() => setOpenExam(null)} size="lg">
          {(() => {
            const e = examsRaw.find((x) => x.id === openExam.id) ?? openExam;
            const past = isExamPast(e);
            const time = e.start_time ? `${e.start_time.slice(0, 5)}${e.end_time ? ` – ${e.end_time.slice(0, 5)}` : ""}` : "Heure à fixer";
            return (
              <div className="space-y-4">
                <div>
                  <p className="text-lg font-semibold text-slate-900 dark:text-slate-50">{e.title}</p>
                  <span
                    className={cn(
                      "mt-1 inline-block rounded px-2 py-0.5 text-xs font-semibold",
                      past ? "bg-slate-100 text-slate-600" : e.admin_confirmed ? "bg-brand-50 text-brand-800" : "bg-amber-100 text-amber-900",
                    )}
                  >
                    {past ? "Passé" : e.admin_confirmed ? "Confirmé — visible pour les élèves" : "À confirmer — pas encore visible pour les élèves"}
                  </span>
                </div>
                <dl className="grid gap-3 rounded-md border border-slate-200 p-4 text-sm sm:grid-cols-2 dark:border-[var(--border)]">
                  {[
                    ["Date", e.eval_date ? formatDateSafe(e.eval_date, "EEEE d MMMM yyyy", { locale: fr }) : "À fixer"],
                    ["Heure", time],
                    ["Classe", e.classes?.name ?? "—"],
                    ["Matière", e.matieres?.name ?? "—"],
                    ["Enseignant", teacherOf(e) || "—"],
                    ["Trimestre", e.period_label || "—"],
                  ].map(([k, v]) => (
                    <div key={k}>
                      <dt className="text-xs text-slate-500">{k}</dt>
                      <dd className="font-medium first-letter:uppercase text-slate-900 dark:text-slate-50">{v}</dd>
                    </div>
                  ))}
                </dl>
                {e.description ? <p className="whitespace-pre-wrap rounded-md bg-slate-50 p-3 text-sm text-slate-700 dark:bg-slate-900/40 dark:text-slate-200">{e.description}</p> : null}
                <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4 dark:border-[var(--border)]">
                  <Link
                    to={`/classes/${e.class_section_id}/notes/${e.id}`}
                    className="inline-flex h-10 items-center gap-1.5 rounded-md bg-brand-700 px-4 text-sm font-semibold text-white hover:bg-brand-800"
                  >
                    <PenLine className="h-4 w-4" /> {past ? "Voir / saisir les notes" : "Notes"}
                  </Link>
                  {readOnly ? null : (
                    <>
                      {!past && !e.admin_confirmed ? (
                        <Button type="button" variant="outline" disabled={busyId === e.id || !e.eval_date} onClick={() => void setConfirmed(e, true)}>
                          <CheckCircle2 className="h-4 w-4" /> Confirmer la date
                        </Button>
                      ) : !past && e.admin_confirmed && !wasCreatedConfirmed(e) ? (
                        <Button type="button" variant="outline" disabled={busyId === e.id} onClick={() => void setConfirmed(e, false)}>
                          Retirer la confirmation
                        </Button>
                      ) : null}
                      <Button
                        type="button"
                        variant="ghost"
                        className="ml-auto text-rose-700 hover:bg-rose-50"
                        onClick={() => {
                          setPendingDelete(e);
                          setOpenExam(null);
                        }}
                      >
                        <Trash2 className="h-4 w-4" /> Supprimer
                      </Button>
                    </>
                  )}
                </div>
              </div>
            );
          })()}
        </Modal>
      ) : null}

      {showForm ? (
        <Modal
          open={showForm}
          title="Créer un devoir"
          onClose={resetForm}
          closeDisabled={examSaving}
        >
          <form
            onSubmit={(e) => void handleSaveExam(e)}
            className="space-y-4"
          >
            <p className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300">
              Un seul devoir par classe et par jour. Le devoir créé ici est
              confirmé immédiatement et visible pour les élèves.
            </p>
            <div>
              <Label>Trimestre</Label>
              <Select
                value={examPeriod}
                onChange={(e) => {
                  examPeriodTouched.current = true;
                  const next = e.target.value;
                  setExamPeriod(next);
                  writeStoredGradingPeriod(next);
                }}
                required
              >
                {TRIMESTER_PERIODS.map((p) => (
                  <option key={p} value={p}>
                    {periodOptionLabel(p, closedLabels.has(p))}
                  </option>
                ))}
              </Select>
              <p className="mt-1 text-xs text-slate-500">
                Les notes de ce devoir seront rattachées à ce trimestre.
              </p>
            </div>
            <div>
              <Label>Classe</Label>
              <Select
                value={examClassId}
                onChange={(e) => {
                  setExamClassId(e.target.value);
                  setExamTeacherId("");
                  setExamSubjectId("");
                }}
                required
              >
                <option value="">Choisir…</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Enseignant</Label>
              <Select
                value={examTeacherId}
                onChange={(e) => {
                  setExamTeacherId(e.target.value);
                  setExamSubjectId("");
                }}
                required
                disabled={!examClassId}
              >
                <option value="">Choisir…</option>
                {examTeachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {fullName(t.first_name, t.last_name)}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Matière</Label>
              <Select
                value={examSubjectId}
                onChange={(e) => setExamSubjectId(e.target.value)}
                required
                disabled={!examTeacherId}
              >
                <option value="">
                  {!examTeacherId
                    ? "Choisissez d’abord un enseignant"
                    : examSubjects.length === 0
                      ? "Aucune matière pour cet enseignant"
                      : "Choisir…"}
                </option>
                {examSubjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Titre</Label>
              <Input
                value={examTitle}
                onChange={(e) => setExamTitle(e.target.value)}
                placeholder="ex. Contrôle de mathématiques"
                required
              />
            </div>
            <div>
              <Label>Description (optionnel)</Label>
              <Textarea
                value={examDescription}
                onChange={(e) => setExamDescription(e.target.value)}
                rows={3}
                placeholder="ex. Chapitres 1 à 3, calculatrice autorisée"
              />
            </div>
            <div>
              <Label>Date du devoir</Label>
              <Input
                type="date"
                value={examDueDate}
                onChange={(e) => setExamDueDate(e.target.value)}
                required
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label>Début</Label>
                <TimeInput24
                  value={examStartTime}
                  onChange={setExamStartTime}
                  required
                />
              </div>
              <div>
                <Label>Fin</Label>
                <TimeInput24
                  value={examEndTime}
                  onChange={setExamEndTime}
                  required
                />
              </div>
            </div>
            <div className="flex gap-2">
              <Button
                type="submit"
                disabled={
                  examSaving ||
                  !examClassId ||
                  !examTeacherId ||
                  !examSubjectId ||
                  !examTitle.trim() ||
                  !examDueDate
                }
              >
                {examSaving ? "Création…" : "Créer et confirmer"}
              </Button>
              <Button type="button" variant="ghost" onClick={resetForm}>
                Annuler
              </Button>
            </div>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}
