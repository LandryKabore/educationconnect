import { useEffect } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, BarChart3, BookMarked, BookOpen, Calendar, Check, CircleHelp, Clock, ClipboardList, ListChecks, ListTodo, MessageSquare, TriangleAlert, Users } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { getTimeGreeting } from "@/lib/greeting";
import { cn } from "@/lib/utils";
import { coachTarget, useTabTour, type CoachMarkStep } from "@/native/common/CoachMarks";
import { C, HOME_CARD, INK, MUTED, IosBanner, capitalize, frDate, frTime, minutesOf, nowMinutes, todayIso } from "@/native/eleve/kit";
import type { CompositionSession } from "@/native/eleve/data";
import { buildLessons, lateLessons, nextLessonDay, teacherCurrentCompositions, todayLessons, typeLabel, type Job, type Lesson, type Snapshot } from "./data";
import { useNow, useTeacherSnapshot, useUnreadMessages } from "./hooks";
import { AMBER_DOT, Card, CardHeader, EMERALD, LiveBadge, Spinner, TONE, Tag, Tile, go, plural } from "./ui";

/**
 * Android « Ma journée » = iOS TeacherHomeView: teal banner with today's figures and the lesson
 * happening now, compositions, today's lessons with their two jobs (appel, cahier), late jobs of
 * the previous days, grades to enter and shortcuts. Guided tour « accueil-enseignant » in « vous ».
 */
const STEPS: CoachMarkStep[] = [
  { id: "teacher.stats", icon: <BarChart3 />, title: "Votre journée en chiffres", message: "Vos cours du jour, les tâches du jour faites (appels et cahiers) et ce qui est en retard. Touchez « En retard » pour ouvrir la liste À faire." },
  { id: "teacher.now", icon: <Clock />, title: "Maintenant", message: "Le cours en cours ou le prochain, avec le bon bouton : faire l’appel, puis remplir le cahier de textes." },
  { id: "teacher.compo", icon: <ClipboardList />, title: "Compositions", message: "Quand une de vos classes compose, ses épreuves s’affichent ici. Vos cours dans cette classe sont suspendus : pas d’appel ni de cahier à remplir ces jours-là." },
  { id: "teacher.today", icon: <Calendar />, title: "Aujourd’hui", message: "Chaque cours du jour avec son appel et son cahier. Vert : c’est fait. Orange : c’est à faire. Touchez un cours pour le compléter." },
  { id: "teacher.late", icon: <TriangleAlert />, title: "Jours précédents", message: "Les appels et cahiers oubliés des 7 derniers jours. Vous pouvez encore les rattraper." },
  { id: "teacher.grades", icon: <ClipboardList />, title: "Notes à saisir", message: "Les interrogations et examens passés dont il manque des notes." },
  { id: "teacher.help", icon: <CircleHelp />, title: "Revoir ce guide", message: "Touchez ce bouton à tout moment pour relancer la visite." },
];

const dayLong = (iso: string) => capitalize(frDate(iso, "EEEE d MMMM"));
export const shortDay = (iso: string) => frDate(iso, "EEE d").replace(".", "");
export const roomLabel = (raw: string | null | undefined) => {
  const r = raw?.trim();
  return r ? `Salle ${r.replace(/^salle\s*/i, "")}` : null;
};
const roomAndStudents = (l: Lesson) => [roomLabel(l.room), `${l.studentCount} élèves`].filter(Boolean).join(" · ");
const meta = (l: Lesson) => [`${frTime(l.start)} – ${frTime(l.end)}`, roomLabel(l.room), `${l.studentCount} élèves`].filter(Boolean).join(" · ");

/** What the teacher should do next for a lesson (web `nextAction`). */
export function nextAction(l: Lesson): { label: string; cahier: boolean; primary: boolean } | null {
  if (l.timing === "upcoming") return { label: "Préparer", cahier: false, primary: false };
  if (l.appel !== "done" && l.studentCount > 0) return { label: "Faire l’appel", cahier: false, primary: true };
  if (l.cahier !== "done") return { label: "Remplir le cahier", cahier: true, primary: l.timing === "over" };
  return null;
}

