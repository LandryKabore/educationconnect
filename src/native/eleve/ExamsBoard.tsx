import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { BarChart3, CalendarClock, ChevronRight, CircleHelp, Grid3x3, List } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { TRIMESTER_PERIODS } from "@/lib/averages";
import { cn } from "@/lib/utils";
import { ScreenSkeleton } from "@/components/Skeleton";
import { QueryError } from "@/components/QueryError";
import { coachTarget, useTabTour, type CoachMarkStep } from "@/native/common/CoachMarks";
import { focusIds, pushHighlight, usePushFocus } from "@/native/common/push";
import { deName, useChildSwitchStep, useChildView } from "@/native/parent/child";
import {
  BannerStat, C, EmptyCard, HOME_CARD, INK, IosBanner, MUTED, NextCard, SUBTLE, Segmented,
  alpha, capitalize, countdown, daysUntil, frDate, frTime, subjectBorder, todayIso,
} from "./kit";
import { fetchCurrentTrimester, fetchEnrollment, fetchEvaluationScores, fetchEvaluations, normalizePeriod, type EvaluationRow } from "./data";

/**
 * « Mes examens » (iOS ExamsBoardView): teal banner (à venir, passés, restants du Trimestre,
 * prochain examen), « Prochains examens » with countdowns, and the « Programme du Trimestre »:
 * 3 examens per subject with their progress. Grades stay on Notes.
 */
const PLANNED = 3;
const day = (e: EvaluationRow) => (e.eval_date ? e.eval_date.slice(0, 10) : null);
const slot = (e: EvaluationRow) =>
  e.start_time ? (e.end_time ? `${frTime(e.start_time)} – ${frTime(e.end_time)}` : `à partir de ${frTime(e.start_time)}`) : null;

const STUDENT_STEPS: CoachMarkStep[] = [
  { id: "exams.stats", icon: <BarChart3 />, title: "En un coup d’œil", message: "Tes examens à venir, ceux déjà passés, et ceux qui restent ce Trimestre (3 par matière)." },
  { id: "exams.next", icon: <CalendarClock />, title: "Prochain examen", message: "Ton prochain examen confirmé par l’école, avec le compte à rebours, la date et l’heure." },
  { id: "exams.upcoming", icon: <List />, title: "Prochains examens", message: "Tous tes examens programmés, du plus proche au plus lointain. Rouge : aujourd’hui ou demain." },
  { id: "exams.programme", icon: <Grid3x3 />, title: "Programme du Trimestre", message: "Choisis un Trimestre : pour chaque matière, les 3 examens prévus, passés (vert) ou à venir (orange). Tes notes sont dans « Mes notes »." },
  { id: "exams.help", icon: <CircleHelp />, title: "Revoir ce guide", message: "Touche ce bouton à tout moment pour relancer la visite." },
];

/** Parent (« vous ») wording of the same tour (iOS ExamsBoardView with childName). */
const PARENT_STEPS: CoachMarkStep[] = [
  { id: "exams.stats", icon: <BarChart3 />, title: "En un coup d’œil", message: "Examens à venir, examens déjà passés, et ceux qui restent ce Trimestre (3 par matière)." },
  { id: "exams.next", icon: <CalendarClock />, title: "Prochain examen", message: "Le prochain examen confirmé par l’école, avec le compte à rebours, la date et l’heure." },
  { id: "exams.upcoming", icon: <List />, title: "Prochains examens", message: "Tous les examens programmés, du plus proche au plus lointain. Rouge : aujourd’hui ou demain." },
  { id: "exams.programme", icon: <Grid3x3 />, title: "Programme du Trimestre", message: "Choisissez un Trimestre : pour chaque matière, les 3 examens prévus, passés (vert) ou à venir (orange). Les notes sont dans « Notes »." },
  { id: "exams.help", icon: <CircleHelp />, title: "Revoir ce guide", message: "Touchez ce bouton à tout moment pour relancer la visite." },
];

