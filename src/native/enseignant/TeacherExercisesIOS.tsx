import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BarChart3, BookMarked, CalendarClock, CircleHelp, LayoutGrid, Calendar, Pencil, Plus, Trash2 } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { coachTarget, useTabTour, type CoachMarkStep } from "@/native/common/CoachMarks";
import { EduFormSheet, EduSheetSection, eduConfirm } from "@/native/common/EduFormSheet";
import { EduSwitch } from "@/native/common/PushPrefsCard";
import { T } from "@/native/common/theme";
import { C, HOME_CARD, INK, MUTED, IosBanner, daysUntil, frDate, todayIso } from "@/native/eleve/kit";
import { fetchCurrentTrimester } from "@/native/eleve/data";
import { fetchAssignments, fetchClassStats, fetchGradeCounts, fetchTeacherEvaluations, groupAssignments, type ClassGroup, type TeacherEval } from "./data";
import { EvaluationFormSheet, PERIODS, type EditableEvaluation } from "./EvaluationFormSheet";
import { classColor } from "./TeacherStudentsIOS";
import { ClassChip, EmptyNote, ErrorText, MiniSegments, Spinner, TONE, Tile, go } from "./ui";

/** Android « Exercices de maison » = iOS TeacherExercisesView (exercises + homework given in the cahier de textes). */
type ClassRow = ClassGroup & { roster: number };
type Homework = {
  id: string;
  source: "exercise" | "lesson";
  itemId: string;
  classId: string;
  subjectId: string;
  subjectName: string;
  title: string;
  details: string | null;
  due: string | null;
  given: string;
  period: string | null;
  maxScore: number | null;
  graded: number;
  evaluation?: TeacherEval;
  hasContent: boolean;
};

const STEPS: CoachMarkStep[] = [
  { id: "ex.stats", icon: <BarChart3 />, title: "En un coup d’œil", message: "Les exercices à venir dans vos classes, et ceux à rendre dans les 2 jours." },
  { id: "ex.classes", icon: <LayoutGrid />, title: "Choisir la classe", message: "Touchez une classe. Le chiffre indique ses exercices à venir." },
  { id: "ex.view", icon: <Calendar />, title: "À venir ou passés", message: "Passez des exercices à venir à ceux dont la date est passée." },
  { id: "ex.new", icon: <Plus />, title: "Nouvel exercice", message: "Donnez un travail à faire et sa date. Les élèves et les parents le voient avec un compte à rebours. Il peut être noté ou non." },
  { id: "ex.help", icon: <CircleHelp />, title: "Revoir ce guide", message: "Touchez ce bouton à tout moment pour relancer la visite." },
];

export const dayLabel = (iso: string) => frDate(iso.slice(0, 10), "EEE d MMM");

export function useDefaultPeriod() {
  const { data } = useQuery({ queryKey: ["eleve", "trimestre-courant"], queryFn: fetchCurrentTrimester, staleTime: 3600_000 });
  return data && PERIODS.includes(data) ? data : "Trimestre 1";
}