/** Destination of a lesson: roll call, cahier de textes, or the lesson sheet. */
export function lessonLink(l: Lesson, cahier: boolean | null | undefined) {
  if (cahier === true) return go.cahier(l.classId, l.subjectId, l.date);
  if (cahier === false) return go.appel(l.classId, l.subjectId, l.date);
  return go.lesson(l.slotId, l.date);
}

function dueCounts(today: Lesson[]) {
  return today.reduce(
    (acc, l) => {
      if (l.appelDue) {
        acc.total += 1;
        if (l.appel === "done") acc.done += 1;
      }
      if (l.cahierDue) {
        acc.total += 1;
        if (l.cahier === "done") acc.done += 1;
      }
      return acc;
    },
    { done: 0, total: 0 },
  );
}

export function TeacherHomeIOS() {
  const { profile } = useAuth();
  const now = useNow();
  const { data: snap, isLoading, isError, refetch } = useTeacherSnapshot();
  const unread = useUnreadMessages();
  const tour = useTabTour("accueil-enseignant", STEPS);
  useEffect(() => {
    if (!isLoading) tour.autoStartOnce();
  }, [isLoading, tour]);

  if (isLoading) return <Spinner />;
  const s: Snapshot = snap ?? { slots: [], students: {}, presences: [], entries: [], ungraded: [], pendingExams: [], compositions: {} };
  const lessons = buildLessons(s, now);
  const today = todayLessons(lessons, now);
  const late = lateLessons(lessons, now);
  const tIso = todayIso();
  const previous = late.filter((l) => l.date !== tIso);
  const lateCount = late.filter((l) => l.appelDue && l.appel !== "done").length + late.filter((l) => l.cahierDue && l.cahier !== "done").length;
  const due = dueCounts(today);
  const pending = Math.max(0, due.total - due.done);
  const over = today.filter((l) => l.timing === "over").length;
  const name = [profile?.first_name, profile?.last_name].filter(Boolean).join(" ").trim();
  const compos = teacherCurrentCompositions(s.compositions);

  return (
    <div className="space-y-4 pb-8">
      <IosBanner
        eyebrow={`${getTimeGreeting(now)} · ${dayLong(tIso)}`}
        title={`${name || "Ma journée"} 👋`}
        subtitle={today.length === 0 ? "Pas de cours aujourd’hui." : `${today.length} cours aujourd’hui · ${pending} tâche${pending > 1 ? "s" : ""} en attente`}
        onHelp={tour.start}
        helpCoach="teacher.help"
        secondCircle
      >
        <div className="flex gap-2" {...coachTarget("teacher.stats")}>
          <Tile label="Cours aujourd’hui" value={today.length} hint={today.length === 0 ? "journée libre" : `${over} terminé${over > 1 ? "s" : ""}`} />
          <Tile label="Tâches du jour" value={due.total > 0 ? `${due.done}/${due.total}` : "—"} hint={due.total === 0 ? "rien pour l’instant" : due.done === due.total ? "tout est fait" : "appels et cahiers"} />
          <Tile label="En retard" value={lateCount} hint={lateCount > 0 ? "voir la liste" : "rien en retard"} to="/a-faire" />
        </div>
        <NowCard today={today} s={s} now={now} due={due} />
      </IosBanner>

      {isError ? (
        <div className="flex items-start gap-3 rounded-[6px] bg-orange-500/10 p-3.5">
          <TriangleAlert className="h-5 w-5 shrink-0 text-orange-500" />
          <div className="space-y-1.5">
            <p className={cn("text-[15px] font-semibold", INK)}>Certaines données n’ont pas pu être chargées.</p>
            <button type="button" className="min-h-11 text-[15px] font-bold text-[#0f766e] dark:text-teal-300" onClick={() => void refetch()}>
              Réessayer
            </button>
          </div>
        </div>
      ) : null}

      {compos.length > 0 ? <CompositionCard items={compos} s={s} now={now} /> : null}

      <section className="space-y-3" {...coachTarget("teacher.today")}>
        <div className="flex items-baseline justify-between">
          <h2 className={cn("text-[20px] font-bold", INK)}>Aujourd’hui</h2>
          <Link to="/mon-emploi-du-temps" className="min-h-11 py-2 text-[15px] font-semibold text-[#0f766e] dark:text-teal-300">
            Emploi du temps
          </Link>
        </div>
        {today.length === 0 ? (
          <Card className="flex flex-col items-center gap-2 px-4 py-7 text-center">
            <span className={cn("flex h-12 w-12 items-center justify-center rounded-[6px]", TONE.brand)}>
              <Calendar className="h-6 w-6" />
            </span>
            <p className={cn("text-[17px] font-semibold", INK)}>Pas de cours aujourd’hui</p>
            <p className={cn("text-[15px]", MUTED)}>{noLessonText(s, now)}</p>
          </Card>
        ) : (
          <div className="space-y-2.5">
            {today.map((l) => (
              <LessonRow key={l.id} l={l} now={now} />
            ))}
          </div>
        )}
      </section>

      <PreviousCard previous={previous} />
      <GradesCard s={s} />

      <div className="grid grid-cols-2 gap-2.5">
        <Shortcut to="/a-faire" title="À faire" icon={<ListTodo />} badge={lateCount + s.ungraded.length} />
        <Shortcut to="/messages" title="Messages" icon={<MessageSquare />} badge={unread} />
        <Shortcut to="/mes-classes" title="Mes classes" icon={<Users />} badge={0} />
        <Shortcut to="/exercices-maison" title="Exercices de maison" icon={<BookMarked />} badge={0} />
      </div>
      {tour.overlay}
    </div>
  );
}

