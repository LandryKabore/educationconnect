import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle, BarChart3, Bell, BellRing, BookOpen, CalendarCheck, CalendarClock, CalendarDays, Check, CheckCircle2,
  CircleHelp, ClipboardList, Clock, FileSearch, FileText, GraduationCap, ListChecks, MessageSquare, NotebookPen,
  SquarePen, TrendingUp, Users,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import { fetchAnnualAverage } from "@/lib/annualAverage";
import { computeAnnualAverage, formatPassDecision, type AnnualAverageResult } from "@/lib/averages";
import { fetchAttendanceCounts } from "@/lib/scaleApi";
import { getTimeGreeting } from "@/lib/greeting";
import { cn } from "@/lib/utils";
import { useUnreadMessagesCount, EMPTY_UNREAD_INBOX } from "@/hooks/useUnreadMessagesCount";
import { useEdtPendingChanges } from "@/hooks/useStudentTimetableUpdates";
import { coachTarget, useTabTour, type CoachMarkStep } from "@/native/common/CoachMarks";
import {
  BRAND50, C, FasoBand, HOME_CARD, INK, MUTED, Panel, PanelEmpty, SOFT, SUBTLE, TEALT, TealButton,
  alpha, dayOffsetIso, daysUntil, durationText, fmtNumber, frDate, frTime, isoWeekday, minutesOf, nowMinutes,
  subjectBorder, todayIso, WEEKDAYS,
} from "./kit";
import { TourHelpButton } from "@/native/common/CoachMarks";
import { TEAL_GRADIENT } from "@/native/common/theme";
import {
  currentComposition, fetchCahier, fetchCompositionSessions, fetchEnrollment, fetchEvaluations, isCompositionSlot,
  sessionOn, weekWithCompositions, type CompositionPaper, type CompositionSession, type WeekSlot,
} from "./data";

/**
 * Student « Accueil » (iOS StudentHomeView, like the web StudentHome): teal banner with three key
 * figures and the next class, the running composition first, homework for tomorrow, bulletin
 * averages, latest grades, today's classes (compositions replace the lessons), exams,
 * compositions, announcements, messages and quick links.
 */

type HomeworkItem = { id: string; title: string; subject: string | null; due: string | null };
type Grade = { id: string; score: number | null; max_score: number | null; is_absent: boolean | null; period_label: string | null; evaluation_id: string | null; matieres: { name: string } | null };
type Msg = { id: string; subject: string | null; body: string; created_at: string; read_at: string | null; is_announcement: boolean | null; sender: { first_name: string; last_name: string } | null };

const ON20 = (g: Grade) => (g.is_absent ? null : g.score != null && g.max_score && g.max_score > 0 ? (g.score / g.max_score) * 20 : null);
const gradeColor = (v: number | null) => (v == null ? C.subtle : v < 6 ? C.amber : C.teal);
const averageColor = (v: number | null | undefined) => (v == null ? C.subtle : v >= 10 ? C.teal : C.amber);
const formatRoom = (room: string | null | undefined) => {
  const t = room?.trim();
  if (!t) return null;
  return t.toLowerCase().startsWith("salle") ? t : `Salle ${t}`;
};
const timeRange = (s: { start_time: string; end_time: string }) => `${frTime(s.start_time)}–${frTime(s.end_time)}`;
const MONTHS = ["JANV", "FÉVR", "MARS", "AVR", "MAI", "JUIN", "JUIL", "AOÛT", "SEPT", "OCT", "NOV", "DÉC"];
function relativeDay(iso: string): { text: string; urgent: boolean } {
  const days = daysUntil(iso);
  if (days < 0) return { text: "En cours", urgent: false };
  if (days === 0) return { text: "Aujourd’hui", urgent: true };
  if (days === 1) return { text: "Demain", urgent: true };
  return { text: `Dans ${days} j`, urgent: days <= 3 };
}
function relative(iso: string | null | undefined) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const s = Math.round((d.getTime() - Date.now()) / 1000);
  const rtf = new Intl.RelativeTimeFormat("fr", { numeric: "always", style: "short" });
  const a = Math.abs(s);
  if (a < 60) return rtf.format(s, "second");
  if (a < 3600) return rtf.format(Math.round(s / 60), "minute");
  if (a < 86400) return rtf.format(Math.round(s / 3600), "hour");
  if (a < 86400 * 7) return rtf.format(Math.round(s / 86400), "day");
  if (a < 86400 * 30) return rtf.format(Math.round(s / (86400 * 7)), "week");
  return rtf.format(Math.round(s / (86400 * 30)), "month");
}
const snippet = (t: string | null | undefined, max: number) => {
  const x = (t ?? "").replace(/\n/g, " ").trim();
  return x.length > max ? `${x.slice(0, max)}…` : x;
};
function passDecision(a: AnnualAverageResult | undefined) {
  return a && a.annualAverage != null ? formatPassDecision(a) : "—";
}