export function ExamsBoard() {
  const { user } = useAuth();
  const child = useChildView();
  const sid = child?.id ?? user?.id;
  const sw = useChildSwitchStep("les examens");
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["native-eleve", "examens", sid],
    // parent: keep the screen (and its tour) in place while the next child loads
    placeholderData: child ? keepPreviousData : undefined,
    enabled: !!sid,
    queryFn: async () => {
      const enrollment = await fetchEnrollment(sid!);
      if (!enrollment) return { notEnrolled: true as const };
      const [rows, trimester] = await Promise.all([
        fetchEvaluations(enrollment.classId, "examen", true),
        fetchCurrentTrimester().catch(() => null),
      ]);
      const scores = await fetchEvaluationScores(sid!, rows.map((r) => r.id)).catch(() => ({}));
      return { notEnrolled: false as const, className: enrollment.className ?? "", exams: rows, graded: Object.keys(scores), trimester };
    },
  });

  const exams = useMemo(() => (data && !data.notEnrolled ? data.exams : []), [data]);
  const graded = useMemo(() => new Set(data && !data.notEnrolled ? data.graded : []), [data]);
  const className = data && !data.notEnrolled ? data.className : "";
  const [picked, setPicked] = useState<string | null>(null);
  const period = picked ?? (data && !data.notEnrolled && data.trimester && (TRIMESTER_PERIODS as readonly string[]).includes(data.trimester) ? data.trimester : TRIMESTER_PERIODS[0]);
  const today = todayIso();
  const isDone = (e: EvaluationRow) => graded.has(e.id) || (day(e) ? day(e)! < today : false);

  const upcoming = useMemo(
    () =>
      exams
        .filter((e) => !graded.has(e.id) && (day(e) ?? "") >= today)
        .sort((a, b) => `${day(a) ?? ""}${a.start_time ?? ""}`.localeCompare(`${day(b) ?? ""}${b.start_time ?? ""}`)),
    [exams, graded, today],
  );
  const doneCount = exams.filter(isDone).length;
  const subjectNames = useMemo(
    () => [...new Set(exams.map((e) => e.matieres?.name?.trim() || "Matière"))].sort((a, b) => a.localeCompare(b, "fr")),
    [exams],
  );
  const plannedInPeriod = subjectNames.length * PLANNED;
  const remaining = Math.max(0, plannedInPeriod - exams.filter((e) => normalizePeriod(e.period_label) === period && isDone(e)).length);

  const tour = useTabTour("examens", () => (child ? sw.withStep(PARENT_STEPS) : STUDENT_STEPS), { actionDone: sw.done });
  sw.sync(tour.showing);
  useEffect(() => {
    if (!isLoading && data) tour.autoStartOnce();
  }, [isLoading, data, tour]);

  // tapped notification: the exam, or its subject in its Trimestre when already past
  const focused = usePushFocus(["evaluation"], !isLoading && !!data, (f) => {
    const ids = new Set(focusIds(f, "eval"));
    const hit = exams.find((e) => ids.has(e.id));
    if (!hit) return null;
    if (upcoming.slice(0, 8).some((e) => e.id === hit.id)) return hit.id;
    const p = normalizePeriod(hit.period_label);
    if ((TRIMESTER_PERIODS as readonly string[]).includes(p)) setPicked(p);
    return `subject-${hit.matieres?.name?.trim() || "Matière"}`;
  });

  if (isLoading) return <ScreenSkeleton variant="list" label="Chargement des examens…" />;
  if (isError || !data) return <QueryError message={child ? "Impossible de charger les examens." : "Impossible de charger tes examens."} onRetry={() => void refetch()} />;

  const next = upcoming[0];
  const nd = next ? day(next) : null;

  return (
    <div className="space-y-5 pb-8">
      <IosBanner
        eyebrow={`Contrôles surveillés${className ? ` · Classe ${className}` : ""}`}
        title={child ? `Examens ${deName(child.firstName)}` : "Mes examens"}
        subtitle="3 examens par matière et par Trimestre — confirmés par l’établissement."
        onHelp={tour.start}
        helpCoach="exams.help"
      >
        <div className="flex items-stretch gap-2.5" {...coachTarget("exams.stats")}>
          <BannerStat label="À venir" value={upcoming.length} hint={upcoming.length === 0 ? "rien pour l’instant" : `examen${upcoming.length > 1 ? "s" : ""} à venir`} />
          <BannerStat label="Passés" value={doneCount} hint="notes dans « Notes »" />
          <BannerStat label={`Restants · ${period}`} value={remaining} hint={remaining > 0 ? `sur ${plannedInPeriod} prévus` : "Trimestre terminé"} />
        </div>
        <NextCard
          coach="exams.next"
          label="PROCHAIN EXAMEN"
          title={next && nd ? next.title?.trim() || next.matieres?.name || "Examen" : null}
          days={nd ? daysUntil(nd) : null}
          detail={next && nd ? [next.matieres?.name, `pour le ${frDate(nd, "EEEE d MMMM")}`, slot(next)].filter(Boolean).join(" · ") : null}
        />
      </IosBanner>

      {data.notEnrolled ? (
        <EmptyCard text={child ? "Cet élève n’est pas encore inscrit dans une classe." : "Tu n’es pas encore inscrit dans une classe."} />
      ) : exams.length === 0 ? (
        <EmptyCard text="Aucun examen confirmé pour le moment." />
      ) : (
        <>
          <section className={HOME_CARD} {...coachTarget("exams.upcoming")}>
            <div className="flex items-center justify-between px-3.5 py-3">
              <h2 className={cn("flex items-center gap-2 text-[17px] font-bold", INK)}>
                <CalendarClock className="h-[18px] w-[18px]" style={{ color: C.teal }} />
                Prochains examens
              </h2>
              <span className={cn("text-[12px]", MUTED)}>{upcoming.length === 0 ? "aucun de prévu" : `${upcoming.length} à venir`}</span>
            </div>
            <div className="h-px bg-[#e2e8f0] dark:bg-[var(--border)]" />
            {upcoming.length === 0 ? (
              <p className={cn("p-3.5 text-[15px]", MUTED)}>
                Aucun examen n’est encore programmé. Les dates apparaissent ici dès que l’établissement les confirme.
              </p>
            ) : (
              upcoming.slice(0, 8).map((e, i) => {
                const d = day(e) ?? today;
                const n = daysUntil(d);
                const col = n <= 1 ? C.rose : n <= 7 ? C.amber : C.muted;
                return (
                  <div
                    key={e.id}
                    data-push={e.id}
                    className={cn("flex items-center gap-3 px-3.5 py-2.5", i > 0 && "border-t border-[#e2e8f0] dark:border-[var(--border)]", pushHighlight(focused === e.id))}
                  >
                    <div className="flex w-[50px] shrink-0 flex-col items-center rounded-[6px] bg-[#f8fafc] py-[5px] dark:bg-white/[0.05]">
                      <span className={cn("text-[10px] font-bold uppercase", MUTED)}>{frDate(d, "EEE").replace(".", "")}</span>
                      <span className={cn("text-[20px] font-bold leading-tight", INK)}>{frDate(d, "d")}</span>
                      <span className={cn("text-[10px]", MUTED)}>{frDate(d, "MMM")}</span>
                    </div>
                    <div className="min-w-0 flex-1 space-y-[3px]">
                      <p className="flex items-center gap-1.5">
                        <span className="h-[9px] w-[9px] shrink-0 rounded-full" style={{ background: subjectBorder(e.matieres?.name) }} />
                        <span className={cn("truncate text-[15px] font-semibold", INK)}>{e.matieres?.name ?? "Examen"}</span>
                      </p>
                      <p className={cn("line-clamp-2 text-[12px]", MUTED)}>
                        {[e.title, slot(e), normalizePeriod(e.period_label)].filter((x) => x && x.trim()).join(" · ")}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-[6px] px-2 py-1 text-[12px] font-bold" style={{ color: col, background: alpha(n <= 1 ? C.rose : n <= 7 ? C.amber : C.subtle, 0.12) }}>
                      {countdown(n)}
                    </span>
                  </div>
                );
              })
            )}
          </section>

          <section className="space-y-3" {...coachTarget("exams.programme")}>
            <div className="flex items-end justify-between gap-2">
              <div>
                <h2 className={cn("text-[17px] font-bold", INK)}>Programme du Trimestre</h2>
                <p className={cn("text-[12px]", MUTED)}>3 examens par matière. Les notes sont dans « Notes ».</p>
              </div>
              <Link to={child ? `/enfants/${child.id}/notes` : "/mes-notes"} className="inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-[6px] px-3 text-[15px] font-semibold text-white" style={{ background: C.teal }}>
                Voir les notes <ChevronRight className="h-4 w-4" />
              </Link>
            </div>
            <Segmented
              tinted
              value={period}
              onChange={(p) => setPicked(p)}
              options={TRIMESTER_PERIODS.map((p) => {
                const list = exams.filter((e) => normalizePeriod(e.period_label) === p);
                const done = list.filter(isDone).length;
                return {
                  value: p,
                  label: <span className="text-[15px] font-bold">{p}</span>,
                  sub: list.length === 0 ? "rien de publié" : done === list.length ? "tous passés" : `${done} passé${done > 1 ? "s" : ""} · ${list.length - done} à venir`,
                };
              })}
            />
            <div className="space-y-2.5">
              {subjectNames.map((subject) => {
                const list = exams
                  .filter((e) => normalizePeriod(e.period_label) === period && (e.matieres?.name?.trim() || "Matière") === subject)
                  .sort((a, b) => (day(a) ?? "").localeCompare(day(b) ?? ""));
                const done = list.filter(isDone).length;
                const key = `subject-${subject}`;
                return (
                  <div key={subject} data-push={key} className={cn(HOME_CARD, "space-y-2.5 p-3", pushHighlight(focused === key))}>
                    <div className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ background: subjectBorder(subject) }} />
                      <span className={cn("min-w-0 flex-1 truncate text-[15px] font-bold", INK)}>{subject}</span>
                      <span className="flex gap-0.5">
                        {Array.from({ length: PLANNED }, (_, i) => (
                          <span key={i} className="h-2 w-4 rounded-[2px]" style={{ background: i < done ? C.emerald : i < list.length ? "#fcd34d" : C.border }} />
                        ))}
                      </span>
                      <span className={cn("text-[12px] font-bold tabular-nums", MUTED)}>{done}/{PLANNED}</span>
                    </div>
                    <div className="flex gap-1.5">
                      {Array.from({ length: PLANNED }, (_, i) => {
                        const e = list[i];
                        if (!e) {
                          return (
                            <div key={i} className="flex min-h-[50px] flex-1 flex-col items-center justify-center rounded-[6px] border border-dashed border-[#cbd5e1] dark:border-[var(--border)]">
                              <span className={cn("text-[12px] font-semibold", SUBTLE)}>Examen {i + 1}</span>
                              <span className={cn("text-[10px]", SUBTLE)}>date pas encore publiée</span>
                            </div>
                          );
                        }
                        const d = day(e);
                        const date = d ? capitalize(frDate(d, "EEE d MMM")) : "Date à confirmer";
                        return isDone(e) ? (
                          <div key={e.id} className="flex min-h-[50px] min-w-0 flex-1 flex-col items-center justify-center rounded-[6px]" style={{ background: alpha(C.emerald, 0.08) }}>
                            <span className="text-[12px] font-bold" style={{ color: C.emerald }}>✓ Passé</span>
                            <span className={cn("truncate text-[10px]", MUTED)}>{date}</span>
                          </div>
                        ) : (
                          <div key={e.id} className="flex min-h-[50px] min-w-0 flex-1 flex-col items-center justify-center rounded-[6px] bg-[#fffbeb] dark:bg-amber-500/10">
                            <span className="truncate text-[12px] font-bold" style={{ color: C.amber }}>{date}</span>
                            <span className={cn("truncate text-[10px]", MUTED)}>{e.start_time ? `à ${frTime(e.start_time)}` : "heure à confirmer"}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </>
      )}
      {tour.overlay}
    </div>
  );
}