function noLessonText(s: Snapshot, now: Date) {
  if (s.slots.length === 0) return "Votre emploi du temps n’est pas encore saisi par l’établissement.";
  const next = nextLessonDay(s.slots, s.compositions, now);
  if (!next) return "Aucun cours cette semaine.";
  return `Prochain cours : ${dayLong(next.date).toLowerCase()} à ${frTime(next.first.start_time)} — ${next.first.matieres?.name ?? ""} · ${next.first.classes?.name ?? ""}`;
}

function NowCard({ today, s, now, due }: { today: Lesson[]; s: Snapshot; now: Date; due: { done: number; total: number } }) {
  const nowMin = nowMinutes(now);
  const live = today.find((l) => l.timing === "live");
  const upcoming = today.find((l) => l.timing === "upcoming");
  const lesson = live ?? upcoming;
  const body = (() => {
    if (lesson) {
      const action = nextAction(lesson);
      const start = minutesOf(lesson.start);
      const end = minutesOf(lesson.end);
      const inMin = start - nowMin;
      const progress = live && end > start ? Math.min(1, Math.max(0, (nowMin - start) / (end - start))) : 0;
      return (
        <>
          <div className="flex items-center justify-between gap-2">
            <Tag tone={live ? "emerald" : "sky"} icon={<Clock />}>
              {live ? "En cours" : "Prochain cours"}
            </Tag>
            <span className={cn("text-[12px] font-semibold", MUTED)}>
              {live ? `fin à ${frTime(lesson.end)}` : inMin < 60 ? `dans ${inMin} min` : `à ${frTime(lesson.start)}`}
            </span>
          </div>
          <p className={cn("mt-3 text-[20px] font-bold leading-snug", INK)}>{`${lesson.subjectName} · ${lesson.className}`}</p>
          <p className={cn("mt-0.5 text-[15px]", MUTED)}>{meta(lesson)}</p>
          {live ? (
            <div className="mt-3 h-1.5 overflow-hidden rounded-[2px] bg-[#f1f5f9] dark:bg-white/10">
              <div className="h-full" style={{ width: `${progress * 100}%`, background: EMERALD }} />
            </div>
          ) : null}
          <Link
            to={lessonLink(lesson, action?.cahier ?? false)}
            className="mt-4 flex min-h-11 w-full items-center justify-center gap-1.5 rounded-[6px] text-[15px] font-semibold text-white"
            style={{ background: C.teal }}
          >
            {action?.cahier ? <BookOpen className="h-4 w-4" /> : <ListChecks className="h-4 w-4" />}
            {live ? (action?.label ?? "Ouvrir le cours") : "Préparer le cours"}
          </Link>
        </>
      );
    }
    if (today.length > 0) {
      const left = due.total - due.done;
      return (
        <>
          <Tag tone="emerald" icon={<Check />}>
            Journée terminée
          </Tag>
          <p className={cn("mt-3 text-[20px] font-bold", INK)}>{due.done === due.total ? "Tout est fait. Bravo !" : `${left} tâche${left > 1 ? "s" : ""} à terminer`}</p>
          <p className={cn("mt-0.5 text-[15px]", MUTED)}>{`${due.done} sur ${due.total} appels et cahiers remplis aujourd’hui.`}</p>
        </>
      );
    }
    const next = nextLessonDay(s.slots, s.compositions, now);
    return (
      <>
        <Tag tone="sky" icon={<Calendar />}>
          Pas de cours aujourd’hui
        </Tag>
        {next ? (
          <>
            <p className={cn("mt-3 text-[20px] font-bold", INK)}>{`${capitalize(frDate(next.date, "EEEE"))} à ${frTime(next.first.start_time)}`}</p>
            <p className={cn("mt-0.5 text-[15px]", MUTED)}>{`${next.first.matieres?.name ?? ""} · ${next.first.classes?.name ?? ""} — ${next.count} cours ce jour-là`}</p>
          </>
        ) : (
          <p className={cn("mt-3 text-[15px]", MUTED)}>Aucun cours prévu cette semaine.</p>
        )}
      </>
    );
  })();
  return (
    <div className="rounded-[6px] bg-white p-[18px] shadow-[0_6px_12px_rgba(17,94,89,0.25)] dark:bg-[var(--surface)]" {...coachTarget("teacher.now")}>
      {body}
    </div>
  );
}

