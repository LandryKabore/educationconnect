import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { BookX, CalendarDays, CircleHelp, ClipboardList, ListChecks, ListFilter, User } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { fetchCahierFeed, type CahierFeedItem } from "@/lib/scaleApi";
import { subjectSwatch } from "@/lib/subjectColors";
import { cn } from "@/lib/utils";
import { ScreenSkeleton } from "@/components/Skeleton";
import { QueryError } from "@/components/QueryError";
import { coachTarget, TourHelpButton, useTabTour, type CoachMarkStep } from "@/native/common/CoachMarks";
import { deName, useChildSwitchStep, useChildView } from "@/native/parent/child";
import { fetchEnrollment } from "./data";
import { INK, MUTED, SUBTLE, capitalize, dayOffsetIso, frDate, rgbOf, todayIso } from "./kit";

const WINDOW_DAYS = 45;
const CARD = "rounded-[6px] border border-[#cbd5e1]/70 bg-white shadow-[0_1px_2px_rgba(0,0,0,0.05)] dark:border-[var(--border)] dark:bg-[var(--surface)]";

/**
 * Android « Cahier de textes » (student) — the iOS ClassLogView for a student: only what was done
 * in class over the last 45 days; the homework lives in Exercices de maison (pointer card).
 */
export function StudentCahier() {
  const { user } = useAuth();
  // parent: the child's class, with the homework of each lesson (iOS showsHomework)
  const child = useChildView();
  const sid = child?.id ?? user?.id;
  const sw = useChildSwitchStep("le cahier de textes");
  const [subject, setSubject] = useState<string | null>(null);
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["eleve", "cahier-ios", sid],
    // parent: keep the screen (and its tour) in place while the next child loads
    placeholderData: child ? keepPreviousData : undefined,
    enabled: !!sid,
    queryFn: async () => {
      const enrollment = await fetchEnrollment(sid!);
      if (!enrollment) return { className: null as string | null, entries: [] as CahierFeedItem[], enrolled: false };
      const entries = await fetchCahierFeed(enrollment.classId, { from: dayOffsetIso(-WINDOW_DAYS), limit: 300 });
      return { className: enrollment.className as string | null, entries: entries ?? [], enrolled: true };
    },
  });

  // class content only, as on iOS
  const entries = useMemo(
    () => (data?.entries ?? []).filter((e) => (e.content ?? "").trim() !== "" || (!!child && (e.homework ?? "").trim() !== "")),
    [data, child],
  );
  const subjects = useMemo(() => {
    const seen = new Map<string, string>();
    for (const e of entries) seen.set(e.subjectId, e.subject);
    return [...seen.entries()].map(([id, name]) => ({ id, name, n: entries.filter((e) => e.subjectId === id).length })).sort((a, b) => a.name.localeCompare(b.name, "fr"));
  }, [entries]);
  const days = useMemo(() => {
    const order: string[] = [];
    const groups = new Map<string, CahierFeedItem[]>();
    for (const e of entries) {
      if (subject && e.subjectId !== subject) continue;
      if (!groups.has(e.entryDate)) order.push(e.entryDate);
      groups.set(e.entryDate, [...(groups.get(e.entryDate) ?? []), e]);
    }
    return order.map((day) => ({ day, items: groups.get(day) ?? [] }));
  }, [entries, subject]);

  const steps: CoachMarkStep[] = [
    { id: "cahier.subjects", icon: <ListFilter />, title: "Filtrer par matière", message: "Touche une matière pour ne voir que ses cours. Le chiffre indique combien de cours ont été notés." },
    { id: "cahier.exercises", icon: <ClipboardList />, title: "Le travail à faire", message: "Les exercices donnés par tes professeurs sont dans Exercices de maison. Touche le bouton pour y aller." },
    { id: "cahier.day", icon: <CalendarDays />, title: "Jour par jour", message: `Chaque jour, ce que tes professeurs ont fait en classe, du plus récent au plus ancien (${WINDOW_DAYS} derniers jours). Pratique pour rattraper un cours manqué.` },
    { id: "cahier.help", icon: <CircleHelp />, title: "Revoir ce guide", message: "Touche ce bouton à tout moment pour relancer la visite." },
  ];
  const parentSteps: CoachMarkStep[] = sw.withStep([
    { id: "cahier.subjects", icon: <ListFilter />, title: "Filtrer par matière", message: "Touchez une matière pour ne voir que ses cours et ses devoirs." },
    { id: "cahier.day", icon: <CalendarDays />, title: "Jour par jour", message: `Chaque jour, ce que les professeurs ont fait en classe, du plus récent au plus ancien (${WINDOW_DAYS} derniers jours).` },
    { id: "cahier.homework", icon: <ListChecks />, title: "Travail à faire", message: "Les devoirs donnés en classe, avec la date pour laquelle ils sont à rendre." },
    { id: "cahier.help", icon: <CircleHelp />, title: "Revoir ce guide", message: "Touchez ce bouton à tout moment pour relancer la visite." },
  ]);
  const firstHomework = child ? days.flatMap((d) => d.items).find((e) => (e.homework ?? "").trim() !== "")?.id : undefined;
  const tour = useTabTour("cahier-de-textes", () => (child ? parentSteps : steps), { actionDone: sw.done });
  sw.sync(tour.showing);
  useEffect(() => {
    if (data) tour.autoStartOnce();
  }, [data, tour]);

  if (isLoading) return <ScreenSkeleton />;
  if (isError || !data) return <QueryError message="Impossible de charger le cahier de textes." onRetry={() => void refetch()} />;

  const today = todayIso();
  const yesterday = dayOffsetIso(-1);
  const chip = (on: boolean) =>
    cn(
      "shrink-0 whitespace-nowrap rounded-[6px] border px-3 py-2 text-[15px] font-semibold",
      on ? "border-[#0f766e] bg-[#0f766e] text-white" : cn("border-[#cbd5e1] bg-white dark:border-[var(--border)] dark:bg-[var(--surface)]", INK),
    );

  return (
    <div className="space-y-4 pb-8 pt-1">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <h1 className={cn("text-[24px] font-bold tracking-[-0.3px]", INK)}>{child ? `Cahier de textes ${deName(child.firstName)}` : "Cahier de textes"}</h1>
          <p className={cn("text-[15px]", MUTED)}>
            {data.className ? `Classe ${data.className} · ` : ""}{child ? "cours et travail à faire" : `ce qui a été fait en classe, sur les ${WINDOW_DAYS} derniers jours`}
          </p>
        </div>
        <TourHelpButton onDark={false} onClick={tour.start} {...coachTarget("cahier.help")} />
      </div>

      {entries.length === 0 ? (
        <div className={cn(CARD, "flex flex-col items-center gap-2 px-4 py-7 text-center")}>
          <BookX className="h-6 w-6 text-[#0f766e]" />
          <p className={cn("text-[15px] font-semibold", INK)}>Cahier vide</p>
          <p className={cn("text-[13px]", MUTED)}>
            {data.enrolled
              ? `${child ? "Les professeurs n’ont" : "Tes professeurs n’ont"} rien écrit dans le cahier de textes ces ${WINDOW_DAYS} derniers jours.`
              : child
                ? "Cet élève n’est inscrit dans aucune classe pour le moment."
                : "Tu n’es inscrit dans aucune classe pour le moment."}
          </p>
        </div>
      ) : (
        <>
          {subjects.length > 1 ? (
            <div className="-mx-4 flex gap-2 overflow-x-auto px-4 py-px" {...coachTarget("cahier.subjects")}>
              <button type="button" className={chip(subject == null)} onClick={() => setSubject(null)}>
                Toutes les matières
              </button>
              {subjects.map((s) => (
                <button key={s.id} type="button" className={chip(subject === s.id)} onClick={() => setSubject(subject === s.id ? null : s.id)}>
                  {s.name}&nbsp;&nbsp;{s.n}
                </button>
              ))}
            </div>
          ) : null}

          {child ? null : (
          <div className={cn(CARD, "flex items-center gap-3 p-3")} {...coachTarget("cahier.exercises")}>
            <span className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[6px] bg-[#f0fdfa] text-[#0f766e] dark:bg-teal-500/10">
              <ClipboardList className="h-4 w-4" strokeWidth={2.4} />
            </span>
            <div className="min-w-0 flex-1">
              <p className={cn("text-[15px] font-semibold", INK)}>Le travail à faire</p>
              <p className={cn("text-[12px]", MUTED)}>Il est dans Exercices de maison.</p>
            </div>
            <Link to="/mes-exercices" className="inline-flex min-h-9 items-center rounded-[6px] bg-[#0f766e] px-4 text-[15px] font-semibold text-white">
              Ouvrir
            </Link>
          </div>
          )}

          {days.length === 0 ? (
            <p className={cn(CARD, "py-6 text-center text-[15px]", MUTED)}>Rien pour ce filtre.</p>
          ) : null}
          {days.map((g, i) => {
            const tag = g.day === today ? "AUJOURD’HUI" : g.day === yesterday ? "HIER" : null;
            return (
              <div key={g.day} className={cn(CARD, "overflow-hidden")} {...(i === 0 ? coachTarget("cahier.day") : {})}>
                <div className="flex items-center gap-2 px-3.5 py-3">
                  <p className={cn("text-[17px] font-semibold", INK)}>{capitalize(frDate(g.day, "EEEE d MMMM"))}</p>
                  {tag ? <span className="rounded-[3px] bg-[#0f766e]/10 px-[7px] py-[3px] text-[11px] font-bold text-[#0f766e] dark:text-teal-300">{tag}</span> : null}
                  <span className={cn("ml-auto text-[12px] font-semibold", MUTED)}>{g.items.length} cours</span>
                </div>
                {g.items.map((e) => (
                  <div key={e.id} className="flex items-stretch gap-2.5 border-t border-[#e2e8f0] px-3.5 py-3 dark:border-[var(--border)]">
                    <span className="w-1 shrink-0" style={{ background: rgbOf(subjectSwatch(e.subject).border) }} />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div>
                        <p className={cn("text-[15px] font-semibold", INK)}>{e.subject}</p>
                        {e.teacher ? (
                          <p className={cn("flex items-center gap-1 text-[12px]", MUTED)}>
                            <User className="h-3 w-3" fill="currentColor" /> {e.teacher}
                          </p>
                        ) : null}
                      </div>
                      {(e.content ?? "").trim() ? (
                        <>
                          <p className={cn("text-[11px] font-bold tracking-[0.5px]", SUBTLE)}>FAIT EN CLASSE</p>
                          <p className={cn("whitespace-pre-line text-[15px] opacity-85", INK)}>{e.content}</p>
                        </>
                      ) : null}
                      {child && (e.homework ?? "").trim() ? (
                        <div
                          className="space-y-1 rounded-[3px] border border-[#d97706]/35 bg-[#fffbeb] p-2.5 dark:bg-amber-500/10"
                          {...(e.id === firstHomework ? coachTarget("cahier.homework") : {})}
                        >
                          <div className="flex items-center gap-1.5">
                            <span className="rounded-[3px] bg-[#d97706] px-1.5 py-0.5 text-[10px] font-bold text-white">À FAIRE</span>
                            {e.dueDate ? (
                              <span className="text-[12px] font-semibold text-[#92400e] dark:text-amber-300">
                                pour {e.dueDate.slice(0, 10) === today ? "aujourd’hui" : e.dueDate.slice(0, 10) === dayOffsetIso(1) ? "demain" : frDate(e.dueDate.slice(0, 10), "EEEE d MMMM")}
                              </span>
                            ) : null}
                          </div>
                          <p className={cn("whitespace-pre-line text-[15px]", INK)}>{e.homework}</p>
                        </div>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            );
          })}
        </>
      )}
      {tour.overlay}
    </div>
  );
}
