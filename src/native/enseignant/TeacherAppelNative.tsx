import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { BarChart3, Calendar, CalendarDays, ChevronLeft, ChevronRight, CircleCheck, CircleHelp, Clock, ListChecks, TriangleAlert, Users } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { coachTarget, useTabTour, type CoachMarkStep } from "@/native/common/CoachMarks";
import { usePushFocus } from "@/native/common/push";
import { HOME_CARD, INK, MUTED, IosBanner, capitalize, frDate, frTime, isoWeekday, minutesOf, nowMinutes, parseDay, todayIso } from "@/native/eleve/kit";
import { buildLessons, compositionOf, fetchAssignments, groupAssignments, lateLessons, shiftDay } from "./data";
import { useNow, useTeacherSnapshot } from "./hooks";
import { shortDay } from "./TeacherHomeNative";
import { AMBER_DOT, EMERALD, ErrorText, Spinner, TONE, Tile, go } from "./ui";

/** Android « Appel » = iOS TeacherAppelView: one roll call per lesson of the chosen day, late ones, other class. */
const STEPS: CoachMarkStep[] = [
  { id: "appel.stats", icon: <BarChart3 />, title: "La journée", message: "Vos cours du jour, les appels déjà faits et ceux qui restent à faire." },
  { id: "appel.day", icon: <Calendar />, title: "Jour de l’appel", message: "Changez de jour avec les flèches, ou touchez la date pour en choisir une autre." },
  { id: "appel.lessons", icon: <ListChecks />, title: "Un appel par cours", message: "Chaque cours de votre emploi du temps, avec le nombre de présents, d’absents et de retards. Touchez « Faire l’appel »." },
  { id: "appel.other", icon: <Users />, title: "Autre classe", message: "Pour un remplacement ou un cours déplacé ou rattrapé : faites l’appel de n’importe laquelle de vos classes." },
  { id: "appel.help", icon: <CircleHelp />, title: "Revoir ce guide", message: "Touchez ce bouton à tout moment pour relancer la visite." },
];

const dayLabelLong = (iso: string) => capitalize(frDate(iso, "EEEE d MMMM"));

