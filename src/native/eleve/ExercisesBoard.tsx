import { useEffect, useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { BarChart3, BookMarked, CalendarClock, ChevronDown, CircleHelp, List, ListFilter, SquarePen } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useExercicesPendingChanges } from "@/hooks/useExamRealtime";
import { cn } from "@/lib/utils";
import { ScreenSkeleton } from "@/components/Skeleton";
import { QueryError } from "@/components/QueryError";
import { coachTarget, useTabTour, type CoachMarkStep } from "@/native/common/CoachMarks";
import { deName, useChildSwitchStep, useChildView } from "@/native/parent/child";
import { focusIds, pushHighlight, usePushFocus } from "@/native/common/push";
import {
  BannerStat, C, EmptyCard, INK, IosBanner, MUTED, NextCard, SUBJECT_ROW, STICKY_BAR, Segmented, SubjectChip,
  alpha, daysUntil, frDate, plain, subjectBorder, todayIso,
} from "./kit";
import { fetchCahier, fetchEnrollment, fetchEvaluationScores, fetchEvaluations, type EvaluationScore } from "./data";

/**
 * « Mes exercices de maison » (iOS ExercisesBoardView): exercises set as évaluations (type devoir,
 * may be graded) plus the homework written in the lessons' cahier de textes, in one timeline
 * grouped by due day, with tabs À faire / Date passée / Notés and subject chips.
 */
type Item = { id: string; subject: string; title: string; body: string; given: string | null; due: string | null; fromLesson: boolean };
type Tab = "todo" | "past" | "graded";

/** Parent (« vous ») tour, iOS ExercisesBoardView.parentTourSteps. */
const PARENT_STEPS: CoachMarkStep[] = [
  { id: "ex.stats", icon: <BarChart3 />, title: "En un coup d’œil", message: "Exercices à faire, exercices notés et ceux dont la date est passée." },
  { id: "ex.next", icon: <CalendarClock />, title: "Prochain exercice", message: "Le prochain travail à préparer, avec le compte à rebours." },
  { id: "ex.tabs", icon: <ListFilter />, title: "Trier les exercices", message: "À faire, date passée ou notés. Les matières, en dessous, filtrent la liste." },
  { id: "ex.timeline", icon: <List />, title: "Jour par jour", message: "Les exercices rangés par date à rendre. « Donné en cours » vient du cahier de textes ; touchez « Voir tout » pour lire la consigne entière." },
  { id: "ex.help", icon: <CircleHelp />, title: "Revoir ce guide", message: "Touchez ce bouton à tout moment pour relancer la visite." },
];

const STEPS: CoachMarkStep[] = [
  { id: "ex.stats", icon: <BarChart3 />, title: "En un coup d’œil", message: "Tes exercices à faire, ceux qui sont notés et ceux dont la date est passée." },
  { id: "ex.next", icon: <CalendarClock />, title: "Prochain exercice", message: "Le prochain travail à préparer, avec le nombre de jours qu’il te reste." },
  { id: "ex.tabs", icon: <ListFilter />, title: "Trier tes exercices", message: "À faire, date passée ou notés. Touche une matière, en dessous, pour ne garder qu’elle." },
  { id: "ex.timeline", icon: <List />, title: "Jour par jour", message: "Tes exercices rangés par date à rendre. « Donné en cours » : ton professeur l’a noté dans le cahier de textes. Touche « Voir tout » pour lire la consigne entière." },
  { id: "ex.help", icon: <CircleHelp />, title: "Revoir ce guide", message: "Touche ce bouton à tout moment pour relancer la visite." },
];

function groupLabel(due: string | null): { title: string; hint: string } {
  if (!due) return { title: "Sans date", hint: "à préparer quand le professeur le demande" };
  const n = daysUntil(due);
  const sameYear = due.slice(0, 4) === todayIso().slice(0, 4);
  const long = frDate(due, sameYear ? "EEEE d MMMM" : "EEEE d MMMM yyyy").replace(/(^|\s)\S/g, (m) => m.toUpperCase());
  if (n === 0) return { title: "Aujourd’hui", hint: long };
  if (n === 1) return { title: "Demain", hint: long };
  if (n === -1) return { title: "Hier", hint: long };
  if (n < 0) return { title: long, hint: `il y a ${-n} jours` };
  return { title: long, hint: `dans ${n} jours` };
}

