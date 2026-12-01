import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BarChart3, CircleHelp, ClipboardList, Eye, LayoutGrid, List, MoreHorizontal, Pencil, Plus, SquarePen, Trash2 } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { coachTarget, useTabTour, type CoachMarkStep } from "@/native/common/CoachMarks";
import { eduConfirm } from "@/native/common/EduFormSheet";
import { focusIds, pushHighlight, usePushFocus } from "@/native/common/push";
import { C, HOME_CARD, INK, MUTED, IosBanner } from "@/native/eleve/kit";
import { fetchAssignments, fetchClassStats, fetchGradeCounts, fetchTeacherEvaluations, groupAssignments, typeLabel, type ClassGroup, type TeacherEval } from "./data";
import { EvaluationFormSheet, type EditableEvaluation } from "./EvaluationFormSheet";
import { dayLabel, useDefaultPeriod } from "./TeacherExercisesIOS";
import { classColor } from "./TeacherStudentsIOS";
import { ClassChip, EmptyNote, ErrorText, MiniSegments, Spinner, TONE, Tile, go } from "./ui";

/** Android « Évaluations & notes » = iOS TeacherEvaluationsView (by class and trimester, notes to enter). */
type Eval = { row: TeacherEval; graded: number; period: string };
type ClassRow = ClassGroup & { roster: number; evals: Eval[] };
const isComplete = (c: ClassRow, e: Eval) => c.roster > 0 && e.graded >= c.roster;
const toGrade = (c: ClassRow) => c.evals.filter((e) => !isComplete(c, e)).length;

const STEPS: CoachMarkStep[] = [
  { id: "evals.stats", icon: <BarChart3 />, title: "En un coup d’œil", message: "Vos évaluations, celles dont des notes manquent, et les examens en attente de confirmation par l’administration." },
  { id: "evals.classes", icon: <LayoutGrid />, title: "Choisir la classe", message: "Touchez une classe. Le chiffre orange indique les évaluations à noter." },
  { id: "evals.new", icon: <Plus />, title: "Nouvelle évaluation", message: "Créez une interrogation ou un exercice de maison. Les examens et compositions sont planifiés par l’administration." },
  { id: "evals.list", icon: <List />, title: "Par trimestre", message: "Pour chaque évaluation : le nombre de notes saisies. « Saisir les notes » pour les compléter, « Voir les notes » quand tout est noté, et « ⋯ » pour la modifier ou la supprimer." },
  { id: "evals.help", icon: <CircleHelp />, title: "Revoir ce guide", message: "Touchez ce bouton à tout moment pour relancer la visite." },
];

const TYPE_STYLE: Record<string, string> = {
  interrogation: "#075985",
  examen: "#5b21b6",
  composition: "#065f46",
  devoir: "#92400e",
};

