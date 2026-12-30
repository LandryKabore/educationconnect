import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { addDays, format } from "date-fns";
import { fr } from "date-fns/locale";
import {
  BookMarked,
  CalendarDays,
  Check,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  FileText,
  GraduationCap,
  ListChecks,
  Megaphone,
  MessageSquare,
  Settings,
  UserPlus,
  type LucideIcon,
  PlayCircle,
} from "lucide-react";
import { relativeFr, snippet } from "@/lib/portalHomeFormat";
import { formatDateSafe } from "@/lib/dateFr";
import { fetchDeparturesSummary, fetchSchoolHomeStats } from "@/lib/scaleApi";
import { Button, EmptyState } from "@/components/ui";
import { useAuth } from "@/contexts/AuthContext";
import { usePageTour } from "@/components/tour/TourProvider";
import { usePendingExamsCount } from "@/hooks/usePendingExamsCount";
import { useSchoolSetupProgress } from "@/hooks/useSchoolSetupProgress";
import { useStudentsWithoutClassCount } from "@/hooks/useStudentsWithoutClassCount";
import { useUnreadMessagesCount, EMPTY_UNREAD_INBOX } from "@/hooks/useUnreadMessagesCount";
import { useAttendancePeriods } from "@/hooks/useAttendancePeriods";
import { supabase } from "@/lib/supabase";
import { cn, fullName } from "@/lib/utils";
import { getTimeGreeting } from "@/lib/greeting";
import { PresenceToday } from "@/components/ecole/PresenceToday";

function dbDayOfWeek(date = new Date()) {
  const js = date.getDay();
  return js === 0 ? 7 : js;
}

type WeekItem = {
  id: string;
  type: "examen" | "composition";
  title: string;
  eval_date: string;
  start_time: string | null;
  admin_confirmed: boolean;
  classes: { name: string } | null;
  matieres: { name: string } | null;
};
type Msg = {
  id: string;
  subject: string | null;
  body: string;
  created_at: string;
  read_at: string | null;
  is_announcement: boolean;
  sender: { first_name: string; last_name: string } | null;
};

type Todo = { key: string; to: string; icon: LucideIcon; text: string; hint?: string; action: string; tone: "red" | "amber" | "sky" };

/**
 * Aujourd'hui — the administration's morning page: what to do now (most urgent first),
 * today's roll calls and repeated absences, the week's devoirs and compositions, messages,
 * and shortcuts to the daily actions.
 */
