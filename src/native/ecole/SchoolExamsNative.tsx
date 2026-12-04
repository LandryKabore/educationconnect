import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, CircleHelp, FileText, ListFilter, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { ConfirmPasswordDialog } from "@/components/ConfirmPasswordDialog";
import { supabase } from "@/lib/supabase";
import { cn, personName } from "@/lib/utils";
import { coachTarget, useTabTour, type CoachMarkStep } from "@/native/common/CoachMarks";
import { EduFormSheet, EduSheetSection } from "@/native/common/EduFormSheet";
import { focusIds, pushHighlight, usePushFocus } from "@/native/common/push";
import { PERIODS } from "@/native/enseignant/EvaluationFormSheet";
import { minutesOf, nowMinutes, todayIso } from "@/native/eleve/kit";
import { ActionButton, BannerButton, DateRow, FilterCard, GroupHeader, InputRow, SelectRow, Tag, dayFr, slotFr, timeOpts, useSchoolAssignments, useSchoolClasses, useSchoolSubjects, useSchoolTeachers, type SchoolClass } from "./kit";
import { HOME_CARD, INK, Loading, MUTED, SchoolBanner, plural } from "./ui";

/** Android « Examens » = iOS SchoolExamsView: statut + classe, examens par classe, confirmer / retirer, créer, supprimer (mot de passe). */
const STEPS: CoachMarkStep[] = [
  { id: "ex.filters", icon: <ListFilter />, title: "Statut et classe", message: "À venir, passés, en attente de confirmation, confirmés ou tous ; pour toutes les classes ou une seule." },
  { id: "ex.list", icon: <FileText />, title: "Confirmer", message: "Les examens proposés par les enseignants ne sont visibles des élèves qu’une fois confirmés. Touchez « Confirmer la date »." },
  { id: "ex.new", icon: <Plus />, title: "Créer un examen", message: "Un examen créé ici est confirmé tout de suite. Un seul examen par jour et par classe." },
  { id: "ex.help", icon: <CircleHelp />, title: "Revoir ce guide", message: "Touchez ce bouton à tout moment pour relancer la visite." },
];
type Filter = "upcoming" | "past" | "pending" | "confirmed" | "all";
const FILTERS: { value: Filter; label: string }[] = [
  { value: "upcoming", label: "À venir" },
  { value: "past", label: "Passés" },
  { value: "pending", label: "En attente de confirmation" },
  { value: "confirmed", label: "Confirmés (à venir)" },
  { value: "all", label: "Tous" },
];
type Exam = {
  id: string;
  title: string | null;
  description: string | null;
  eval_date: string | null;
  start_time: string | null;
  end_time: string | null;
  period_label: string | null;
  admin_confirmed: boolean | null;
  class_section_id: string | null;
  classes: { id: string; name: string } | null;
  matieres: { name: string } | null;
  teacher: { first_name: string | null; last_name: string | null } | null;
};
const SELECT_EXAM =
  "id, title, description, eval_date, start_time, end_time, period_label, admin_confirmed, class_section_id, classes(id, name), matieres(name), teacher:profils!evaluations_teacher_id_fkey(first_name, last_name)";

function isPast(e: Exam) {
  const d = e.eval_date?.slice(0, 10);
  if (!d) return false;
  const t = todayIso();
  if (d < t) return true;
  return d === t && !!e.end_time && minutesOf(e.end_time.slice(0, 5)) <= nowMinutes();
}

export const EXAM_KEYS = ["ecole-examens", "examens-en-attente", "evaluations", "mes-devoirs", "teacher-mes-devoirs", "student-home", "teacher-home", "ecole-home", "ecole-home-ios", "ecole-ios"];