function JobChip({ label, state, due }: { label: string; state: Job; due: boolean }) {
  const tone = state === "done" ? TONE.emerald : due ? TONE.amber : TONE.slate;
  const suffix = state === "done" ? "" : state === "partial" ? " commencé" : due ? " à faire" : "";
  return (
    <span className={cn("inline-flex items-center gap-[3px] rounded-[6px] px-[7px] py-[3px] text-[11px] font-bold", tone)}>
      {state === "done" ? <Check className="h-2.5 w-2.5" strokeWidth={3} /> : null}
      {label + suffix}
    </span>
  );
}

function LessonRow({ l, now }: { l: Lesson; now: Date }) {
  const action = nextAction(l);
  const complete = action == null && l.timing !== "upcoming";
  const live = l.timing === "live";
  const inMin = minutesOf(l.start) - nowMinutes(now);
  const dot = complete || live ? EMERALD : l.timing === "over" ? AMBER_DOT : null;
  return (
    <div className="flex items-start gap-2.5">
      <div className="min-w-[48px] pt-3.5 text-right tabular-nums">
        <p className={cn("text-[15px] font-bold", live ? "text-[#059669]" : INK)}>{frTime(l.start)}</p>
        <p className={cn("text-[12px]", MUTED)}>{frTime(l.end)}</p>
      </div>
      <span
        className={cn("mt-[18px] h-3 w-3 shrink-0 rounded-full", dot ? "" : "border-2 border-[#cbd5e1] bg-white dark:bg-[var(--surface)]")}
        style={dot ? { background: dot } : undefined}
      />
      <Link
        to={lessonLink(l, action?.cahier)}
        className={cn(
          "block min-w-0 flex-1 space-y-2 rounded-[6px] bg-white p-3.5 dark:bg-[var(--surface)]",
          live ? "border-2 border-[#059669]/60" : "border border-[#cbd5e1]/70 dark:border-[var(--border)]",
          l.timing === "over" && complete && "opacity-75",
        )}
      >
        <div className="flex items-center gap-1.5">
          <span className={cn("truncate text-[15px] font-bold", INK)}>{`${l.subjectName} · ${l.className}`}</span>
          {live ? <LiveBadge /> : null}
        </div>
        <p className={cn("text-[12px]", MUTED)}>{roomAndStudents(l) + (l.timing === "upcoming" && inMin <= 90 ? ` · dans ${inMin} min` : "")}</p>
        <div className="flex flex-wrap gap-1.5">
          <JobChip label="Appel" state={l.appel} due={l.appelDue} />
          <JobChip label="Cahier" state={l.cahier} due={l.cahierDue} />
        </div>
        {action ? (
          <span
            className={cn(
              "inline-flex min-h-[34px] items-center gap-1.5 rounded-[6px] px-3 text-[12px] font-semibold",
              action.primary ? "text-white" : cn("border border-[#cbd5e1] bg-white dark:border-[var(--border)] dark:bg-transparent", INK),
            )}
            style={action.primary ? { background: C.teal } : undefined}
          >
            {action.label} <ArrowRight className="h-3.5 w-3.5" />
          </span>
        ) : (
          <span className={cn("inline-flex min-h-[34px] items-center gap-1.5 rounded-[6px] px-3 text-[12px] font-semibold", TONE.emerald)}>
            <Check className="h-3.5 w-3.5" /> Complet
          </span>
        )}
      </Link>
    </div>
  );
}