export default function EcoleOverview() {
  const { schoolId, schools, user } = useAuth();
  const tour = usePageTour();
  const navigate = useNavigate();
  const school = schools.find((s) => s.id === schoolId);
  const { data: unread = EMPTY_UNREAD_INBOX } = useUnreadMessagesCount();
  const { data: sansClasse = 0 } = useStudentsWithoutClassCount();
  const { data: pendingExams = 0 } = usePendingExamsCount();
  const setup = useSchoolSetupProgress();
  const trimester = useAttendancePeriods().find((p) => p.key === "trimester");

  const { data: departures } = useQuery({
    queryKey: ["departs", schoolId],
    enabled: !!schoolId,
    queryFn: () => fetchDeparturesSummary(schoolId!),
  });

  const now = new Date();
  const today = format(now, "yyyy-MM-dd");
  const weekEnd = format(addDays(now, 6), "yyyy-MM-dd");

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["ecole-home", "v5", schoolId, user?.id, today],
    enabled: !!schoolId && !!user?.id,
    queryFn: async () => {
      const sid = schoolId!;
      const [students, teachers, yearRes, stats, week, msgs] = await Promise.all([
        supabase.from("roles_utilisateurs").select("id", { count: "exact", head: true }).eq("school_id", sid).eq("role", "student").eq("active", true),
        supabase.from("roles_utilisateurs").select("id", { count: "exact", head: true }).eq("school_id", sid).eq("role", "teacher").eq("active", true),
        supabase.from("annees_scolaires").select("id, label, end_date").eq("school_id", sid).eq("is_current", true).maybeSingle(),
        fetchSchoolHomeStats(sid, today, dbDayOfWeek(now)),
        supabase
          .from("evaluations")
          .select("id, type, title, eval_date, start_time, admin_confirmed, classes!inner(name, school_id), matieres(name)")
          .eq("classes.school_id", sid)
          .in("type", ["examen", "composition"])
          .gte("eval_date", today)
          .lte("eval_date", weekEnd)
          .order("eval_date")
          .order("start_time")
          .limit(200),
        supabase
          .from("messages")
          .select("id, subject, body, created_at, read_at, is_announcement, sender:profils!messages_sender_id_fkey(first_name, last_name)")
          .eq("recipient_id", user!.id)
          .order("created_at", { ascending: false })
          .limit(6),
      ]);
      const year = yearRes.data as { id: string; label: string; end_date: string | null } | null;
      // this year's classes, each with its number of timetable slots (counted by the database)
      const { data: classRows } = year
        ? await supabase.from("classes").select("id, creneaux_edt(count)").eq("school_id", sid).eq("academic_year_id", year.id)
        : { data: [] };
      const yearClasses = (classRows ?? []) as unknown as { id: string; creneaux_edt: { count: number }[] }[];
      const classes = yearClasses.length;
      const classesWithoutEdt = yearClasses.filter((c) => !(c.creneaux_edt?.[0]?.count ?? 0)).length;
      return {
        students: students.count ?? 0,
        teachers: teachers.count ?? 0,
        classes,
        yearLabel: year?.label ?? null,
        yearEnd: year?.end_date?.slice(0, 10) ?? null,
        absent: stats.absent,
        late: stats.late,
        classesWithoutEdt,
        week: (week.data ?? []) as unknown as WeekItem[],
        messages: (msgs.data ?? []) as unknown as Msg[],
      };
    },
  });

  if (!schoolId) return <EmptyState message="Aucune école associée à votre compte." />;
  if (isLoading) return <p className="text-slate-500">Chargement…</p>;
  if (isError || !data) {
    return (
      <div className="space-y-3">
        <p className="text-slate-500">Impossible de charger la page{error instanceof Error ? ` : ${error.message}` : "."}</p>
        <Button type="button" size="sm" onClick={() => void refetch()}>
          Réessayer
        </Button>
      </div>
    );
  }

  const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n > 1 ? many : one}`;
  const setupLeft = setup.steps.filter((x) => x.status === "todo").length;
  const setupDone = setup.progress?.doneRequired ?? 0;
  const setupTotal = setup.progress?.totalRequired ?? 0;

  // most urgent first
  // the current year is over (its end date has passed): the next one has to be created
  const yearOver = !!data.yearEnd && data.yearEnd < today;
  const endYear = data.yearEnd ? Number(data.yearEnd.slice(0, 4)) : 0;
  const nextYearLabel = endYear ? `${endYear}-${endYear + 1}` : "la nouvelle année";
  const todo = [
    yearOver
      ? { key: "annee", to: "/annees/rentree", icon: CalendarDays, text: `L’année ${data.yearLabel ?? ""} est terminée`.replace("  ", " "), hint: `Préparez la rentrée ${nextYearLabel} : mêmes classes, passage des élèves en une fois`, action: "Préparer", tone: "red" }
      : null,
    pendingExams > 0
      ? { key: "exams", to: "/devoirs-ecole", icon: FileText, text: `${plural(pendingExams, "examen")} à confirmer`, hint: "Les élèves ne les voient qu’une fois confirmés", action: "Confirmer", tone: "red" }
      : null,
    sansClasse > 0
      ? { key: "sans-classe", to: "/eleves?classe=__none__", icon: GraduationCap, text: `${plural(sansClasse, "élève")} sans classe`, hint: "Ils n’ont ni notes ni bulletin", action: "Placer", tone: "red" }
      : null,
    unread.discussions > 0
      ? { key: "messages", to: "/messages", icon: MessageSquare, text: `${plural(unread.discussions, "message")} non lu${unread.discussions > 1 ? "s" : ""}`, action: "Lire", tone: "amber" }
      : null,
    data.absent > 0
      ? { key: "absences", to: "/presences-ecole", icon: ClipboardCheck, text: `${plural(data.absent, "absence")} aujourd’hui`, hint: data.late ? `et ${plural(data.late, "retard")}` : undefined, action: "Voir", tone: "amber" }
      : null,
    data.classesWithoutEdt > 0
      ? { key: "edt", to: "/emplois-du-temps", icon: CalendarDays, text: `${plural(data.classesWithoutEdt, "classe")} sans emploi du temps`, hint: "Copiez l’emploi du temps d’une classe prête", action: "Compléter", tone: "sky" }
      : null,
  ].filter(Boolean) as Todo[];

  // the week, day by day
  const days = new Map<string, WeekItem[]>();
  for (const w of data.week) days.set(w.eval_date, [...(days.get(w.eval_date) ?? []), w]);
  const unreadMsgs = data.messages.filter((m) => !m.read_at);
  const shownMsgs = (unreadMsgs.length ? unreadMsgs : data.messages).slice(0, 4);
  const departed = departures?.total ?? 0;

  return (
    <div className="space-y-5">
      {/* banner */}
      <section data-tour="home-banner" className="relative overflow-hidden rounded-md bg-gradient-to-br from-slate-950 via-emerald-950 to-brand-900 text-white shadow-lg shadow-slate-900/30">
        <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-white/[0.06]" />
        <div className="relative flex flex-col gap-5 p-6 lg:flex-row lg:items-end lg:justify-between lg:p-7">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-white/70">
                {[formatDateSafe(today, "EEEE d MMMM", { locale: fr }), trimester?.label, data.yearLabel].filter(Boolean).join(" · ")}
              </p>
              {tour.available ? (
                <button
                  type="button"
                  onClick={tour.start}
                  className="inline-flex items-center gap-1 rounded-md bg-white/10 px-2 py-0.5 text-xs font-medium text-white/90 ring-1 ring-white/20 hover:bg-white/20"
                >
                  <PlayCircle className="h-3.5 w-3.5" />
                  Visite guidée
                </button>
              ) : null}
            </div>
            <h1 className="mt-2 line-clamp-2 text-3xl font-bold leading-tight tracking-tight">{school?.name ?? "Mon école"}</h1>
            <p className="mt-1.5 text-sm text-white/80">{getTimeGreeting()} · Administration</p>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:w-[34rem]">
            <BannerStat to="/eleves" label="Élèves" value={data.students} hint={departed ? `${departed} sorti${departed > 1 ? "s" : ""}` : "inscrits"} />
            <BannerStat to="/enseignants" label="Enseignants" value={data.teachers} hint="actifs" />
            <BannerStat to="/classes" label="Classes" value={data.classes} hint="cette année" />
            <BannerStat to="/presences-ecole" label="Absents" value={data.absent} hint={data.late ? `${plural(data.late, "retard")}` : "aujourd’hui"} />
          </div>
        </div>
        <div className="flex h-1" aria-hidden>
          <span className="flex-1 bg-faso-red" />
          <span className="flex-1 bg-faso-yellow" />
          <span className="flex-1 bg-faso-green" />
        </div>
      </section>

      {/* to do */}
      <section data-tour="home-todo" className="rounded-md border border-slate-200 bg-white dark:border-[var(--border)] dark:bg-[var(--surface)]">
        <header className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 dark:border-[var(--border)]">
          <h2 className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-50">
            <ListChecks className="h-5 w-5 text-brand-700" /> À faire
          </h2>
          <span className={cn("text-sm font-semibold", todo.length || setupLeft ? "text-amber-700" : "text-emerald-700")}>
            {todo.length ? `${todo.length} point${todo.length > 1 ? "s" : ""}` : "Tout est à jour"}
          </span>
        </header>

        {setupLeft > 0 && setup.nextStep ? (
          <Link to="/ecole/configuration" className="flex items-center gap-4 border-b border-slate-100 bg-brand-50/60 px-4 py-3 hover:bg-brand-50 dark:border-[var(--border)] dark:bg-emerald-950/30">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                Mise en route · {setupDone}/{setupTotal} étapes
                <span className="font-normal text-slate-600 dark:text-slate-300"> · prochaine : {setup.nextStep.title}</span>
              </p>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white dark:bg-slate-800">
                <div className="h-full rounded-full bg-brand-600" style={{ width: `${setup.progress?.percent ?? 0}%` }} />
              </div>
            </div>
            {tour.guideAvailable ? (
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  const id = setup.nextStep!.id;
                  tour.startGuide(id === "programmes" ? "matieres" : id);
                }}
                className="hidden shrink-0 items-center gap-1 rounded-md border border-brand-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-brand-800 hover:bg-brand-50 sm:inline-flex dark:bg-transparent dark:text-brand-200"
              >
                <PlayCircle className="h-3.5 w-3.5" />
                Montrer comment
              </button>
            ) : null}
            <span className="shrink-0 rounded-md bg-brand-700 px-3 py-1.5 text-xs font-semibold text-white">Continuer</span>
          </Link>
        ) : null}

        {todo.length === 0 ? (
          <p className="flex items-center gap-2 px-4 py-4 text-sm font-semibold text-emerald-700">
            <Check className="h-4 w-4" /> Rien en attente : pas de devoir à confirmer, d’élève sans classe ni de message non lu.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-[var(--border)]">
            {todo.map((t) => (
              <li key={t.key}>
                <Link to={t.to} className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-900/40">
                  <span
                    className={cn(
                      "flex h-9 w-9 shrink-0 items-center justify-center rounded-md",
                      t.tone === "red" && "bg-rose-100 text-rose-700",
                      t.tone === "amber" && "bg-amber-100 text-amber-800",
                      t.tone === "sky" && "bg-sky-100 text-sky-800",
                    )}
                  >
                    <t.icon className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-slate-900 dark:text-slate-50">{t.text}</span>
                    {t.hint ? <span className="block truncate text-xs text-slate-500">{t.hint}</span> : null}
                  </span>
                  <span className="shrink-0 rounded-md bg-brand-700 px-3 py-1.5 text-xs font-semibold text-white">{t.action}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* today's roll calls and repeated absences */}
      <PresenceToday schoolId={schoolId} onShowAbsences={(id) => navigate(`/presences-ecole?eleve=${id}&statut=absent`)} />

      <section data-tour="home-week" className="grid gap-4 lg:grid-cols-5">
        {/* the week */}
        <div className="rounded-md border border-slate-200 bg-white lg:col-span-3 dark:border-[var(--border)] dark:bg-[var(--surface)]">
          <header className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 dark:border-[var(--border)]">
            <h2 className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-50">
              <CalendarDays className="h-5 w-5 text-brand-700" /> Cette semaine
            </h2>
            <span className="text-xs text-slate-500">devoirs et compositions des 7 prochains jours</span>
          </header>
          {days.size === 0 ? (
            <p className="px-4 py-4 text-sm text-slate-500">Aucun devoir ni composition prévu dans les 7 prochains jours.</p>
          ) : (
            <div className="max-h-96 divide-y divide-slate-100 overflow-y-auto dark:divide-[var(--border)]">
              {[...days].map(([day, list]) => (
                <div key={day} className="px-4 py-2.5">
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    {day === today ? "Aujourd’hui" : formatDateSafe(day, "EEEE d MMMM", { locale: fr })}
                    <span className="ml-1.5 font-normal normal-case">· {list.length}</span>
                  </p>
                  <ul className="space-y-1">
                    {list.slice(0, 8).map((w) => (
                      <li key={w.id} className="flex items-center gap-2 text-sm">
                        <span className="w-11 shrink-0 tabular-nums text-slate-500">{w.start_time ? w.start_time.slice(0, 5) : "—"}</span>
                        <span className="min-w-0 flex-1 truncate">
                          <span className="font-semibold text-slate-900 dark:text-slate-50">{w.classes?.name}</span>
                          <span className="text-slate-600 dark:text-slate-300"> · {w.matieres?.name ?? w.title}</span>
                        </span>
                        {w.type === "composition" ? (
                          <span className="shrink-0 rounded bg-violet-100 px-1.5 text-[11px] font-semibold text-violet-800">Composition</span>
                        ) : !w.admin_confirmed ? (
                          <Link to="/devoirs-ecole" className="shrink-0 rounded bg-amber-100 px-1.5 text-[11px] font-semibold text-amber-900 hover:underline">
                            À confirmer
                          </Link>
                        ) : null}
                      </li>
                    ))}
                    {list.length > 8 ? <li className="text-xs text-slate-500">et {list.length - 8} autres</li> : null}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* messages */}
        <div className="rounded-md border border-slate-200 bg-white lg:col-span-2 dark:border-[var(--border)] dark:bg-[var(--surface)]">
          <header className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 dark:border-[var(--border)]">
            <h2 className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-50">
              <MessageSquare className="h-5 w-5 text-brand-700" /> {unreadMsgs.length ? "Non lus" : "Messages récents"}
            </h2>
            <Link to="/messages" className="text-xs font-semibold text-brand-700 hover:underline">
              Tout voir
            </Link>
          </header>
          {shownMsgs.length === 0 ? (
            <p className="px-4 py-4 text-sm text-slate-500">Aucun message.</p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-[var(--border)]">
              {shownMsgs.map((m) => (
                <li key={m.id}>
                  <Link to={m.is_announcement ? "/annonces" : "/messages"} className="block px-4 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-900/40">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-50">
                        {!m.read_at ? <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-brand-600 align-middle" /> : null}
                        {m.is_announcement ? "Annonce" : m.sender ? fullName(m.sender.first_name, m.sender.last_name) : "Message"}
                      </span>
                      <span className="shrink-0 text-[11px] text-slate-400">{relativeFr(m.created_at)}</span>
                    </span>
                    <span className="block truncate text-xs text-slate-600 dark:text-slate-300">{m.subject?.trim() || snippet(m.body, 70)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* shortcuts */}
      <section data-tour="home-shortcuts" className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { to: "/annonces", icon: Megaphone, label: "Nouvelle annonce" },
          { to: "/eleves", icon: UserPlus, label: "Inscrire un élève" },
          { to: "/presences-ecole", icon: ClipboardCheck, label: "Présences" },
          { to: "/suivi-notes", icon: ClipboardList, label: "Suivi des notes" },
          { to: "/bulletins", icon: BookMarked, label: "Bulletins" },
          { to: "/ecole/parametres", icon: Settings, label: "Paramètres" },
        ].map((q) => (
          <Link
            key={q.to}
            to={q.to}
            className="group flex items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-800 hover:border-brand-300 hover:text-brand-800 dark:border-[var(--border)] dark:bg-[var(--surface)] dark:text-slate-100"
          >
            <q.icon className="h-4 w-4 shrink-0 text-brand-700" />
            <span className="min-w-0 flex-1 truncate">{q.label}</span>
            <ChevronRight className="h-4 w-4 shrink-0 text-slate-300 group-hover:text-brand-700" />
          </Link>
        ))}
      </section>
    </div>
  );
}

function BannerStat({ label, value, hint, to }: { label: string; value: number; hint: string; to: string }) {
  return (
    <Link to={to} className="block rounded-md bg-white/10 px-3 py-2.5 ring-1 ring-white/15 transition hover:bg-white/15">
      <p className="truncate text-[11px] font-semibold uppercase tracking-wider text-white/70">{label}</p>
      <p className="mt-0.5 text-2xl font-bold tabular-nums text-white">{value}</p>
      <p className="truncate text-xs text-white/75">{hint}</p>
    </Link>
  );
}