export function TeacherExercisesIOS() {
  const { user, schoolId } = useAuth();
  const qc = useQueryClient();
  const defaultPeriod = useDefaultPeriod();
  const key = ["enseignant", "exercices", user?.id, schoolId];
  const { data, isLoading, error } = useQuery({
    queryKey: key,
    enabled: !!user?.id,
    queryFn: async (): Promise<{ classes: ClassRow[]; items: Homework[] }> => {
      const groups = groupAssignments(await fetchAssignments(user!.id, schoolId));
      const classIds = groups.map((g) => g.classId);
      if (classIds.length === 0) return { classes: [], items: [] };
      const [evals, lessonsRes, stats] = await Promise.all([
        fetchTeacherEvaluations(user!.id, classIds, "devoir"),
        supabase
          .from("cahier_entrees")
          .select("id, class_section_id, subject_id, creneau_id, entry_date, content, homework, homework_due, matieres(name)")
          .eq("teacher_id", user!.id)
          .not("homework", "is", null)
          .order("entry_date", { ascending: false })
          .limit(500),
        fetchClassStats(classIds),
      ]);
      if (lessonsRes.error) throw lessonsRes.error;
      const graded = await fetchGradeCounts(evals.map((e) => e.id));
      const ids = new Set(classIds);
      type L = { id: string; class_section_id: string | null; subject_id: string | null; entry_date: string; content: string | null; homework: string | null; homework_due: string | null; matieres: { name: string } | null };
      const items: Homework[] = [
        ...evals.map((e) => ({
          id: `e-${e.id}`,
          source: "exercise" as const,
          itemId: e.id,
          classId: e.class_section_id ?? "",
          subjectId: e.subject_id ?? "",
          subjectName: e.matieres?.name ?? "Matière",
          title: e.title ?? "Exercice",
          details: e.description,
          due: e.eval_date?.slice(0, 10) ?? null,
          given: (e.created_at ?? "").slice(0, 10),
          period: e.period_label,
          maxScore: e.max_score ?? 20,
          graded: graded[e.id] ?? 0,
          evaluation: e,
          hasContent: false,
        })),
        ...((lessonsRes.data ?? []) as unknown as L[])
          .filter((r) => r.homework?.trim() && r.class_section_id && ids.has(r.class_section_id))
          .map((r) => ({
            id: `c-${r.id}`,
            source: "lesson" as const,
            itemId: r.id,
            classId: r.class_section_id!,
            subjectId: r.subject_id ?? "",
            subjectName: r.matieres?.name ?? "Matière",
            title: r.homework!.trim(),
            details: null,
            due: r.homework_due?.slice(0, 10) ?? null,
            given: r.entry_date.slice(0, 10),
            period: null,
            maxScore: null,
            graded: 0,
            hasContent: !!r.content?.trim(),
          })),
      ];
      return { classes: groups.map((g) => ({ ...g, roster: stats.counts[g.classId] ?? 0 })), items };
    },
  });
  const classes = data?.classes ?? [];
  const items = data?.items ?? [];
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showPast, setShowPast] = useState(false);
  const [newFor, setNewFor] = useState<ClassRow | null>(null);
  const [editing, setEditing] = useState<Homework | null>(null);
  const [opError, setOpError] = useState<string | null>(null);
  const today = todayIso();
  const isUpcoming = (h: Homework) => (h.due ? h.due >= today : true);
  const selected = classes.find((c) => c.classId === selectedId) ?? classes[0];
  const classItems = useMemo(() => items.filter((h) => h.classId === selected?.classId), [items, selected]);
  const upcomingCount = classItems.filter(isUpcoming).length;
  const shown = classItems
    .filter((h) => (showPast ? !isUpcoming(h) : isUpcoming(h)))
    .sort((a, b) => (showPast ? (b.due ?? "").localeCompare(a.due ?? "") : (a.due ?? "9999").localeCompare(b.due ?? "9999")));
  const totalUpcoming = items.filter(isUpcoming).length;
  const dueSoon = items.filter((h) => h.due && h.due >= today && daysUntil(h.due) <= 2).length;
  const tour = useTabTour("exercices-maison-enseignant", STEPS);
  useEffect(() => {
    if (!isLoading) tour.autoStartOnce();
  }, [isLoading, tour]);
  const reload = () => void qc.invalidateQueries({ queryKey: ["enseignant"] });

  const remove = async (h: Homework) => {
    const lesson = h.source === "lesson";
    const ok = await eduConfirm({ title: lesson ? "Retirer ce travail du cahier de textes ?" : `Supprimer « ${h.title} » ?`, confirm: lesson ? "Retirer" : "Supprimer", destructive: true });
    if (!ok) return;
    const r = lesson
      ? h.hasContent
        ? await supabase.from("cahier_entrees").update({ homework: null, homework_due: null }).eq("id", h.itemId)
        : await supabase.from("cahier_entrees").delete().eq("id", h.itemId)
      : await supabase.from("evaluations").delete().eq("id", h.itemId);
    if (r.error) setOpError(r.error.message);
    else reload();
  };

  if (isLoading) return <Spinner />;
  const editClass = editing ? classes.find((c) => c.classId === editing.classId) : undefined;

  return (
    <div className="space-y-4 pb-8">
      <IosBanner
        title="Exercices de maison"
        titleSize={26}
        subtitle="Le travail à faire à la maison et sa date. Les élèves et les parents le voient avec un compte à rebours."
        onHelp={tour.start}
        helpCoach="ex.help"
      >
        <div className="flex gap-2" {...coachTarget("ex.stats")}>
          <Tile label="À venir" value={totalUpcoming} hint="dans vos classes" />
          <Tile label="Bientôt" value={dueSoon} hint="sous 2 jours" />
          <Tile label="Classes" value={classes.length} hint="où vous enseignez" />
        </div>
      </IosBanner>
      <ErrorText text={opError ?? (error ? (error as Error).message : null)} />
      {classes.length === 0 ? (
        <EmptyNote text="Aucune classe assignée pour le moment." />
      ) : (
        <>
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1" {...coachTarget("ex.classes")}>
            {classes.map((c) => (
              <ClassChip
                key={c.classId}
                on={c.classId === selected?.classId}
                dot={classColor(c.className)}
                label={c.className}
                sub={c.subjects.map((s) => s.name).join(", ")}
                count={items.filter((h) => h.classId === c.classId && isUpcoming(h)).length}
                onClick={() => setSelectedId(c.classId)}
              />
            ))}
          </div>
          {selected ? (
            <section className={cn(HOME_CARD, "overflow-hidden")}>
              <div className="space-y-3 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className={cn("text-[17px] font-semibold", INK)}>{selected.className}</h2>
                    <p className={cn("text-[12px]", MUTED)}>{`${selected.roster} élèves · ${classItems.length} exercice${classItems.length > 1 ? "s" : ""}`}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setNewFor(selected)}
                    className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-[6px] px-3 text-[13px] font-semibold text-white"
                    style={{ background: C.teal }}
                    {...coachTarget("ex.new")}
                  >
                    <Plus className="h-4 w-4" /> Nouvel exercice
                  </button>
                </div>
                <MiniSegments
                  coach="ex.view"
                  value={showPast ? "past" : "next"}
                  onChange={(v) => setShowPast(v === "past")}
                  items={[
                    { value: "next", label: "À venir", count: upcomingCount },
                    { value: "past", label: "Passés", count: classItems.length - upcomingCount },
                  ]}
                />
              </div>
              <div className="border-t border-[#e2e8f0] dark:border-[var(--border)]">
                {shown.length === 0 ? (
                  <div className="flex flex-col items-center gap-2 px-4 py-7 text-center">
                    <BookMarked className="h-6 w-6 text-[#cbd5e1]" />
                    <p className={cn("text-[15px]", MUTED)}>{showPast ? "Aucun exercice passé." : "Aucun exercice à venir pour cette classe."}</p>
                  </div>
                ) : (
                  shown.map((h) => <Row key={h.id} h={h} roster={selected.roster} onEdit={() => setEditing(h)} onRemove={() => void remove(h)} />)
                )}
              </div>
            </section>
          ) : null}
        </>
      )}
      {newFor ? (
        <EvaluationFormSheet
          open={!!newFor}
          onClose={() => setNewFor(null)}
          classId={newFor.classId}
          className={newFor.className}
          subjects={newFor.subjects}
          defaultPeriod={defaultPeriod}
          defaultType="devoir"
          onSaved={reload}
        />
      ) : null}
      {editing && editing.source === "exercise" && editClass ? (
        <EvaluationFormSheet
          open
          onClose={() => setEditing(null)}
          classId={editClass.classId}
          className={editClass.className}
          subjects={editClass.subjects}
          defaultPeriod={defaultPeriod}
          editing={
            {
              id: editing.itemId,
              subjectId: editing.subjectId,
              period: editing.period ?? defaultPeriod,
              type: "devoir",
              title: editing.title,
              description: editing.details,
              maxScore: editing.maxScore ?? 20,
              date: editing.due,
            } satisfies EditableEvaluation
          }
          onSaved={reload}
        />
      ) : null}
      {editing && editing.source === "lesson" ? <LessonHomeworkSheet item={editing} onClose={() => setEditing(null)} onSaved={reload} /> : null}
      {tour.overlay}
    </div>
  );
}