export function TeacherAppelNative() {
  const { user, schoolId } = useAuth();
  const navigate = useNavigate();
  const now = useNow();
  const today = todayIso();
  const [date, setDate] = useState(today);
  const dateInput = useRef<HTMLInputElement>(null);
  const { data: s, isLoading, error } = useTeacherSnapshot();
  const { data: classes = [] } = useQuery({
    queryKey: ["enseignant", "classes-appel", user?.id, schoolId],
    enabled: !!user?.id,
    queryFn: async () => groupAssignments(await fetchAssignments(user!.id, schoolId)),
  });
  const dow = isoWeekday(parseDay(date) ?? new Date());
  const daySlots = (s?.slots ?? []).filter((x) => x.day_of_week === dow && dow !== 7 && !compositionOf(x.class_section_id, date, s?.compositions ?? {})).sort((a, b) => a.start_time.localeCompare(b.start_time));
  const classIds = [...new Set(daySlots.map((x) => x.class_section_id).filter(Boolean) as string[])];
  const subjectIds = [...new Set(daySlots.map((x) => x.subject_id).filter(Boolean) as string[])];
  const { data: day = [], isLoading: dayLoading } = useQuery({
    queryKey: ["enseignant", "appel-jour", date, classIds.join(","), subjectIds.join(",")],
    enabled: classIds.length > 0 && subjectIds.length > 0,
    queryFn: async () => {
      const { data, error: e } = await supabase.from("presences").select("class_section_id, subject_id, status").in("class_section_id", classIds).in("subject_id", subjectIds).eq("date", date).limit(5000);
      if (e) throw e;
      return (data ?? []) as { class_section_id: string; subject_id: string | null; status: string | null }[];
    },
  });
  const tour = useTabTour("appel-enseignant", STEPS);
  useEffect(() => {
    if (!isLoading) tour.autoStartOnce();
  }, [isLoading, tour]);
  // notification « Appel non fait » (appel:<class>:<subject>:<yyyy-MM-dd>): opens that roll call
  usePushFocus(["appel"], !isLoading, (f) => {
    const parts = f.refs.find((r) => r.startsWith("appel:"))?.split(":");
    if (parts?.length === 4) navigate(go.appel(parts[1]!, parts[2]!, parts[3]!));
    return null;
  });
  if (isLoading || !s) return <Spinner />;

  const nowMin = nowMinutes(now);
  const lessons = daySlots
    .filter((x) => x.class_section_id)
    .map((x) => {
      const cid = x.class_section_id!;
      const sid = x.subject_id ?? "";
      const rows = day.filter((r) => r.class_section_id === cid && (r.subject_id ?? "") === sid);
      const studentCount = s.students[cid] ?? 0;
      const recorded = rows.length;
      const absent = rows.filter((r) => r.status === "absent").length;
      const late = rows.filter((r) => r.status === "late").length;
      const done = studentCount > 0 && recorded >= studentCount;
      return {
        id: x.id,
        classId: cid,
        className: x.classes?.name ?? "Classe",
        subjectId: sid,
        subjectName: x.matieres?.name ?? "Cours",
        start: x.start_time,
        end: x.end_time,
        studentCount,
        recorded,
        absent,
        late,
        present: Math.max(0, recorded - absent - late),
        done,
        partial: !done && recorded > 0,
        upcoming: date > today || (date === today && nowMin < minutesOf(x.start_time)),
      };
    });
  const done = lessons.filter((l) => l.done).length;
  const toDo = lessons.filter((l) => !l.done && !l.upcoming).length;
  const lateList = lateLessons(buildLessons(s, now), now).filter((l) => l.appelDue && l.appel !== "done" && l.date < today);
  const isToday = date === today;
  const shift = (n: number) => {
    let d = shiftDay(date, n);
    if (isoWeekday(parseDay(d)!) === 7) d = shiftDay(d, n > 0 ? 1 : -1);
    setDate(d);
  };
  const nextDay = (() => {
    for (let i = 1; i <= 7; i++) {
      const d = shiftDay(date, i);
      const w = isoWeekday(parseDay(d)!);
      if (w !== 7 && s.slots.some((x) => x.day_of_week === w)) return d;
    }
    return null;
  })();
  const navBtn = "flex h-11 w-11 shrink-0 items-center justify-center rounded-[6px] bg-white/15 text-white";

  return (
    <div className="space-y-4 pb-8">
      <IosBanner title="Appel" titleSize={26} subtitle={`${isToday ? "Aujourd’hui, " : ""}${dayLabelLong(date).toLowerCase()} — un appel par cours de votre emploi du temps.`} onHelp={tour.start} helpCoach="appel.help">
        <div className="flex gap-2" {...coachTarget("appel.stats")}>
          <Tile label="Cours" value={lessons.length} hint={isToday ? "aujourd’hui" : "ce jour-là"} />
          <Tile label="Appels faits" value={done} hint={`sur ${lessons.length}`} />
          <Tile label="À faire" value={toDo} hint={toDo > 0 ? "cours commencés" : "rien en attente"} />
        </div>
        <div className="space-y-2" {...coachTarget("appel.day")}>
          <p className="text-[10px] font-semibold uppercase tracking-[0.6px] text-white/70">Jour de l’appel</p>
          <div className="flex items-center gap-2">
            <button type="button" aria-label="Jour précédent" className={navBtn} onClick={() => shift(-1)}>
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => dateInput.current?.showPicker?.() ?? dateInput.current?.click()}
              className="relative flex min-h-11 flex-1 items-center justify-center gap-2 rounded-[6px] bg-white text-[15px] font-semibold text-[#0f172a] dark:text-slate-50"
            >
              <CalendarDays className="h-4 w-4 text-[#0f766e] dark:text-teal-300" />
              {dayLabelLong(date)}
              <input
                ref={dateInput}
                type="date"
                value={date}
                onChange={(e) => e.target.value && setDate(e.target.value)}
                className="pointer-events-none absolute inset-0 opacity-0"
                tabIndex={-1}
                aria-hidden
              />
            </button>
            <button type="button" aria-label="Jour suivant" className={navBtn} onClick={() => shift(1)}>
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>
          {isToday ? (
            <p className="text-[12px] text-white/75">Touchez la date pour en choisir une autre.</p>
          ) : (
            <button type="button" className="min-h-9 text-[13px] font-semibold text-white underline" onClick={() => setDate(today)}>
              Revenir à aujourd’hui
            </button>
          )}
        </div>
      </IosBanner>
      <ErrorText text={error ? (error as Error).message : null} />

      {isToday && lateList.length > 0 ? (
        <section className="overflow-hidden rounded-[6px] border border-[#f59e0b]/30 bg-[#fffbeb] dark:bg-amber-500/10">
          <p className="flex items-center gap-2 px-4 py-3 text-[15px] text-[#b45309] dark:text-amber-300">
            <TriangleAlert className="h-4 w-4" />
            <b>{`${lateList.length} appel${lateList.length > 1 ? "s" : ""} en retard`}</b>
            <span className="opacity-80">· jours précédents</span>
          </p>
          {lateList.slice(0, 6).map((l) => (
            <Link key={l.id} to={go.appel(l.classId, l.subjectId, l.date)} className="flex min-h-11 items-center gap-2.5 border-t border-[#f59e0b]/30 px-4 py-2 text-[#b45309] dark:text-amber-300">
              <span className="w-[52px] text-[12px] font-semibold">{shortDay(l.date)}</span>
              <span className={cn("min-w-0 flex-1 truncate text-[15px] font-semibold", INK)}>{`${l.className} · ${l.subjectName}`}</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          ))}
          {lateList.length > 6 ? (
            <Link to="/a-faire" className="block min-h-11 border-t border-[#f59e0b]/30 px-4 py-3 text-[13px] font-semibold text-[#b45309] dark:text-amber-300">
              Voir tous les appels dans « À faire »
            </Link>
          ) : null}
        </section>
      ) : null}

      <section className={cn(HOME_CARD, "overflow-hidden")} {...coachTarget("appel.lessons")}>
        <p className={cn("flex items-center gap-2 px-4 py-3 text-[15px] font-bold", INK)}>
          <Calendar className="h-4 w-4 text-[#0f766e]" />
          {isToday ? "Cours d’aujourd’hui" : `Cours du ${dayLabelLong(date).toLowerCase()}`}
        </p>
        <div className="border-t border-[#e2e8f0] dark:border-[var(--border)]">
          {dayLoading && day.length === 0 && lessons.length > 0 ? (
            <Spinner />
          ) : lessons.length === 0 ? (
            <div className="space-y-2 px-4 py-6 text-center">
              <p className={cn("text-[15px] font-semibold", INK)}>Pas de cours ce jour dans votre emploi du temps</p>
              <p className={cn("text-[12px]", MUTED)}>Pour un remplacement ou un cours rattrapé, choisissez la classe dans « Autre classe ».</p>
              {nextDay ? (
                <button type="button" onClick={() => setDate(nextDay)} className="inline-flex min-h-11 items-center gap-1 text-[13px] font-semibold text-[#0f766e] dark:text-teal-300">
                  {`Prochains cours : ${dayLabelLong(nextDay).toLowerCase()}`} <ChevronRight className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>
          ) : (
            lessons.map((l) => (
              <Link key={l.id} to={go.appel(l.classId, l.subjectId, date)} className="block space-y-2.5 border-t border-[#e2e8f0]/70 px-4 py-3 first:border-t-0 dark:border-[var(--border)]">
                <div className="flex items-start gap-3">
                  <div className="w-11 shrink-0 text-center tabular-nums">
                    <p className={cn("text-[15px] font-bold", INK)}>{frTime(l.start)}</p>
                    <p className={cn("text-[12px]", MUTED)}>{frTime(l.end)}</p>
                  </div>
                  <span className="w-[3px] self-stretch rounded-[2px]" style={{ background: l.done ? EMERALD : l.upcoming ? "#e2e8f0" : AMBER_DOT }} />
                  <div className="min-w-0 flex-1 space-y-[3px]">
                    <p className="truncate text-[15px]">
                      <span className={cn("font-semibold", INK)}>{l.className}</span>
                      <span className={MUTED}>{` · ${l.subjectName}`}</span>
                    </p>
                    <p className={cn("flex items-center gap-1 text-[12px]", MUTED)}>
                      <Users className="h-3 w-3" /> {`${l.studentCount} élève${l.studentCount > 1 ? "s" : ""}`}
                    </p>
                    {l.recorded > 0 ? (
                      <p className="text-[12px]">
                        <span className="text-[#059669] dark:text-emerald-300">{`${l.present} présent${l.present > 1 ? "s" : ""}`}</span>
                        <span className={MUTED}> · </span>
                        <span className={l.absent > 0 ? "text-[#be123c] dark:text-rose-300" : MUTED}>{`${l.absent} absent${l.absent > 1 ? "s" : ""}`}</span>
                        {l.late > 0 ? <span className="text-[#b45309] dark:text-amber-300">{` · ${l.late} retard${l.late > 1 ? "s" : ""}`}</span> : null}
                      </p>
                    ) : null}
                  </div>
                </div>
                <div className="flex justify-end">
                  {l.done ? (
                    <span className={cn("inline-flex min-h-8 items-center gap-1 rounded-[6px] px-2.5 text-[12px] font-semibold", TONE.emerald)}>
                      <CircleCheck className="h-3.5 w-3.5" /> Appel fait
                    </span>
                  ) : l.upcoming ? (
                    <span className={cn("inline-flex min-h-8 items-center gap-1 rounded-[6px] px-2.5 text-[12px] font-semibold", TONE.slate)}>
                      <Clock className="h-3.5 w-3.5" /> Plus tard
                    </span>
                  ) : (
                    <span className="inline-flex min-h-8 items-center gap-1 rounded-[6px] bg-[#0f766e] px-2.5 text-[12px] font-semibold text-white">
                      {l.partial ? "Terminer l’appel" : "Faire l’appel"} <ChevronRight className="h-3.5 w-3.5" />
                    </span>
                  )}
                </div>
              </Link>
            ))
          )}
        </div>
      </section>

      <section className={cn(HOME_CARD, "overflow-hidden")} {...coachTarget("appel.other")}>
        <div className="px-4 py-3">
          <p className={cn("text-[15px] font-bold", INK)}>Autre classe</p>
          <p className={cn("text-[12px]", MUTED)}>Remplacement, cours déplacé ou rattrapé</p>
        </div>
        <div className="border-t border-[#e2e8f0] dark:border-[var(--border)]">
          {classes.length === 0 ? (
            <p className={cn("p-4 text-[15px]", MUTED)}>Aucune classe assignée.</p>
          ) : (
            classes.map((c) => (
              <Link key={c.classId} to={go.appel(c.classId, null, date)} className="flex min-h-11 items-center gap-2.5 border-t border-[#e2e8f0]/70 px-4 py-2.5 first:border-t-0 dark:border-[var(--border)]">
                <span className="min-w-0 flex-1">
                  <span className={cn("block text-[15px] font-semibold", INK)}>{c.className}</span>
                  {c.gradeLevel && c.gradeLevel !== c.className ? <span className={cn("block text-[12px]", MUTED)}>{c.gradeLevel}</span> : null}
                </span>
                <span className="text-[12px] font-semibold text-[#0f766e] dark:text-teal-300">Appel</span>
                <ChevronRight className="h-4 w-4 text-[#94a3b8]" />
              </Link>
            ))
          )}
        </div>
      </section>
      {tour.overlay}
    </div>
  );
}