export function ExercisesBoard() {
  const { user } = useAuth();
  const child = useChildView();
  const sid = child?.id ?? user?.id;
  const sw = useChildSwitchStep("les exercices");
  const { markSeen } = useExercicesPendingChanges();
  useEffect(() => {
    markSeen();
  }, [markSeen]);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["native-eleve", "exercices", sid],
    // parent: keep the screen (and its tour) in place while the next child loads
    placeholderData: child ? keepPreviousData : undefined,
    enabled: !!sid,
    queryFn: async () => {
      const enrollment = await fetchEnrollment(sid!);
      if (!enrollment) return { notEnrolled: true as const, items: [] as Item[], scores: {} as Record<string, EvaluationScore>, className: "" };
      const [exercises, lessons] = await Promise.all([
        fetchEvaluations(enrollment.classId, "devoir"),
        fetchCahier(enrollment.classId).catch(() => []),
      ]);
      const scores = await fetchEvaluationScores(sid!, exercises.map((e) => e.id)).catch(() => ({}));
      const fromExercises: Item[] = exercises.map((e) => ({
        id: e.id,
        subject: e.matieres?.name ?? "Matière",
        title: e.title?.trim() || "Exercice",
        body: e.description?.trim() ?? "",
        given: null,
        due: e.eval_date ? e.eval_date.slice(0, 10) : null,
        fromLesson: false,
      }));
      const fromLessons: Item[] = lessons.flatMap((c) => {
        const text = c.homework?.trim();
        if (!text) return [];
        const short = text.length > 90 ? `${text.slice(0, 89).trim()}…` : text;
        return [{
          id: `cahier-${c.id}`,
          subject: c.matieres?.name ?? "Matière",
          title: short,
          body: text.length > 90 ? text : "",
          given: `Donné en cours le ${frDate(c.entry_date, "EEEE d MMMM")}`,
          due: c.homework_due ? c.homework_due.slice(0, 10) : null,
          fromLesson: true,
        }];
      });
      return { notEnrolled: false as const, items: [...fromExercises, ...fromLessons], scores: scores as Record<string, EvaluationScore>, className: enrollment.className ?? "" };
    },
  });

  const items = useMemo(() => data?.items ?? [], [data]);
  const scores = useMemo(() => data?.scores ?? {}, [data]);
  const status = (i: Item): Tab => (scores[i.id] ? "graded" : i.due && daysUntil(i.due) < 0 ? "past" : "todo");
  const count = (t: Tab) => items.filter((i) => status(i) === t).length;
  const [pickedTab, setTab] = useState<Tab | null>(null);
  // open a tab that has something
  const tab: Tab = pickedTab ?? (count("todo") > 0 ? "todo" : count("past") > 0 ? "past" : count("graded") > 0 ? "graded" : "todo");
  const [subject, setSubject] = useState("");
  const [open, setOpen] = useState<string | null>(null);

  const subjectsInTab = useMemo(() => {
    const m = new Map<string, number>();
    for (const i of items) if (status(i) === tab) m.set(i.subject, (m.get(i.subject) ?? 0) + 1);
    return [...m.keys()].sort((a, b) => a.localeCompare(b, "fr")).map((name) => ({ name, count: m.get(name) ?? 0 }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, scores, tab]);
  const activeSubject = subjectsInTab.some((s) => s.name === subject) ? subject : "";
  const shown = items
    .filter((i) => status(i) === tab && (!activeSubject || i.subject === activeSubject))
    .sort((a, b) => (tab === "todo" ? (a.due ?? "9999").localeCompare(b.due ?? "9999") : (b.due ?? "").localeCompare(a.due ?? "")));
  const groups: { key: string; due: string | null; items: Item[] }[] = [];
  for (const i of shown) {
    const key = i.due ?? "none";
    const g = groups.find((x) => x.key === key);
    if (g) g.items.push(i);
    else groups.push({ key, due: i.due, items: [i] });
  }
  const next = items.filter((i) => status(i) === "todo" && i.due).sort((a, b) => (a.due ?? "").localeCompare(b.due ?? ""))[0];

  const tour = useTabTour("exercices", () => (child ? sw.withStep(PARENT_STEPS) : STEPS), { actionDone: sw.done });
  sw.sync(tour.showing);
  useEffect(() => {
    if (!isLoading && data) tour.autoStartOnce();
  }, [isLoading, data, tour]);

  const focused = usePushFocus(["exercice", "rappel"], !isLoading && !!data, (f) => {
    const ids = new Set([...focusIds(f, "eval", "rappel"), ...focusIds(f, "cahier", "rappel").map((x) => `cahier-${x}`)]);
    const hits = items.filter((i) => ids.has(i.id));
    const first = hits[0];
    if (!first) return null;
    setTab(status(first));
    setSubject("");
    if (hits.length === 1) setOpen(first.id);
    return first.id;
  });

  if (isLoading) return <ScreenSkeleton variant="list" label="Chargement des exercices…" />;
  if (isError || !data) return <QueryError message={child ? "Impossible de charger les exercices." : "Impossible de charger tes exercices."} onRetry={() => void refetch()} />;

  const todo = count("todo");
  return (
    <div className="space-y-5 pb-8">
      <IosBanner
        eyebrow={`Travail à la maison${data.className ? ` · Classe ${data.className}` : ""}`}
        title={child ? `Exercices de maison ${deName(child.firstName)}` : "Mes exercices de maison"}
        titleSize={26}
        subtitle="À préparer et présenter en classe — rien n’est à rendre en ligne."
        onHelp={tour.start}
        helpCoach="ex.help"
      >
        <div className="flex items-stretch gap-2.5" {...coachTarget("ex.stats")}>
          <BannerStat label="À faire" value={todo} hint={todo > 0 ? `exercice${todo > 1 ? "s" : ""} à venir` : "rien pour l’instant"} />
          <BannerStat label="Notés" value={count("graded")} hint={child ? "voir dans Notes" : "voir dans Mes notes"} to={child ? `/enfants/${child.id}/notes` : "/mes-notes"} />
          <BannerStat label="Échéance passée" value={count("past")} hint="date dépassée" />
        </div>
        <NextCard
          coach="ex.next"
          label="PROCHAIN EXERCICE"
          title={next?.title ?? null}
          days={next?.due ? daysUntil(next.due) : null}
          detail={next?.due ? `${next.subject} · pour le ${frDate(next.due, "EEEE d MMMM")}` : null}
        />
      </IosBanner>

      {data.notEnrolled ? (
        <EmptyCard text={child ? "Cet élève n’est pas encore inscrit dans une classe." : "Tu n’es pas encore inscrit dans une classe."} />
      ) : items.length === 0 ? (
        <EmptyCard text="Aucun exercice de maison pour le moment." />
      ) : (
        <>
          <div className={cn(STICKY_BAR, "space-y-2.5")} {...coachTarget("ex.tabs")}>
            <Segmented
              value={tab}
              onChange={setTab}
              options={(["todo", "past", "graded"] as Tab[]).map((t) => ({
                value: t,
                label: (
                  <span className="flex items-center gap-1.5">
                    {t === "todo" ? "À faire" : t === "past" ? "Date passée" : "Notés"}
                    <span className={cn("rounded-[3px] px-[5px] text-[12px] font-bold tabular-nums", t === tab ? "bg-white/20" : "bg-[#f1f5f9] dark:bg-white/10")}>{count(t)}</span>
                  </span>
                ),
              }))}
            />
            {subjectsInTab.length > 1 ? (
              <div className="-mx-4 flex gap-2 overflow-x-auto px-4 py-0.5">
                <SubjectChip text="Toutes" count={subjectsInTab.reduce((a, s) => a + s.count, 0)} on={!activeSubject} onClick={() => setSubject("")} />
                {subjectsInTab.map((s) => (
                  <SubjectChip key={s.name} text={s.name} count={s.count} dot={subjectBorder(s.name)} on={activeSubject === s.name} onClick={() => setSubject(activeSubject === s.name ? "" : s.name)} />
                ))}
              </div>
            ) : null}
          </div>
          <p className={cn("rounded-[6px] bg-[#f1f5f9] p-3 text-[12px] dark:bg-white/[0.05]", MUTED)}>
            À préparer pour la classe : rien n’est à rendre en ligne. Si un exercice est noté, la note apparaît dans {child ? "« Notes »" : "« Mes notes »"}.
          </p>
          <div className="space-y-5" {...coachTarget("ex.timeline")}>
            {groups.length === 0 ? (
              <EmptyCard text="Aucun exercice dans cet onglet." />
            ) : (
              groups.map((g) => {
                const label = groupLabel(g.due);
                const urgent = tab === "todo" && g.due != null && daysUntil(g.due) <= 1;
                return (
                  <div key={g.key} className="space-y-2">
                    <div className="flex items-baseline gap-2">
                      <span className="shrink-0 text-[15px] font-extrabold uppercase tracking-[0.6px]" style={{ color: urgent ? C.rose : undefined }}>
                        <span className={urgent ? "" : INK}>{label.title}</span>
                      </span>
                      <span className={cn("truncate text-[12px]", MUTED)}>
                        {label.hint} · {g.items.length} exercice{g.items.length > 1 ? "s" : ""}
                      </span>
                      <span className="h-px min-w-4 flex-1 bg-[#cbd5e1]/60 dark:bg-[var(--border)]" />
                    </div>
                    {g.items.map((item) => (
                      <ExerciseRow
                        key={item.id}
                        item={item}
                        st={status(item)}
                        score={scores[item.id]}
                        expanded={open === item.id}
                        onToggle={() => setOpen(open === item.id ? null : item.id)}
                        highlighted={focused === item.id}
                      />
                    ))}
                  </div>
                );
              })
            )}
          </div>
        </>
      )}
      {tour.overlay}
    </div>
  );
}

function ExerciseRow({ item, st, score, expanded, onToggle, highlighted }: { item: Item; st: Tab; score?: EvaluationScore; expanded: boolean; onToggle: () => void; highlighted: boolean }) {
  const expandable = item.body.length > 0;
  return (
    <button
      type="button"
      data-push={item.id}
      onClick={() => expandable && onToggle()}
      className={cn(SUBJECT_ROW, "flex w-full items-start gap-3 py-3 pl-4 pr-3 text-left", st === "past" && "opacity-70", pushHighlight(highlighted))}
      style={{ boxShadow: `inset 5px 0 0 ${subjectBorder(item.subject)}` }}
    >
      <div className="min-w-0 flex-1 space-y-[5px]">
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-[5px]">
            <span className="h-2 w-2 rounded-full" style={{ background: subjectBorder(item.subject) }} />
            <span className="text-[12px] font-bold text-[#0f172a]/70 dark:text-slate-300">{item.subject}</span>
          </span>
          <span className={cn("inline-flex items-center gap-1 rounded-[3px] bg-[#f1f5f9] px-1.5 py-0.5 text-[10px] font-semibold dark:bg-white/10", MUTED)}>
            {item.fromLesson ? <BookMarked className="h-3 w-3" /> : <SquarePen className="h-3 w-3" />}
            {item.fromLesson ? "Donné en cours" : "Exercice"}
          </span>
        </div>
        <p className={cn("text-[15px] font-semibold", INK, !expanded && "line-clamp-2")}>{expanded && item.fromLesson ? item.body : item.title}</p>
        {expanded && !item.fromLesson && item.body ? <p className={cn("whitespace-pre-line text-[15px]", MUTED)}>{item.body}</p> : null}
        {item.given ? <p className={cn("text-[12px]", MUTED)}>{item.given}</p> : null}
        {expandable ? (
          <span className="inline-flex items-center gap-0.5 text-[12px] font-semibold" style={{ color: C.teal }}>
            {expanded ? "Réduire" : "Voir tout"}
            <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", expanded && "rotate-180")} />
          </span>
        ) : null}
      </div>
      <StatusChip item={item} st={st} score={score} />
    </button>
  );
}

function StatusChip({ item, st, score }: { item: Item; st: Tab; score?: EvaluationScore }) {
  const pill = (text: string, color: string) => (
    <span className="shrink-0 rounded-[6px] px-2 py-1 text-[12px] font-bold" style={{ color, background: alpha(color, 0.12) }}>
      {text}
    </span>
  );
  if (st === "graded") {
    if (score?.absent) return pill("Absent", C.rose);
    if (score && score.score != null && score.max && score.max > 0) {
      const v = (score.score / score.max) * 20;
      return (
        <span className="flex shrink-0 items-baseline gap-px rounded-[6px] bg-[#f1f5f9] px-2 py-[3px] dark:bg-white/10">
          <span className="text-[20px] font-bold tabular-nums" style={{ color: v >= 14 ? C.emerald : v >= 10 ? undefined : C.rose }}>
            {plain(score.score)}
          </span>
          <span className="text-[12px] font-semibold text-[#94a3b8]">/{plain(score.max)}</span>
        </span>
      );
    }
    return pill("Noté", C.emerald);
  }
  if (st === "past") return pill("Date passée", C.muted);
  if (!item.due) return null;
  const n = daysUntil(item.due);
  return pill(n === 0 ? "Aujourd’hui" : n === 1 ? "Demain" : `J-${n}`, n <= 1 ? C.rose : n <= 3 ? C.amber : C.muted);
}