function Row({ h, roster, onEdit, onRemove }: { h: Homework; roster: number; onEdit: () => void; onRemove: () => void }) {
  const days = h.due ? daysUntil(h.due) : null;
  const urgent = days != null && days >= 0 && days <= 1;
  const countdown = days == null ? "Sans date" : days < 0 ? `Il y a ${-days} j` : days === 0 ? "Aujourd’hui" : days === 1 ? "Demain" : `Dans ${days} jours`;
  const chip = days == null || days < 0 ? TONE.slate : urgent ? "text-[#be123c] bg-[#ffe4e6] dark:text-rose-300 dark:bg-rose-500/15" : TONE.emerald;
  const meta =
    `${h.subjectName} · ` +
    (h.source === "lesson" ? `donné en cours le ${dayLabel(h.given)}` : `exercice créé le ${dayLabel(h.given)}`) +
    (h.source === "exercise" && h.graded > 0 ? ` · ${h.graded}/${roster} notes` : "");
  return (
    <div className="space-y-2.5 border-t border-[#e2e8f0]/70 px-4 py-3 first:border-t-0 dark:border-[var(--border)]">
      <div className="flex items-start gap-3">
        <div className={cn("flex h-12 w-11 shrink-0 flex-col items-center justify-center rounded-[6px]", TONE.slate)}>
          {h.due ? (
            <>
              <span className={cn("text-[20px] font-bold leading-none tabular-nums", INK)}>{frDate(h.due, "d")}</span>
              <span className="text-[10px] font-semibold uppercase">{frDate(h.due, "MMM").replace(".", "")}</span>
            </>
          ) : (
            <CalendarClock className="h-5 w-5 text-[#94a3b8]" />
          )}
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <p className={cn("text-[15px] font-semibold", INK)}>{h.title}</p>
          <p className={cn("text-[12px]", MUTED)}>{meta}</p>
        </div>
        <span className={cn("shrink-0 rounded-[6px] px-2 py-1 text-[11px] font-bold", chip)}>{countdown}</span>
      </div>
      <div className="flex items-center justify-end gap-2">
        {h.source === "exercise" && h.evaluation ? (
          <Link to={go.grades(h.classId, h.itemId)} className={cn("inline-flex min-h-11 items-center rounded-[6px] px-3 text-[13px] font-semibold", TONE.brand)}>
            Noter
          </Link>
        ) : null}
        <button type="button" aria-label={`Modifier ${h.title}`} onClick={onEdit} className={cn("flex h-11 w-11 items-center justify-center rounded-[6px]", TONE.slate)}>
          <Pencil className="h-4 w-4" />
        </button>
        <button type="button" aria-label={`Supprimer ${h.title}`} onClick={onRemove} className={cn("flex h-11 w-11 items-center justify-center rounded-[6px]", TONE.rose)}>
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

function LessonHomeworkSheet({ item, onClose, onSaved }: { item: Homework; onClose: () => void; onSaved: () => void }) {
  const [text, setText] = useState(item.title);
  const [hasDate, setHasDate] = useState(!!item.due);
  const [due, setDue] = useState(item.due ?? todayIso());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    const t = text.trim();
    if (!t) return setError("Écrivez le travail à faire");
    setSaving(true);
    const { error: e } = await supabase.from("cahier_entrees").update({ homework: t, homework_due: hasDate ? due : null }).eq("id", item.itemId);
    setSaving(false);
    if (e) return setError(e.message);
    onSaved();
    onClose();
  };
  return (
    <EduFormSheet open onClose={onClose} title="Modifier l’exercice" primary={saving ? "Enregistrement…" : "Enregistrer"} primaryDisabled={saving} busy={saving} onPrimary={() => void save()} size="large">
      <EduSheetSection>
        <p className={cn("text-[15px]", T.muted)}>{`${item.subjectName} · donné en cours le ${dayLabel(item.given)}`}</p>
      </EduSheetSection>
      <EduSheetSection title="Travail à faire">
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} placeholder="Travail à faire" className={cn("w-full resize-none bg-transparent text-[17px] outline-none", T.ink)} />
      </EduSheetSection>
      <EduSheetSection>
        <div className="flex min-h-[44px] items-center justify-between">
          <span className={cn("text-[17px]", T.ink)}>Pour quand ?</span>
          <EduSwitch checked={hasDate} onChange={setHasDate} label="Pour quand ?" />
        </div>
        {hasDate ? (
          <label className="flex min-h-[44px] items-center justify-between">
            <span className={cn("text-[17px]", T.ink)}>Date</span>
            <input type="date" value={due} min={item.given} onChange={(e) => setDue(e.target.value)} className="min-h-[36px] rounded-[6px] bg-[#f1f5f9] px-2 text-[17px] text-[#0f766e] outline-none dark:bg-white/10 dark:text-teal-300" />
          </label>
        ) : null}
      </EduSheetSection>
      {error ? (
        <EduSheetSection>
          <p className="text-[15px] text-[#d4372e]">{error}</p>
        </EduSheetSection>
      ) : null}
    </EduFormSheet>
  );
}