export default function SchoolExamsNative() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [filter, setFilter] = useState<Filter>("upcoming");
  const [classId, setClassId] = useState("");
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<Exam | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const { data: classes = [] } = useSchoolClasses();
  const ids = classId ? [classId] : classes.map((c) => c.id);
  const { data: exams = [], isLoading, error } = useQuery({
    queryKey: ["ecole-examens", "ios", ids.join(","), filter],
    enabled: ids.length > 0,
    queryFn: async () => {
      let q = supabase.from("evaluations").select(SELECT_EXAM).eq("type", "examen").in("class_section_id", ids);
      if (filter === "pending") q = q.eq("admin_confirmed", false);
      if (filter === "confirmed") q = q.eq("admin_confirmed", true);
      const { data, error } = await q.order("eval_date", { ascending: true, nullsFirst: false });
      if (error) throw error;
      return (data ?? []) as unknown as Exam[];
    },
  });
  const refresh = () => EXAM_KEYS.forEach((k) => void qc.invalidateQueries({ queryKey: [k] }));
  const shown = filter === "upcoming" || filter === "confirmed" ? exams.filter((e) => !isPast(e)) : filter === "past" ? exams.filter(isPast) : exams;
  const pastCount = exams.filter(isPast).length;
  const groups = useMemo(() => {
    const by = new Map<string, Exam[]>();
    for (const e of shown) by.set(e.class_section_id ?? "_", [...(by.get(e.class_section_id ?? "_") ?? []), e]);
    const key = (e: Exam) => `${e.eval_date ?? "9999-99-99"}T${(e.start_time ?? "99:99").slice(0, 5)}`;
    const order = [...classes.map((c) => c.id).filter((id) => by.has(id)), ...[...by.keys()].filter((id) => !classes.some((c) => c.id === id))];
    return order.map((id) => {
      const list = by.get(id)!.sort((a, b) => (filter === "past" ? key(b).localeCompare(key(a)) : key(a).localeCompare(key(b))));
      return { id, name: list[0]?.classes?.name ?? classes.find((c) => c.id === id)?.name ?? "Classe", exams: list };
    });
  }, [shown, classes, filter]);
  const ready = !isLoading || ids.length === 0;
  const tour = useTabTour("examens-ecole", STEPS);
  useEffect(() => {
    if (ready) tour.autoStartOnce();
  }, [ready, tour]);
  const hi = usePushFocus(["aconfirmer"], ready, (f) => {
    const want = new Set(focusIds(f, "eval-a", "eval"));
    return shown.find((e) => want.has(e.id))?.id ?? null;
  });

  const setConfirmed = async (e: Exam, confirmed: boolean) => {
    if (!user) return;
    setBusy(e.id);
    const { error } = await supabase
      .from("evaluations")
      .update({ admin_confirmed: confirmed, confirmed_at: confirmed ? new Date().toISOString() : null, confirmed_by: confirmed ? user.id : null })
      .eq("id", e.id);
    setBusy(null);
    if (error) return void toast.error(error.message || "Mise à jour impossible");
    toast.success(confirmed ? "Examen confirmé — visible pour les élèves" : "Confirmation retirée — l’examen n’est plus visible pour les élèves");
    refresh();
  };
  const remove = async (e: Exam) => {
    setBusy(e.id);
    const { error } = await supabase.from("evaluations").delete().eq("id", e.id);
    setBusy(null);
    setDeleting(null);
    if (error) return void toast.error(error.message || "Suppression impossible");
    toast.success("Examen supprimé");
    refresh();
  };
  const emptyText = filter === "pending" ? "Aucun examen en attente de confirmation." : filter === "past" ? "Aucun examen passé pour cette sélection." : filter === "upcoming" ? "Aucun examen à venir." : "Aucun examen pour cette sélection.";

  return (
    <div className="space-y-3.5 pb-8">
      <SchoolBanner title="Examens" subtitle="Créez un examen pour une classe, ou confirmez ceux proposés par les enseignants." onHelp={tour.start} helpCoach="ex.help">
        <BannerButton onClick={() => setCreating(true)} icon={<Plus />} disabled={classes.length === 0} coach="ex.new">
          Créer un examen
        </BannerButton>
      </SchoolBanner>
      <FilterCard
        coach="ex.filters"
        rows={[
          { label: "Statut", value: filter, onChange: (v) => setFilter(v as Filter), options: FILTERS },
          { label: "Classe", value: classId, onChange: setClassId, options: [{ value: "", label: "Toutes les classes" }, ...classes.map((c) => ({ value: c.id, label: c.name }))] },
        ]}
      />
      {filter === "upcoming" && pastCount > 0 ? (
        <button type="button" className="min-h-11 text-left text-[15px]" onClick={() => setFilter("past")}>
          <span className={MUTED}>{plural(pastCount, "examen")} passé{pastCount > 1 ? "s" : ""} — </span>
          <b className="font-semibold text-[#0f766e] dark:text-teal-300">Voir les passés</b>
        </button>
      ) : null}
      {filter === "pending" ? <p className={cn("text-[15px]", MUTED)}>{plural(shown.filter((e) => !e.admin_confirmed).length, "examen")} en attente.</p> : null}
      {error ? <p className="text-[15px] text-[#d4372e]">{error instanceof Error ? error.message : "Chargement impossible"}</p> : null}
      {!ready ? (
        <Loading />
      ) : shown.length === 0 ? (
        <p className={cn("text-[15px]", MUTED)} {...coachTarget("ex.list")}>
          {emptyText}
        </p>
      ) : (
        <div className="space-y-[18px]" {...coachTarget("ex.list")}>
          {groups.map((g) => (
            <section key={g.id} className="space-y-2">
              <GroupHeader name={g.name} count={plural(g.exams.length, "examen")} />
              {g.exams.map((e) => {
                const past = isPast(e);
                const confirmed = !!e.admin_confirmed;
                return (
                  <article key={e.id} data-push={e.id} className={cn(HOME_CARD, "space-y-2 p-3.5", past && "opacity-80", pushHighlight(hi === e.id))}>
                    <div className="flex items-start gap-1.5">
                      <p className={cn("min-w-0 flex-1 text-[15px] font-semibold", INK)}>
                        {[personName(e.teacher?.first_name, e.teacher?.last_name) || "Enseignant", e.matieres?.name ?? "Matière"].join(" · ")}
                      </p>
                      {past ? <Tag tone="sky">Passé</Tag> : confirmed ? <Tag tone="emerald">Confirmé</Tag> : <Tag tone="amber">À confirmer</Tag>}
                    </div>
                    <p className={cn("text-[15px]", INK)}>{e.title || "Examen"}</p>
                    {e.description ? <p className={cn("line-clamp-3 text-[12px]", MUTED)}>{e.description}</p> : null}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={cn("inline-flex items-center gap-1 text-[12px]", MUTED)}>
                        <CalendarDays className="h-3.5 w-3.5" />
                        {[dayFr(e.eval_date) ?? "Date non définie", slotFr(e.start_time, e.end_time)].filter(Boolean).join(" · ")}
                      </span>
                      {e.period_label ? <Tag tone="slate">{e.period_label}</Tag> : null}
                    </div>
                    {!past || confirmed ? (
                      <div className="flex flex-wrap items-center gap-2">
                        {!confirmed && !past ? (
                          <ActionButton primary disabled={busy === e.id} onClick={() => void setConfirmed(e, true)}>
                            Confirmer la date
                          </ActionButton>
                        ) : confirmed && !past ? (
                          <ActionButton disabled={busy === e.id} onClick={() => void setConfirmed(e, false)}>
                            Retirer la confirmation
                          </ActionButton>
                        ) : null}
                        <span className="flex-1" />
                        <ActionButton danger disabled={busy === e.id} onClick={() => setDeleting(e)}>
                          <Trash2 /> Supprimer
                        </ActionButton>
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </section>
          ))}
        </div>
      )}
      <ConfirmPasswordDialog
        open={!!deleting}
        title={`Supprimer « ${deleting?.title ?? "cet examen"} » ?`}
        description="Cet examen et les notes associées seront définitivement retirés. Saisissez votre mot de passe administrateur pour confirmer."
        confirmLabel="Supprimer l’examen"
        onCancel={() => setDeleting(null)}
        onVerified={async () => {
          if (deleting) await remove(deleting);
        }}
      />
      {creating ? <ExamFormSheet classes={classes} initialClassId={classId || classes[0]?.id || ""} onClose={() => setCreating(false)} onSaved={refresh} /> : null}
      {tour.overlay}
    </div>
  );
}

function ExamFormSheet({ classes, initialClassId, onClose, onSaved }: { classes: SchoolClass[]; initialClassId: string; onClose: () => void; onSaved: () => void }) {
  const { user } = useAuth();
  const [classId, setClassId] = useState(initialClassId);
  const [teacherId, setTeacherId] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [period, setPeriod] = useState("Trimestre 1");
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");
  const [date, setDate] = useState(todayIso());
  const [start, setStart] = useState("08:00");
  const [end, setEnd] = useState("10:00");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const { data: teachers = [] } = useSchoolTeachers();
  const { data: subjects = [] } = useSchoolSubjects();
  const { data: assignments = [] } = useSchoolAssignments();
  const classTeachers = teachers.filter((t) => assignments.some((a) => a.class_section_id === classId && a.teacher_id === t.id));
  const subjectIds = new Set(assignments.filter((a) => a.teacher_id === teacherId && a.class_section_id === classId).map((a) => a.subject_id));
  const teacherSubjects = subjects.filter((s) => subjectIds.has(s.id) || s.id === subjectId);

  const save = async () => {
    if (!user || !classId) return;
    if (!teacherId || !subjectId) return setErr("Choisissez l’enseignant et la matière");
    const t = title.trim();
    if (!t) return setErr("Indiquez un titre");
    if (start >= end) return setErr("L’heure de fin doit être après l’heure de début");
    setSaving(true);
    setErr(null);
    const { data: others } = await supabase.from("evaluations").select("id, start_time, end_time, matieres(name)").eq("type", "examen").eq("class_section_id", classId).eq("eval_date", date).limit(1);
    const other = (others?.[0] ?? null) as unknown as { start_time: string | null; end_time: string | null; matieres: { name: string } | null } | null;
    if (other) {
      setSaving(false);
      const slot = slotFr(other.start_time, other.end_time);
      return setErr(`Un examen est déjà prévu ce jour pour cette classe (${other.matieres?.name ?? "Matière"}${slot ? ` · ${slot}` : ""}). Choisissez une autre date.`);
    }
    const now = new Date().toISOString();
    const { error } = await supabase.from("evaluations").insert({
      class_section_id: classId,
      subject_id: subjectId,
      teacher_id: teacherId,
      period_label: period,
      title: t,
      description: details.trim() || null,
      eval_date: date,
      type: "examen",
      start_time: start,
      end_time: end,
      admin_confirmed: true,
      confirmed_at: now,
      confirmed_by: user.id,
    });
    setSaving(false);
    if (error) return setErr(error.code === "23505" ? "Un examen est déjà prévu ce jour pour cette classe. Choisissez une autre date." : error.message);
    toast.success("Examen créé et confirmé — visible pour les élèves");
    onSaved();
    onClose();
  };

  const choose = { value: "", label: "Choisir…" };
  return (
    <EduFormSheet open title="Créer un examen" primary={saving ? "Enregistrement…" : "Créer"} primaryDisabled={saving} busy={saving} onPrimary={() => void save()} onClose={onClose} size="large">
      <div className="space-y-5">
        <EduSheetSection>
          <SelectRow label="Classe" value={classId} onChange={(v) => (setClassId(v), setTeacherId(""), setSubjectId(""))} options={classes.map((c) => ({ value: c.id, label: c.name }))} />
          <SelectRow label="Enseignant" value={teacherId} onChange={(v) => (setTeacherId(v), setSubjectId(""))} options={[choose, ...classTeachers.map((t) => ({ value: t.id, label: t.name }))]} />
          <SelectRow label="Matière" value={subjectId} onChange={setSubjectId} disabled={!teacherId} options={[choose, ...teacherSubjects.map((s) => ({ value: s.id, label: s.name }))]} />
          <SelectRow label="Trimestre" value={period} onChange={setPeriod} options={PERIODS.map((p) => ({ value: p, label: p }))} />
        </EduSheetSection>
        <EduSheetSection>
          <InputRow placeholder="Titre" value={title} onChange={setTitle} />
          <InputRow placeholder="Description (facultatif)" value={details} onChange={setDetails} multiline />
        </EduSheetSection>
        <div>
          <EduSheetSection>
            <DateRow label="Date" value={date} onChange={setDate} />
            <SelectRow label="Début" value={start} onChange={setStart} options={timeOpts} />
            <SelectRow label="Fin" value={end} onChange={setEnd} options={timeOpts} />
          </EduSheetSection>
          <p className={cn("mt-1.5 px-1 text-[13px]", MUTED)}>Un seul examen par jour et par classe. Il est confirmé tout de suite et visible des élèves.</p>
        </div>
        {err ? <p className="px-1 text-[15px] text-[#d4372e]">{err}</p> : null}
      </div>
    </EduFormSheet>
  );
}