const BASE_STEPS: CoachMarkStep[] = [
  { id: "home.stats", icon: <BarChart3 />, title: "Tes chiffres clés", message: "Ta moyenne de l’année, ton taux de présence et ce qu’il te reste à préparer. Touche un chiffre pour voir le détail." },
  { id: "home.next", icon: <Clock />, title: "Maintenant", message: "Le cours en cours et le temps qui reste, ou ton prochain cours." },
  { id: "home.tomorrow", icon: <ClipboardList />, title: "Devoirs pour demain", message: "Tes exercices de maison à rendre demain, puis ceux des jours suivants. Le bouton ouvre tous tes exercices." },
  { id: "home.bulletin", icon: <FileText />, title: "Bulletin", message: "Ta moyenne de chaque trimestre et de l’année." },
  { id: "home.today", icon: <CalendarDays />, title: "Aujourd’hui", message: "Tes cours du jour : ceux qui sont finis sont cochés, le cours en cours est en vert." },
  { id: "home.work", icon: <ListChecks />, title: "À préparer", message: "Les examens confirmés et les compositions qui arrivent." },
  { id: "home.help", icon: <CircleHelp />, title: "Revoir ce guide", message: "Touche ce bouton à tout moment pour relancer la visite." },
];
const COMPO_STEP: CoachMarkStep = {
  id: "home.compo",
  icon: <NotebookPen />,
  title: "Compositions",
  message: "Pendant les compositions, tes épreuves du jour s’affichent ici avec l’heure. Ton emploi du temps montre les épreuves à la place des cours.",
};

/** Re-render every minute (TimelineView(.everyMinute)). */
function useMinute() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