export function TeacherEvaluationsIOS() {
  const { user, schoolId } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const defaultPeriod = useDefaultPeriod();
  const { data: classes = [], isLoading, error } = useQuery({
    queryKey: ["enseignant", "evaluations", user?.id, schoolId],
    enabled: !!user?.id,
    queryFn: async (): Promise<ClassRow[]> => {
      const groups = groupAssignments(await fetchAssignments(user!.id, schoolId));
      const ids = groups.map((g) => g.classId);
      if (ids.length === 0) return [];
      const [evals, stats] = await Promise.all([fetchTeacherEvaluations(user!.id, ids), fetchClassStats(ids)]);
      const graded = await fetchGradeCounts(evals.map((e) => e.id));
      return groups.map((g) => ({
        ...g,
        roster: stats.counts[g.classId] ?? 0,
        evals: evals.filter((e) => e.class_section_id === g.classId).map((e) => ({ row: e, graded: graded[e.id] ?? 0, period: e.period_label ?? "Sans trimestre" })),
      }));
    },
  });
  const initial = params.get("classe");
  const [selectedId, setSelectedId] = useState<string | null>(initial);
  const [trimester, setTrimester] = useState("");
  const [form, setForm] = useState<{ c: ClassRow; type: string; editing: EditableEvaluation | null } | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [opError, setOpError] = useState<string | null>(null);
  const selected = classes.find((c) => c.classId === selectedId) ?? classes[0];
  const periods = [...new Set((selected?.evals ?? []).map((e) => e.period))].sort((a, b) => a.localeCompare(b, "fr", { numeric: true }));
  const active = periods.includes(trimester) ? trimester : "";
  const groups = new Map<string, Eval[]>();
  for (const e of selected?.evals ?? []) if (!active || e.period === active) groups.set(e.period, [...(groups.get(e.period) ?? []), e]);
  const byPeriod = [...groups.entries()].sort((a, b) => b[0].localeCompare(a[0], "fr", { numeric: true }));
  const totalEvals = classes.reduce((a, c) => a + c.evals.length, 0);
  const totalToGrade = classes.reduce((a, c) => a + toGrade(c), 0);
  const pendingExams = classes.reduce((a, c) => a + c.evals.filter((e) => e.row.type === "examen" && e.row.admin_confirmed !== true).length, 0);

  const tour = useTabTour("examens-evaluations-enseignant", STEPS);
  useEffect(() => {
    if (!isLoading) tour.autoStartOnce();
  }, [isLoading, tour]);

  // notification « Évaluation confirmée » (eval:<id>) / « Notes à saisir » (saisie:<id>)
  const pendingGrade = useRef<string | null>(null);
  const highlighted = usePushFocus(["confirmation", "saisie"], !isLoading, (f) => {
    const ids = new Set(focusIds(f, "eval", "saisie"));
    const c = classes.find((x) => x.evals.some((e) => ids.has(e.row.id)));
    const e = c?.evals.find((x) => ids.has(x.row.id));
    if (!c || !e) return null;
    setSelectedId(c.classId);
    setTrimester("");
    if (f.kind === "saisie") {
      pendingGrade.current = go.grades(c.classId, e.row.id);
      return null;
    }
    return e.row.id;
  });
  useEffect(() => {
    if (pendingGrade.current) {
      const to = pendingGrade.current;
      pendingGrade.current = null;
      navigate(to);
    }
  });

  const reload = () => qc.invalidateQueries({ queryKey: ["enseignant"] });
  const remove = async (e: Eval) => {
    setMenuFor(null);
    const t = e.row.title ?? "cette évaluation";
    const ok = await eduConfirm({
      title: e.graded > 0 ? `« ${t} » a déjà ${e.graded} note${e.graded > 1 ? "s" : ""}. Supprimer l’évaluation et ses notes ?` : `Supprimer « ${t} » ?`,
      confirm: "Supprimer",
      destructive: true,
    });
    if (!ok) return;
    const { error: err } = await supabase.from("evaluations").delete().eq("id", e.row.id);
    if (err) setOpError(err.message);
    else void reload();
  };
  const edit = (e: Eval, c: ClassRow) => {
    setMenuFor(null);
    setForm({
      c,
      type: e.row.type,
      editing: { id: e.row.id, subjectId: e.row.subject_id ?? "", period: e.period, type: e.row.type, title: e.row.title ?? "", description: e.row.description, maxScore: e.row.max_score ?? 20, date: e.row.eval_date?.slice(0, 10) ?? null },
    });
  };

  if (isLoading) return <Spinner />;

  return (
    <div className="space-y-4 pb-8">
      <IosBanner title="Évaluations & notes" titleSize={26} subtitle="Interrogations, exercices de maison et examens de vos classes, avec les notes à saisir." onHelp={tour.start} helpCoach="evals.help">
        <div className="flex gap-2" {...coachTarget("evals.stats")}>
          <Tile label="Évaluations" value={totalEvals} hint="dans vos classes" />
          <Tile label="À noter" value={totalToGrade} hint={totalToGrade > 0 ? "notes incomplètes" : "tout est noté"} />
          <Tile label="Examens" value={pendingExams} hint="en attente" />
        </div>
      </IosBanner>
      <ErrorText text={opError ?? (error ? (error as Error).message : null)} />
      {classes.length === 0 ? (
        <EmptyNote text="Aucune classe assignée pour le moment." />
      ) : (
        <>
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1" {...coachTarget("evals.classes")}>
            {classes.map((c) => (
              <ClassChip
                key={c.classId}
                on={c.classId === selected?.classId}
                dot={classColor(c.className)}
                label={c.className}
                sub={`${c.evals.length} évaluation${c.evals.length > 1 ? "s" : ""}`}
                count={toGrade(c)}
                countTone="amber"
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
                    <p className={cn("text-[12px]", MUTED)}>{`${selected.roster} élèves · ${selected.evals.length} évaluation${selected.evals.length > 1 ? "s" : ""}`}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setForm({ c: selected, type: "interrogation", editing: null })}
                    className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-[6px] px-3 text-[13px] font-semibold text-white"
                    style={{ background: C.teal }}
                    {...coachTarget("evals.new")}
                  >
                    <Plus className="h-4 w-4" /> Nouvelle évaluation
                  </button>
                </div>
                {periods.length > 1 ? (
                  <MiniSegments
                    value={active}
                    onChange={setTrimester}
                    items={[{ value: "", label: "Tous", count: selected.evals.length }, ...periods.map((p) => ({ value: p, label: p, count: selected.evals.filter((e) => e.period === p).length }))]}
                  />
                ) : null}
              </div>
              {selected.evals.length === 0 ? (
                <div className="flex flex-col items-center gap-2 border-t border-[#e2e8f0] px-4 py-7 text-center dark:border-[var(--border)]">
                  <ClipboardList className="h-6 w-6 text-[#cbd5e1]" />
                  <p className={cn("text-[15px]", MUTED)}>Aucune évaluation dans cette classe pour le moment.</p>
                </div>
              ) : (
                byPeriod.map(([period, list], i) => (
                  <div key={period}>
                    <div className="flex items-center justify-between border-t border-[#e2e8f0] bg-[#f1f5f9]/80 px-4 py-[7px] dark:border-[var(--border)] dark:bg-white/[0.05]">
                      <span className={cn("text-[13px] font-bold", INK)}>{period}</span>
                      <span className={cn("text-[12px] font-semibold", MUTED)}>{`${list.length} évaluation${list.length > 1 ? "s" : ""}`}</span>
                    </div>
                    {list.map((e, j) => {
                      const complete = isComplete(selected, e);
                      const progress = selected.roster > 0 ? Math.min(1, e.graded / selected.roster) : 0;
                      const color = TYPE_STYLE[e.row.type] ?? TYPE_STYLE.devoir!;
                      const editable = e.row.type === "interrogation" || e.row.type === "devoir";
                      return (
                        <div
                          key={e.row.id}
                          data-push={e.row.id}
                          className={cn("relative flex gap-3 border-t border-[#e2e8f0]/70 px-4 py-3 first:border-t-0 dark:border-[var(--border)]", pushHighlight(highlighted === e.row.id))}
                          {...(i === 0 && j === 0 ? coachTarget("evals.list") : {})}
                        >
                          <span className="w-[3px] shrink-0 rounded-[2px] opacity-70" style={{ background: color }} />
                          <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="flex items-start gap-2">
                              <button type="button" onClick={() => navigate(go.grades(selected.classId, e.row.id))} className={cn("min-w-0 flex-1 text-left text-[15px] font-semibold", INK)}>
                                {e.row.title ?? typeLabel(e.row.type)}
                              </button>
                              {editable ? (
                                <div className="relative">
                                  <button type="button" aria-label="Plus d’actions" onClick={() => setMenuFor(menuFor === e.row.id ? null : e.row.id)} className={cn("-mr-2 -mt-2 flex h-11 w-11 items-center justify-center", MUTED)}>
                                    <MoreHorizontal className="h-5 w-5" />
                                  </button>
                                  {menuFor === e.row.id ? (
                                    <div className="absolute right-0 top-9 z-20 w-44 overflow-hidden rounded-[8px] border border-[#e2e8f0] bg-white shadow-lg dark:border-[var(--border)] dark:bg-[var(--surface)]">
                                      <button type="button" onClick={() => edit(e, selected)} className={cn("flex min-h-11 w-full items-center gap-2 px-3 text-[15px]", INK)}>
                                        <Pencil className="h-4 w-4" /> Modifier
                                      </button>
                                      <button type="button" onClick={() => void remove(e)} className="flex min-h-11 w-full items-center gap-2 border-t border-[#e2e8f0] px-3 text-[15px] text-[#d4372e] dark:border-[var(--border)]">
                                        <Trash2 className="h-4 w-4" /> Supprimer
                                      </button>
                                    </div>
                                  ) : null}
                                </div>
                              ) : null}
                            </div>
                            <p className={cn("text-[12px]", MUTED)}>{`${typeLabel(e.row.type)} · ${e.row.matieres?.name ?? "Matière"} · ${e.row.eval_date ? dayLabel(e.row.eval_date) : "sans date"}`}</p>
                            {e.row.type === "examen" ? (
                              <span className={cn("inline-block rounded-[6px] px-1.5 py-0.5 text-[11px] font-bold", e.row.admin_confirmed ? TONE.emerald : TONE.amber)}>
                                {e.row.admin_confirmed ? "Confirmé" : "En attente de confirmation"}
                              </span>
                            ) : null}
                            <div className="flex items-center gap-2.5">
                              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#f1f5f9] dark:bg-white/10">
                                <div className="h-full rounded-full" style={{ width: `${progress * 100}%`, background: complete ? "#10b981" : "#0d9488" }} />
                              </div>
                              <span className={cn("text-[12px] font-semibold tabular-nums", complete ? "text-[#059669] dark:text-emerald-300" : MUTED)}>
                                {complete ? `${e.graded}/${selected.roster} ✓` : `${e.graded}/${selected.roster} notes`}
                              </span>
                            </div>
                            <div className="flex justify-end">
                              <button
                                type="button"
                                onClick={() => navigate(go.grades(selected.classId, e.row.id))}
                                className={cn(
                                  "inline-flex min-h-11 items-center gap-1.5 rounded-[6px] px-3 text-[13px] font-semibold",
                                  complete ? cn("border border-[#cbd5e1] bg-white dark:border-[var(--border)] dark:bg-transparent", INK) : "text-white",
                                )}
                                style={complete ? undefined : { background: C.teal }}
                              >
                                {complete ? <Eye className="h-4 w-4" /> : <SquarePen className="h-4 w-4" />}
                                {complete ? "Voir les notes" : "Saisir les notes"}
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ))
              )}
            </section>
          ) : null}
        </>
      )}
      {form ? (
        <EvaluationFormSheet
          open
          onClose={() => setForm(null)}
          classId={form.c.classId}
          className={form.c.className}
          subjects={form.c.subjects}
          defaultPeriod={active || defaultPeriod}
          defaultType={form.type}
          editing={form.editing}
          onSaved={(createdId, type) => {
            void reload();
            if (createdId && type === "interrogation") navigate(go.grades(form.c.classId, createdId));
          }}
        />
      ) : null}
      {tour.overlay}
    </div>
  );
}