function PreviousCard({ previous }: { previous: Lesson[] }) {
  return (
    <Card className="space-y-2.5 p-4" coach="teacher.late">
      <CardHeader
        icon={previous.length === 0 ? <Check /> : <TriangleAlert />}
        tone={previous.length === 0 ? "emerald" : "amber"}
        title="Jours précédents"
        subtitle="Appels et cahiers des 7 derniers jours"
      />
      {previous.length === 0 ? (
        <p className={cn("text-[15px]", MUTED)}>Tout est à jour.</p>
      ) : (
        <ul className="divide-y divide-[#e2e8f0] dark:divide-[var(--border)]">
          {previous.slice(0, 5).map((l) => (
            <li key={l.id}>
              <Link to={lessonLink(l, l.appel === "done")} className="flex min-h-11 items-center gap-2.5 py-2.5">
                <span className={cn("w-[52px] shrink-0 text-[12px] font-semibold", MUTED)}>{shortDay(l.date)}</span>
                <span className="min-w-0 flex-1">
                  <span className={cn("block truncate text-[15px] font-semibold", INK)}>{`${l.subjectName} · ${l.className}`}</span>
                  <span className="block text-[12px] text-[#b45309] dark:text-amber-300">
                    {[l.appel !== "done" ? "appel" : null, l.cahier !== "done" ? "cahier" : null].filter(Boolean).join(" et ") + " à faire"}
                  </span>
                </span>
                <ArrowRight className={cn("h-3.5 w-3.5", MUTED)} />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {previous.length > 5 ? (
        <Link to="/a-faire" className="inline-block min-h-11 py-2 text-[15px] font-semibold text-[#0f766e] dark:text-teal-300">
          {`Voir les ${previous.length}`}
        </Link>
      ) : null}
    </Card>
  );
}

function GradesCard({ s }: { s: Snapshot }) {
  return (
    <Card className="space-y-2.5 p-4" coach="teacher.grades">
      <CardHeader
        icon={<ClipboardList />}
        tone="brand"
        title="Notes à saisir"
        subtitle="Évaluations passées sans toutes les notes"
        trailing={<span className={cn("text-[22px] font-bold tabular-nums", INK)}>{s.ungraded.length}</span>}
      />
      {s.ungraded.slice(0, 3).map((u) => (
        <Link
          key={u.evaluation.id}
          to={go.grades(u.evaluation.class_section_id ?? "", u.evaluation.id)}
          className="flex min-h-11 items-center gap-2.5 rounded-[6px] bg-[#f1f5f9]/70 px-3 py-2.5 dark:bg-white/[0.05]"
        >
          <span className="min-w-0 flex-1">
            <span className={cn("block truncate text-[15px] font-semibold", INK)}>{u.evaluation.title?.trim() || typeLabel(u.evaluation.type)}</span>
            <span className={cn("block text-[12px]", MUTED)}>{`${u.evaluation.classes?.name ?? "Classe"} · ${u.missing} note${u.missing > 1 ? "s" : ""} manquante${u.missing > 1 ? "s" : ""}`}</span>
          </span>
          <ArrowRight className={cn("h-3.5 w-3.5", MUTED)} />
        </Link>
      ))}
      {s.ungraded.length > 3 ? (
        <Link to="/a-faire" className="inline-block min-h-11 py-2 text-[15px] font-semibold text-[#0f766e] dark:text-teal-300">
          Tout voir
        </Link>
      ) : null}
    </Card>
  );
}

function Shortcut({ to, title, icon, badge }: { to: string; title: string; icon: React.ReactNode; badge: number }) {
  return (
    <Link to={to} className={cn(HOME_CARD, "relative block space-y-2 p-3.5 [&>svg]:h-5 [&>svg]:w-5")}>
      <span className="block text-[#0f766e] dark:text-teal-300 [&>svg]:h-5 [&>svg]:w-5">{icon}</span>
      <span className={cn("block text-[15px] font-semibold", INK)}>{title}</span>
      {badge > 0 ? (
        <span className="absolute right-2.5 top-2.5 flex h-5 min-w-5 items-center justify-center rounded-[6px] bg-[#d4372e] px-1.5 text-[11px] font-bold tabular-nums text-white">
          {badge}
        </span>
      ) : null}
    </Link>
  );
}

// ------------------------------------------------------------------ compositions

const COMPO_TEXT = "#92400e";

function CompositionCard({ items, s, now }: { items: { classId: string; session: CompositionSession }[]; s: Snapshot; now: Date }) {
  const tIso = todayIso();
  const nowMin = nowMinutes(now);
  const mySubjects = new Set(s.slots.map((x) => x.matieres?.name).filter(Boolean));
  const shortDate = (iso: string | null) => (iso ? frDate(iso, "d MMMM") : "—");
  return (
    <section className={cn(HOME_CARD, "relative space-y-3 overflow-hidden p-4 pl-5")} {...coachTarget("teacher.compo")}>
      <span className="absolute inset-y-0 left-0 w-1 bg-[#f59e0b]" aria-hidden />
      {items.map((item, index) => {
        const ss = item.session;
        const running = (ss.starts_on ?? "").slice(0, 10) <= tIso;
        const className = s.slots.find((x) => x.class_section_id === item.classId)?.classes?.name ?? "Classe";
        const papers = ss.papers.filter((p) => !running || (p.eval_date ?? "").slice(0, 10) === tIso);
        const shown = running ? papers : papers.slice(0, 3);
        return (
          <div key={ss.id} className={cn("space-y-2", index > 0 && "border-t border-[#e2e8f0] pt-3 dark:border-[var(--border)]")}>
            <p className="text-[11px] font-bold uppercase tracking-[0.5px] dark:text-amber-300" style={{ color: COMPO_TEXT }}>
              {running ? `Compositions en cours · ${className}` : `Compositions à venir · ${className}`}
            </p>
            <p className={cn("text-[17px] font-semibold", INK)}>{ss.title?.trim() || ss.period_label || "Compositions"}</p>
            <p className={cn("text-[12px]", MUTED)}>
              {running
                ? `Vos cours en ${className} sont suspendus jusqu’au ${shortDate(ss.ends_on)}.`
                : `À partir du ${shortDate(ss.starts_on)} : vos cours en ${className} seront suspendus.`}
            </p>
            {running && shown.length === 0 ? <p className={cn("text-[15px]", MUTED)}>Pas d’épreuve aujourd’hui.</p> : null}
            {shown.map((p) => {
              const start = minutesOf(p.start_time);
              const end = minutesOf(p.end_time);
              const isToday = (p.eval_date ?? "").slice(0, 10) === tIso;
              const live = isToday && nowMin >= start && nowMin < end;
              const done = isToday && nowMin >= end;
              const mine = mySubjects.has(p.matieres?.name ?? "");
              return (
                <div key={p.id} className={cn("flex items-center gap-2.5 rounded-[6px] px-2.5 py-2", live ? TONE.emerald : "bg-[#fef3c7]/45 dark:bg-amber-500/10")}>
                  <span className={cn("w-[46px] shrink-0 text-[12px] font-bold tabular-nums", live ? "text-[#059669]" : INK)}>
                    {running ? frTime(p.start_time) : shortDay(p.eval_date ?? "")}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={cn("block truncate text-[15px]", mine ? "font-bold" : "font-semibold", done ? cn(MUTED, "line-through") : INK)}>
                      {p.matieres?.name ?? "Épreuve"}
                    </span>
                    <span className={cn("block text-[12px]", MUTED)}>{`${frTime(p.start_time)} – ${frTime(p.end_time)}${mine ? " · votre matière" : ""}`}</span>
                  </span>
                  {live ? <LiveBadge /> : null}
                </div>
              );
            })}
          </div>
        );
      })}
      <Link to="/mon-emploi-du-temps" className="flex min-h-10 w-full items-center justify-center rounded-[6px] text-[15px] font-semibold text-white" style={{ background: C.teal }}>
        Voir l’emploi du temps
      </Link>
    </section>
  );
}