export function StudentHomeNative() {
  const { user, profile } = useAuth();
  const sid = user?.id;
  const { data: unread = EMPTY_UNREAD_INBOX } = useUnreadMessagesCount();
  const { pending: edtPending, pendingCount: edtPendingCount, markSeen } = useEdtPendingChanges();
  const now = useMinute();

  const { data, isLoading, refetch } = useQuery({
    queryKey: ["native-eleve", "accueil", sid],
    enabled: !!sid,
    queryFn: async () => {
      const uid = sid!;
      const today = todayIso();
      let failed = false;
      const soft = <T,>(p: Promise<T>, fallback: T) =>
        p.catch(() => {
          failed = true;
          return fallback;
        });
      const enrollment = await soft(fetchEnrollment(uid), null);
      const [gradesRes, counts, inboxRes] = await Promise.all([
        supabase
          .from("notes")
          .select("id, score, max_score, is_absent, period_label, evaluation_id, matieres(name)")
          .eq("student_id", uid)
          .order("created_at", { ascending: false })
          .limit(300),
        soft(fetchAttendanceCounts(uid), null),
        supabase
          .from("messages")
          .select("id, subject, body, created_at, read_at, is_announcement, sender:profils!messages_sender_id_fkey(first_name, last_name)")
          .eq("recipient_id", uid)
          .order("created_at", { ascending: false })
          .limit(80),
      ]);
      if (gradesRes.error || inboxRes.error) failed = true;
      const grades = (gradesRes.data ?? []) as unknown as Grade[];
      const graded = new Set(grades.map((g) => g.evaluation_id).filter(Boolean) as string[]);
      let annual: AnnualAverageResult | undefined;
      let compositions: CompositionSession[] = [];
      let weekSlots: WeekSlot[] = [];
      let upcomingExams: Awaited<ReturnType<typeof fetchEvaluations>> = [];
      let pendingHomework: HomeworkItem[] = [];
      if (enrollment) {
        const classId = enrollment.classId;
        const [a, slots, exams, devoirs, sessions, cahier] = await Promise.all([
          fetchAnnualAverage(uid, classId).catch(() => computeAnnualAverage([])),
          soft(
            Promise.resolve(supabase
              .from("creneaux_edt")
              .select("id, day_of_week, start_time, end_time, room, matieres(name), profils(first_name, last_name)")
              .eq("class_section_id", classId)
              .order("day_of_week")
              .order("start_time")
              .then((r) => (r.data ?? []) as unknown as WeekSlot[])),
            [] as WeekSlot[],
          ),
          soft(fetchEvaluations(classId, "examen", true), []),
          soft(fetchEvaluations(classId, "devoir"), []),
          soft(fetchCompositionSessions(classId), []),
          soft(fetchCahier(classId), []),
        ]);
        annual = a;
        compositions = sessions;
        weekSlots = weekWithCompositions(slots, sessions, 0) as WeekSlot[];
        const day = (e: { eval_date: string | null }) => (e.eval_date ? e.eval_date.slice(0, 10) : null);
        upcomingExams = exams
          .filter((e) => !graded.has(e.id) && (day(e) ? day(e)! >= today : true))
          .sort((x, y) => (day(x) ?? "9999").localeCompare(day(y) ?? "9999"))
          .slice(0, 4);
        const fromDevoirs: HomeworkItem[] = devoirs
          .filter((e) => !graded.has(e.id) && (day(e) ? day(e)! >= today : true))
          .map((e) => ({ id: `dv-${e.id}`, title: e.title?.trim() || e.matieres?.name || "Exercice", subject: e.matieres?.name ?? null, due: day(e) }));
        const fromLessons: HomeworkItem[] = cahier
          .filter((c) => c.homework?.trim() && (c.homework_due?.slice(0, 10) ?? "9999") >= today)
          .map((c) => ({ id: `ch-${c.id}`, title: c.homework ?? "", subject: c.matieres?.name ?? null, due: c.homework_due ? c.homework_due.slice(0, 10) : null }));
        pendingHomework = [...fromDevoirs, ...fromLessons].sort((x, y) => (x.due ?? "9999").localeCompare(y.due ?? "9999"));
      }
      const inbox = (inboxRes.data ?? []) as unknown as Msg[];
      const upcomingCompositions = compositions
        .filter((s) => (s.ends_on ?? "") >= today)
        .sort((x, y) => (x.starts_on ?? "").localeCompare(y.starts_on ?? ""))
        .slice(0, 4);
      return {
        className: enrollment?.className ?? null,
        annual,
        recentGrades: grades.slice(0, 4),
        attendanceRate: counts && counts.total > 0 ? Math.round(((counts.present + counts.late + counts.excused) / counts.total) * 100) : null,
        absencesCount: counts?.absent ?? 0,
        pendingHomework,
        upcomingExams,
        upcomingCompositions,
        compositions,
        weekSlots,
        latestMessages: inbox.filter((m) => !m.is_announcement).slice(0, 3),
        latestAnnouncements: inbox.filter((m) => m.is_announcement).slice(0, 3),
        loadFailed: failed,
      };
    },
  });

  const activeComposition = useMemo(() => (data ? currentComposition(data.compositions) : undefined), [data]);
  const steps = useMemo(() => {
    if (!activeComposition) return BASE_STEPS;
    const s = [...BASE_STEPS];
    s.splice(2, 0, COMPO_STEP);
    return s;
  }, [activeComposition]);
  const tour = useTabTour("accueil-eleve", steps);
  useEffect(() => {
    if (data) tour.autoStartOnce();
  }, [data, tour]);

  if (isLoading || !data) {
    return (
      <div className="space-y-4" aria-busy="true">
        <div className="min-h-[300px] rounded-[8px] bg-[#0f766e]/20" />
        {[0, 1, 2].map((i) => (
          <div key={i} className={cn(HOME_CARD, "min-h-[140px]")} />
        ))}
        <span className="sr-only">Chargement en cours</span>
      </div>
    );
  }

  const firstName = profile?.first_name?.trim() || "";
  const toPrepare = data.pendingHomework.length + data.upcomingExams.length + data.upcomingCompositions.length;
  const nowMin = nowMinutes(now);
  const todayDow = isoWeekday(now);
  const todaySlots = data.weekSlots.filter((s) => s.day_of_week === todayDow).sort((a, b) => minutesOf(a.start_time) - minutesOf(b.start_time));

  // scheduleFocus: current lesson, next one today, else the first lesson of the next school day
  const focus = (() => {
    if (data.weekSlots.length === 0) return null;
    const current = todaySlots.find((s) => minutesOf(s.start_time) <= nowMin && nowMin < minutesOf(s.end_time));
    if (current) return { slot: current, current: true, dayLabel: WEEKDAYS[todayDow], laterDay: false };
    const next = todaySlots.find((s) => minutesOf(s.start_time) > nowMin);
    if (next) return { slot: next, current: false, dayLabel: WEEKDAYS[todayDow], laterDay: false };
    for (let offset = 1; offset <= 7; offset++) {
      const day = ((todayDow - 1 + offset) % 7) + 1;
      const first = data.weekSlots.filter((s) => s.day_of_week === day).sort((a, b) => minutesOf(a.start_time) - minutesOf(b.start_time))[0];
      if (first) return { slot: first, current: false, dayLabel: WEEKDAYS[day], laterDay: true };
    }
    return null;
  })();

  const tomorrow = dayOffsetIso(1);
  const forTomorrow = data.pendingHomework.filter((h) => h.due === tomorrow);
  const later = data.pendingHomework.filter((h) => h.due !== tomorrow);

  return (
    <div className="space-y-4 pb-8">
      {/* ---------------------------------------------------------------- banner */}
      <section className="relative overflow-hidden rounded-[8px] text-white" style={{ background: TEAL_GRADIENT, boxShadow: "0 8px 14px rgba(17,94,89,0.25)" }}>
        <span className="pointer-events-none absolute right-[-90px] top-[-110px] h-[260px] w-[260px] rounded-full bg-white/[0.06]" aria-hidden />
        <span className="pointer-events-none absolute bottom-[-120px] left-[-20px] h-[220px] w-[220px] rounded-full bg-white/[0.04]" aria-hidden />
        <div className="relative space-y-[18px] p-5">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1 space-y-1.5">
              <p className="text-[12px] font-semibold uppercase tracking-[1.4px] text-white/70">{frDate(todayIso(), "EEEE d MMMM")}</p>
              <h1 className="line-clamp-2 text-[28px] font-bold leading-tight tracking-[-0.4px]">
                {getTimeGreeting(now)}
                {firstName ? `, ${firstName}` : ""} 👋
              </h1>
              <p className="flex items-center gap-1.5 text-[15px] font-medium text-white/85">
                <GraduationCap className="h-4 w-4" />
                {data.className ?? "Sans classe"}
              </p>
            </div>
            <TourHelpButton onDark onClick={tour.start} {...coachTarget("home.help")} />
          </div>
          {unread.discussions > 0 || unread.announcements > 0 ? (
            <div className="flex flex-wrap gap-2">
              {unread.discussions > 0 ? (
                <Link to="/messages" className="inline-flex items-center gap-1.5 rounded-[6px] border border-white/20 bg-white/15 px-2.5 py-1.5 text-[12px] font-semibold">
                  <MessageSquare className="h-3.5 w-3.5" />
                  {unread.discussions} message{unread.discussions > 1 ? "s" : ""} non lu{unread.discussions > 1 ? "s" : ""}
                </Link>
              ) : null}
              {unread.announcements > 0 ? (
                <Link to="/annonces" className="inline-flex items-center gap-1.5 rounded-[6px] border px-2.5 py-1.5 text-[12px] font-semibold" style={{ background: alpha("#efac42", 0.25), borderColor: alpha("#efac42", 0.4) }}>
                  <Bell className="h-3.5 w-3.5" />
                  {unread.announcements} annonce{unread.announcements > 1 ? "s" : ""}
                </Link>
              ) : null}
            </div>
          ) : null}
          <div className="flex gap-2" {...coachTarget("home.stats")}>
            <BannerTile
              to="/mon-bulletin"
              label="Moyenne"
              value={data.annual?.annualAverage != null ? fmtNumber(data.annual.annualAverage, 1) : "—"}
              hint={data.annual?.annualAverage != null ? passDecision(data.annual) + (data.annual.complete === false ? " · provisoire" : "") : "Pas de notes"}
            />
            <BannerTile
              to="/mes-presences"
              label="Présence"
              value={data.attendanceRate != null ? `${data.attendanceRate}%` : "—"}
              hint={data.attendanceRate != null ? `${data.absencesCount} absence${data.absencesCount > 1 ? "s" : ""}` : "Aucune saisie"}
            />
            <BannerTile to="/mes-exercices" label="À préparer" value={String(toPrepare)} hint={toPrepare > 0 ? "à venir" : "Rien à rendre"} />
          </div>
          <Link to="/mon-emploi-du-temps" className="block space-y-2 rounded-[6px] border border-white/15 bg-white/10 p-3.5" {...coachTarget("home.next")}>
            {focus ? (
              <>
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-semibold tracking-[0.8px] text-white/70">
                    {focus.current ? "MAINTENANT" : isCompositionSlot(focus.slot) ? "PROCHAINE ÉPREUVE" : "PROCHAIN COURS"}
                    {focus.laterDay ? ` · ${focus.dayLabel.toUpperCase()}` : ""}
                  </span>
                  {focus.current ? <span className="rounded-[3px] px-1.5 py-0.5 text-[11px] font-bold" style={{ background: C.emerald }}>EN COURS</span> : null}
                </div>
                <p className="truncate text-[20px] font-bold">{focus.slot.matieres?.name ?? "Cours"}</p>
                <p className="text-[15px] font-medium text-white/85">{[timeRange(focus.slot), formatRoom(focus.slot.room)].filter(Boolean).join(" · ")}</p>
                {focus.current ? (
                  <>
                    <div className="h-[5px] overflow-hidden rounded-[2px] bg-white/20">
                      <div
                        className="h-full bg-white"
                        style={{ width: `${Math.min(Math.max((nowMin - minutesOf(focus.slot.start_time)) / Math.max(minutesOf(focus.slot.end_time) - minutesOf(focus.slot.start_time), 1), 0), 1) * 100}%` }}
                      />
                    </div>
                    <p className="text-[12px] font-semibold text-white/85">Il reste {durationText(minutesOf(focus.slot.end_time) - nowMin)}</p>
                  </>
                ) : !focus.laterDay ? (
                  <p className="text-[12px] font-semibold text-white/85">Dans {durationText(minutesOf(focus.slot.start_time) - nowMin)}</p>
                ) : null}
              </>
            ) : (
              <>
                <span className="text-[10px] font-semibold tracking-[0.8px] text-white/70">MAINTENANT</span>
                <p className="text-[17px] font-semibold">Pas de cours prévu cette semaine</p>
              </>
            )}
          </Link>
        </div>
        <FasoBand />
      </section>

      {data.loadFailed ? (
        <div className="flex items-start gap-3 rounded-[6px] border p-3.5" style={{ background: alpha(C.amber, 0.08), borderColor: alpha(C.amber, 0.35) }}>
          <AlertTriangle className="h-5 w-5 shrink-0" style={{ color: C.amber }} />
          <div className="space-y-1.5">
            <p className={cn("text-[15px] font-semibold", INK)}>Certaines données n’ont pas pu être chargées.</p>
            <p className={cn("text-[13px]", MUTED)}>Vérifie ta connexion puis réessaie.</p>
            <button type="button" onClick={() => void refetch()} className="min-h-11 text-[15px] font-bold" style={{ color: C.teal }}>
              Réessayer
            </button>
          </div>
        </div>
      ) : null}

      {edtPendingCount > 0 ? (
        <div className={cn(HOME_CARD, "flex items-center gap-3 p-3.5")}>
          <span className={cn("flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[6px]", BRAND50, TEALT)}>
            <CalendarClock className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className={cn("text-[15px] font-semibold", INK)}>Emploi du temps modifié</p>
            <p className={cn("truncate text-[12px]", MUTED)}>
              {edtPendingCount} modification{edtPendingCount > 1 ? "s" : ""}
              {edtPending[0]?.label ? ` · ${edtPending[0].label}` : ""}
            </p>
          </div>
          <Link to="/mon-emploi-du-temps" onClick={() => markSeen()} className="min-h-11 shrink-0 content-center text-[15px] font-bold" style={{ color: C.teal }}>
            Voir
          </Link>
        </div>
      ) : null}

      {activeComposition ? <CompositionCard s={activeComposition} now={now} /> : null}

      <Panel coach="home.tomorrow" icon={<ClipboardList />} title="Mes devoirs pour demain" subtitle="Exercices de maison" actionTitle="Voir les exercices" to="/mes-exercices">
        {data.pendingHomework.length === 0 ? (
          <PanelEmpty text="Aucun exercice à rendre pour le moment." />
        ) : (
          <div className="space-y-3">
            {forTomorrow.length === 0 ? <p className={cn("text-[12px]", MUTED)}>Rien à rendre pour demain.</p> : <HomeworkSection title="Pour demain" items={forTomorrow} tone={C.amber} tomorrow={tomorrow} />}
            {later.length > 0 ? <HomeworkSection title="Plus tard" items={later.slice(0, 3)} tone={C.muted} tomorrow={tomorrow} /> : null}
          </div>
        )}
      </Panel>

      <Panel coach="home.bulletin" icon={<FileText />} title="Bulletin · moyennes" subtitle="Trimestres et moyenne annuelle" actionTitle="Voir mon bulletin" to="/mon-bulletin">
        <div className="grid grid-cols-2 gap-2">
          {["Trimestre 1", "Trimestre 2", "Trimestre 3"].map((label, i) => {
            const tr = data.annual?.trimesters ?? [];
            const v = tr.find((t) => t.periodLabel === label)?.generalAverage ?? tr[i]?.generalAverage ?? null;
            return <AvgTile key={label} label={label} value={v} footer="/ 20" />;
          })}
          <AvgTile label="Année" value={data.annual?.annualAverage ?? null} footer={data.annual?.annualAverage != null ? passDecision(data.annual) : "/ 20"} highlight />
        </div>
      </Panel>

      <Panel icon={<TrendingUp />} title="Dernières notes" subtitle="Tes résultats les plus récents" actionTitle="Voir toutes les notes" to="/mes-notes">
        {data.recentGrades.length === 0 ? (
          <PanelEmpty text="Aucune note disponible pour le moment." />
        ) : (
          <div className="space-y-2">
            {data.recentGrades.map((g) => {
              const v = ON20(g);
              return (
                <div key={g.id} className={cn(SOFT, "flex items-center gap-3 px-3 py-2.5")}>
                  <div className="min-w-0 flex-1">
                    <p className={cn("truncate text-[15px] font-semibold", INK)}>{g.matieres?.name ?? "Matière"}</p>
                    <p className={cn("text-[12px]", MUTED)}>{g.period_label ?? ""}</p>
                  </div>
                  {g.is_absent ? (
                    <span className={cn("text-[15px] font-semibold", MUTED)}>Absent</span>
                  ) : (
                    <span className="shrink-0">
                      <span className="text-[20px] font-bold tabular-nums" style={{ color: gradeColor(v) }}>{v != null ? fmtNumber(v, 1) : "—"}</span>
                      <span className={cn("text-[12px] font-medium", SUBTLE)}> / 20</span>
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Panel>

      <TodayPanel slots={todaySlots} focus={focus} nowMin={nowMin} todayDow={todayDow} />

      <Panel coach="home.work" icon={<FileSearch />} title="Prochains examens" subtitle="Confirmés par l’administration" actionTitle="Voir les examens" to="/mes-devoirs">
        {data.upcomingExams.length === 0 ? (
          <PanelEmpty text="Aucun examen confirmé pour le moment." />
        ) : (
          <div className="space-y-2">
            {data.upcomingExams.map((e) => {
              const time = [e.start_time, e.end_time].filter(Boolean).map((t) => frTime(t)).join("–");
              return <WorkRow key={e.id} title={e.title?.trim() || e.matieres?.name || "Examen"} subject={e.matieres?.name ?? null} day={e.eval_date?.slice(0, 10) ?? null} detail={time || null} />;
            })}
          </div>
        )}
      </Panel>

      <Panel icon={<GraduationCap />} title="Compositions" subtitle="Programme planifié par l’école" actionTitle="Voir le programme" to="/mes-compositions">
        {data.upcomingCompositions.length === 0 ? (
          <PanelEmpty text="Aucune composition programmée pour le moment." />
        ) : (
          <div className="space-y-2">
            {data.upcomingCompositions.map((c) => {
              const range = [c.starts_on, c.ends_on].filter(Boolean).map((d) => frDate(d, "d MMM")).join(" – ");
              return (
                <WorkRow
                  key={c.id}
                  title={c.title?.trim() || "Composition"}
                  subject={[c.period_label, c.papers.length ? `${c.papers.length} épreuve${c.papers.length > 1 ? "s" : ""}` : null].filter(Boolean).join(" · ")}
                  day={c.starts_on?.slice(0, 10) ?? null}
                  detail={range || null}
                />
              );
            })}
          </div>
        )}
      </Panel>

      <Panel icon={<BellRing />} title="Annonces de l’école" subtitle="Infos officielles de l’administration" actionTitle="Voir les annonces" to="/annonces">
        {data.latestAnnouncements.length === 0 ? (
          <PanelEmpty text="Aucune annonce pour le moment." />
        ) : (
          <div className="space-y-2">
            {data.latestAnnouncements.map((m) => (
              <div key={m.id} className={cn(SOFT, "space-y-1 px-3 py-2.5")}>
                <div className="flex items-baseline gap-2">
                  <span className={cn("truncate text-[15px] font-semibold", INK)}>{m.subject?.trim() || "Annonce"}</span>
                  {m.read_at == null ? <span className="h-[7px] w-[7px] shrink-0 rounded-full" style={{ background: C.teal }} /> : null}
                  <span className={cn("ml-auto shrink-0 text-[11px]", MUTED)}>{relative(m.created_at)}</span>
                </div>
                <p className={cn("line-clamp-2 text-[12px]", MUTED)}>{snippet(m.body, 110)}</p>
              </div>
            ))}
          </div>
        )}
      </Panel>

      <Panel icon={<MessageSquare />} title="Messages récents" subtitle="Échanges avec tes professeurs et l’école" actionTitle="Voir tous les messages" to="/messages">
        {data.latestMessages.length === 0 ? (
          <PanelEmpty text="Aucun message pour le moment." />
        ) : (
          <div className="space-y-2">
            {data.latestMessages.map((m) => {
              const unreadRow = m.read_at == null;
              return (
                <div
                  key={m.id}
                  className={cn("space-y-0.5 rounded-[6px] border px-3 py-2.5", unreadRow ? "bg-[#f0fdfa] dark:bg-teal-500/10" : "border-transparent bg-[#f8fafc] dark:bg-white/[0.04]")}
                  style={unreadRow ? { borderColor: alpha(C.teal, 0.2) } : undefined}
                >
                  <div className="flex items-baseline gap-2">
                    <span className={cn("truncate text-[15px] font-semibold", INK)}>
                      {m.sender ? `${m.sender.first_name} ${m.sender.last_name}`.trim() : "Expéditeur"}
                    </span>
                    {unreadRow ? <span className="h-[7px] w-[7px] shrink-0 rounded-full" style={{ background: C.teal }} /> : null}
                    <span className={cn("ml-auto shrink-0 text-[11px]", MUTED)}>{relative(m.created_at)}</span>
                  </div>
                  <p className={cn("truncate text-[12px]", MUTED)}>{snippet(m.body, 70)}</p>
                </div>
              );
            })}
          </div>
        )}
      </Panel>

      <section className={cn(HOME_CARD, "space-y-2.5 p-3.5")}>
        <p className={cn("text-[10px] font-semibold tracking-[0.8px]", MUTED)}>ACCÈS RAPIDE</p>
        <div className="grid grid-cols-2 gap-2">
          {[
            ["Mes notes", "/mes-notes", <BookOpen key="i" />],
            ["Exercices", "/mes-exercices", <SquarePen key="i" />],
            ["Examens", "/mes-devoirs", <ClipboardList key="i" />],
            ["Compositions", "/mes-compositions", <GraduationCap key="i" />],
            ["Présences", "/mes-presences", <CalendarCheck key="i" />],
            ["Mes profs", "/mes-profs", <Users key="i" />],
            ["Mon bulletin", "/mon-bulletin", <FileText key="i" />],
            ["Emploi du temps", "/mon-emploi-du-temps", <CalendarDays key="i" />],
          ].map(([label, to, icon]) => (
            <Link
              key={label as string}
              to={to as string}
              className="flex min-h-11 items-center gap-2 rounded-[6px] border border-[#e2e8f0] bg-white px-3 dark:border-[var(--border)] dark:bg-[var(--surface)]"
            >
              <span className={cn("w-[18px] shrink-0 [&>svg]:h-4 [&>svg]:w-4", TEALT)}>{icon}</span>
              <span className={cn("truncate text-[15px] font-medium", INK)}>{label as string}</span>
            </Link>
          ))}
        </div>
      </section>
      {tour.overlay}
    </div>
  );
}

function BannerTile({ to, label, value, hint }: { to: string; label: string; value: string; hint: string }) {
  return (
    <Link to={to} className="min-w-0 flex-1 rounded-[6px] border border-white/15 bg-white/10 p-3">
      <p className="truncate text-[10px] font-semibold uppercase tracking-[0.8px] text-white/70">{label}</p>
      <p className="mt-1 truncate text-[22px] font-bold tabular-nums leading-tight">{value}</p>
      <p className="mt-1 truncate text-[11px] text-white/80">{hint}</p>
    </Link>
  );
}

function AvgTile({ label, value, footer, highlight = false }: { label: string; value: number | null; footer: string; highlight?: boolean }) {
  return (
    <div
      className={cn("flex flex-col items-center gap-0.5 rounded-[6px] border py-2.5", highlight ? "bg-[#f0fdfa] dark:bg-teal-500/10" : "border-transparent bg-[#f8fafc] dark:bg-white/[0.04]")}
      style={highlight ? { borderColor: alpha(C.teal, 0.2) } : undefined}
    >
      <span className={cn("text-[11px] font-semibold uppercase tracking-[0.5px]", highlight ? TEALT : MUTED)}>{label}</span>
      <span className="text-[20px] font-bold tabular-nums" style={{ color: averageColor(value) }}>{value != null ? fmtNumber(value, 1) : "—"}</span>
      <span className={cn("truncate text-[11px]", highlight ? "text-[#0f766e]/80 dark:text-teal-300/80" : SUBTLE)}>{footer}</span>
    </div>
  );
}

function HomeworkSection({ title, items, tone, tomorrow }: { title: string; items: HomeworkItem[]; tone: string; tomorrow: string }) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1.5">
        <span className={cn("text-[12px] font-semibold", INK)}>{title}</span>
        <span className="rounded-[4px] px-1.5 text-[11px] font-semibold" style={{ color: tone, background: alpha(tone, 0.12) }}>{items.length}</span>
      </div>
      {items.map((item) => (
        <div key={item.id} className={cn(SOFT, "space-y-0.5 px-3 py-[9px]")}>
          <p className={cn("text-[15px] font-semibold", INK)}>{item.subject ?? "Matière"}</p>
          <p className={cn("line-clamp-2 text-[12px]", MUTED)}>{item.title}</p>
          {item.due && item.due !== tomorrow ? <p className={cn("text-[11px]", SUBTLE)}>Pour le {frDate(item.due, "EEEE d MMMM")}</p> : null}
        </div>
      ))}
    </div>
  );
}

function WorkRow({ title, subject, day, detail }: { title: string; subject: string | null; day: string | null; detail: string | null }) {
  const rel = day ? relativeDay(day) : null;
  const d = day ? new Date(`${day}T12:00:00`) : null;
  return (
    <div className={cn(SOFT, "flex items-center gap-3 p-2.5")}>
      <div className={cn("flex h-[42px] w-[42px] shrink-0 flex-col items-center justify-center rounded-[6px]", BRAND50)}>
        <span className={cn("text-[17px] font-bold tabular-nums leading-none", TEALT)}>{d ? d.getDate() : "—"}</span>
        <span className="text-[9px] font-bold text-[#0f766e]/80 dark:text-teal-300/80">{d ? MONTHS[d.getMonth()] : ""}</span>
      </div>
      <div className="min-w-0 flex-1">
        <p className={cn("truncate text-[15px] font-semibold", INK)}>{title}</p>
        <p className={cn("truncate text-[12px]", MUTED)}>{[subject, detail].filter((x) => x && x.trim()).join(" · ")}</p>
      </div>
      {rel ? (
        <span className="shrink-0 rounded-[4px] px-1.5 py-[3px] text-[11px] font-bold" style={{ color: rel.urgent ? C.amber : C.muted, background: alpha(rel.urgent ? C.amber : C.muted, 0.12) }}>
          {rel.text}
        </span>
      ) : null}
    </div>
  );
}

type Focus = { slot: WeekSlot; current: boolean; dayLabel: string; laterDay: boolean } | null;

function TodayPanel({ slots, focus, nowMin, todayDow }: { slots: WeekSlot[]; focus: Focus; nowMin: number; todayDow: number }) {
  const subtitle = focus?.current
    ? "Cours en cours mis en avant"
    : focus?.laterDay
      ? slots.length === 0
        ? `Pas de cours aujourd’hui · prochain : ${focus.dayLabel}`
        : `Cours du jour terminés · prochain : ${focus.dayLabel}`
      : focus
        ? "Prochain cours mis en avant"
        : "Tes cours du jour";
  return (
    <Panel coach="home.today" icon={<CalendarDays />} title={`Aujourd’hui · ${WEEKDAYS[todayDow]}`} subtitle={subtitle} actionTitle="Emploi du temps" to="/mon-emploi-du-temps">
      {slots.length === 0 && !focus ? (
        <PanelEmpty text="Pas de cours prévu cette semaine." />
      ) : slots.length === 0 && focus ? (
        <div className="space-y-2">
          <p className={cn("text-[12px] font-medium", MUTED)}>Aucun cours aujourd’hui — voici le prochain.</p>
          <div className={cn(SOFT, "p-3")}>
            <p className={cn("text-[15px] font-semibold", INK)}>{focus.slot.matieres?.name ?? "Cours"}</p>
            <p className={cn("text-[12px]", MUTED)}>{focus.dayLabel} · {timeRange(focus.slot)}</p>
          </div>
        </div>
      ) : (
        <div>
          {slots.map((s, index) => {
            const start = minutesOf(s.start_time);
            const end = minutesOf(s.end_time);
            const done = end <= nowMin;
            const current = start <= nowMin && nowMin < end;
            const last = index === slots.length - 1;
            return (
              <div key={s.id} className="flex items-start gap-3.5">
                <div className="relative flex w-6 shrink-0 justify-center self-stretch">
                  {!last ? <span className="absolute bottom-0 top-6 w-0.5" style={{ background: done ? alpha(C.emerald, 0.3) : C.border }} /> : null}
                  {done ? (
                    <span className="relative flex h-6 w-6 items-center justify-center rounded-full" style={{ background: alpha(C.emerald, 0.15), color: C.emerald }}>
                      <Check className="h-3 w-3" strokeWidth={3} />
                    </span>
                  ) : current ? (
                    <span className="relative flex h-6 w-6 items-center justify-center rounded-full" style={{ background: C.emerald }}>
                      <span className="h-2 w-2 rounded-full bg-white" />
                    </span>
                  ) : (
                    <span className="relative h-6 w-6 rounded-full border-2 bg-white dark:bg-[var(--surface)]" style={{ borderColor: C.borderStrong }} />
                  )}
                </div>
                <div className={cn("flex min-w-0 flex-1 items-start", !last && "pb-[18px]")}>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-1.5">
                      <span className={cn("truncate text-[15px] font-semibold", done ? SUBTLE : INK)}>{s.matieres?.name ?? "Cours"}</span>
                      {current ? <span className="rounded-[3px] px-[5px] py-0.5 text-[9px] font-bold text-white" style={{ background: C.emerald }}>EN COURS</span> : null}
                    </div>
                    {formatRoom(s.room) ? <p className={cn("text-[12px]", done ? SUBTLE : MUTED)}>{formatRoom(s.room)}</p> : null}
                  </div>
                  <span className={cn("shrink-0 text-[12px] font-semibold tabular-nums", done ? SUBTLE : "text-[#0f172a]/75 dark:text-slate-300")}>{timeRange(s)}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Panel>
  );
}

/** Main widget while a composition runs (or starts within a week). */
function CompositionCard({ s, now }: { s: CompositionSession; now: Date }) {
  const today = todayIso();
  const nowMin = nowMinutes(now);
  const running = !!sessionOn(today, [s]);
  const start = (s.starts_on ?? "").slice(0, 10);
  const daysLeft = daysUntil(start);
  const dated = s.papers.filter((p) => p.eval_date).sort((a, b) => `${a.eval_date}${a.start_time ?? ""}`.localeCompare(`${b.eval_date}${b.start_time ?? ""}`));
  const todays = dated.filter((p) => p.eval_date!.slice(0, 10) === today);
  const later = dated.filter((p) => p.eval_date!.slice(0, 10) > today);
  const range = [s.starts_on, s.ends_on].filter(Boolean).map((d) => frDate(d, "d MMM")).join(" – ");
  const coming = running ? later.slice(0, 3) : dated.slice(0, 4);
  return (
    <section className={cn(HOME_CARD, "relative space-y-3 overflow-hidden p-4")} {...coachTarget("home.compo")}>
      <span className="absolute inset-y-0 left-0 w-1" style={{ background: C.amber }} aria-hidden />
      <div className="flex items-start gap-2.5">
        <span className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[6px]" style={{ background: C.compoBg, color: C.amber }}>
          <NotebookPen className="h-4 w-4" />
        </span>
        <div className="min-w-0 space-y-0.5">
          <p className="text-[11px] font-bold tracking-[0.5px]" style={{ color: C.compoText }}>
            {running ? "COMPOSITIONS EN COURS" : daysLeft <= 1 ? "COMPOSITIONS DEMAIN" : `COMPOSITIONS DANS ${daysLeft} JOURS`}
          </p>
          <p className={cn("text-[17px] font-semibold", INK)}>{s.title?.trim() || s.period_label || "Compositions"}</p>
          {range ? <p className={cn("text-[12px]", MUTED)}>{range} · {s.papers.length} épreuve{s.papers.length > 1 ? "s" : ""}</p> : null}
        </div>
      </div>
      {running ? (
        <>
          <p className={cn("text-[11px] font-bold tracking-[0.5px]", MUTED)}>AUJOURD’HUI</p>
          {todays.length === 0 ? (
            <p className={cn("text-[15px]", MUTED)}>Pas d’épreuve aujourd’hui. Révise les prochaines.</p>
          ) : (
            <PaperList papers={todays} nowMin={nowMin} isToday />
          )}
        </>
      ) : null}
      {coming.length > 0 ? (
        <>
          <p className={cn("text-[11px] font-bold tracking-[0.5px]", MUTED)}>{running ? "PROCHAINES ÉPREUVES" : "PREMIÈRES ÉPREUVES"}</p>
          <PaperList papers={coming} nowMin={nowMin} isToday={false} />
        </>
      ) : null}
      <TealButton to="/mes-compositions">Voir le programme complet</TealButton>
    </section>
  );
}

function PaperList({ papers, nowMin, isToday }: { papers: CompositionPaper[]; nowMin: number; isToday: boolean }) {
  return (
    <div className="overflow-hidden rounded-[6px] border border-[#e2e8f0] dark:border-[var(--border)]">
      {papers.map((p, i) => {
        const start = p.start_time ? minutesOf(p.start_time) : 0;
        const end = p.end_time ? minutesOf(p.end_time) : 0;
        const live = isToday && start <= nowMin && nowMin < end;
        const done = isToday && end > 0 && nowMin >= end;
        return (
          <div key={p.id} className={cn("flex items-center gap-2.5 px-3 py-2.5", i > 0 && "border-t border-[#e2e8f0] dark:border-[var(--border)]")} style={live ? { background: alpha(C.emerald, 0.07) } : undefined}>
            <div className="w-12 shrink-0">
              <p className={cn("text-[15px] font-bold tabular-nums", done ? SUBTLE : INK)}>{frTime(p.start_time) || "—"}</p>
              {p.end_time ? <p className={cn("text-[11px] tabular-nums", SUBTLE)}>{frTime(p.end_time)}</p> : null}
            </div>
            <span className="w-[3px] self-stretch" style={{ background: live ? C.emerald : done ? C.border : subjectBorder(p.matieres?.name) }} />
            <div className="min-w-0 flex-1">
              <p className={cn("text-[15px] font-semibold", done ? cn(MUTED, "line-through") : INK)}>{p.matieres?.name ?? "Épreuve"}</p>
              {!isToday && p.eval_date ? (
                <p className={cn("text-[12px]", MUTED)}>{frDate(p.eval_date, "EEEE d MMMM")}</p>
              ) : live ? (
                <p className="text-[12px]" style={{ color: C.emerald }}>Il reste {durationText(end - nowMin)}</p>
              ) : !done && start > nowMin ? (
                <p className={cn("text-[12px]", MUTED)}>Dans {durationText(start - nowMin)}</p>
              ) : null}
            </div>
            {live ? (
              <span className="rounded-[3px] px-[7px] py-[3px] text-[11px] font-bold text-white" style={{ background: C.emerald }}>EN COURS</span>
            ) : done ? (
              <CheckCircle2 className="h-5 w-5 shrink-0" style={{ color: C.subtle }} />
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
