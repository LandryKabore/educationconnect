import { useEffect } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { BookOpen, CircleHelp, Mail, User, Users } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import { cn, joinProfile, fullName } from "@/lib/utils";
import { subjectSwatch } from "@/lib/subjectColors";
import { ScreenSkeleton } from "@/components/Skeleton";
import { QueryError } from "@/components/QueryError";
import { coachTarget, TourHelpButton, useTabTour, type CoachMarkStep } from "@/native/common/CoachMarks";
import { fetchEnrollment } from "./data";
import { INK, MUTED, SUBTLE, isoWeekday, minutesOf, nowMinutes, rgbOf } from "./kit";

type Teacher = {
  id: string;
  name: string;
  subjects: string[];
  minutesPerWeek: number;
  next: { day: number; start: string; room: string | null } | null;
};

const DAY = ["", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];
const clockFr = (hhmm: string) => {
  const m = minutesOf(hhmm) ?? 0;
  return m % 60 === 0 ? `${Math.floor(m / 60)} h` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`;
};
const hours = (minutes: number) => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, "0")}`;
};
const roomOf = (r: string | null) => {
  const t = (r ?? "").trim();
  if (!t) return null;
  return t.toLowerCase().startsWith("salle") ? t : `Salle ${t}`;
};

type Slot = { teacher_id: string | null; day_of_week: number; start_time: string; end_time: string; room: string | null };

function nextLesson(slots: Slot[]) {
  const today = isoWeekday();
  const now = nowMinutes();
  let best: { score: number; s: Slot } | null = null;
  for (const s of slots) {
    let offset = (s.day_of_week - today + 7) % 7;
    if (offset === 0 && (minutesOf(s.start_time) ?? 0) <= now) offset = 7;
    const score = offset * 1440 + (minutesOf(s.start_time) ?? 0);
    if (!best || score < best.score) best = { score, s };
  }
  return best ? { day: best.s.day_of_week, start: best.s.start_time.slice(0, 5), room: best.s.room } : null;
}

/** Android « Mes profs » — the iOS MyTeachersView: header, one row per teacher sorted by subject. */
export function MyTeachers() {
  const { user } = useAuth();
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["eleve", "mes-profs-ios", user?.id],
    enabled: !!user?.id,
    queryFn: async () => {
      const enrollment = await fetchEnrollment(user!.id);
      if (!enrollment) return { notEnrolled: true, className: null as string | null, teachers: [] as Teacher[] };
      const [{ data: assignments, error }, { data: slots }] = await Promise.all([
        supabase
          .from("affectations_enseignement")
          .select("teacher_id, matieres(name), profils:profils!affectations_enseignement_teacher_id_fkey(first_name, last_name)")
          .eq("class_section_id", enrollment.classId),
        supabase.from("creneaux_edt").select("teacher_id, day_of_week, start_time, end_time, room").eq("class_section_id", enrollment.classId),
      ]);
      if (error) throw error;
      const by = new Map<string, Teacher>();
      for (const raw of (assignments ?? []) as unknown as { teacher_id: string | null; matieres: { name: string } | null; profils: unknown }[]) {
        if (!raw.teacher_id) continue;
        const subject = raw.matieres?.name?.trim() ?? "";
        const existing = by.get(raw.teacher_id);
        if (existing) {
          if (subject && !existing.subjects.includes(subject)) existing.subjects.push(subject);
          continue;
        }
        const mine = ((slots ?? []) as Slot[]).filter((s) => s.teacher_id === raw.teacher_id);
        const p = joinProfile(raw.profils as never) as { first_name?: string | null; last_name?: string | null } | null;
        by.set(raw.teacher_id, {
          id: raw.teacher_id,
          name: fullName(p?.first_name ?? "", p?.last_name ?? "") || "Enseignant",
          subjects: subject ? [subject] : [],
          minutesPerWeek: mine.reduce((sum, s) => sum + Math.max(0, (minutesOf(s.end_time) ?? 0) - (minutesOf(s.start_time) ?? 0)), 0),
          next: nextLesson(mine),
        });
      }
      const teachers = [...by.values()]
        .map((t) => ({ ...t, subjects: [...t.subjects].sort((a, b) => a.localeCompare(b, "fr")) }))
        .sort((a, b) => (a.subjects[0] ?? "~").localeCompare(b.subjects[0] ?? "~", "fr"));
      return { notEnrolled: false, className: enrollment.className as string | null, teachers };
    },
  });

  const steps: CoachMarkStep[] = [
    { id: "profs.summary", icon: <Users />, title: "Tes enseignants", message: "Combien de professeurs tu as cette année et combien d’heures de cours par semaine." },
    { id: "profs.row", icon: <BookOpen />, title: "Rangés par matière", message: "Pour chaque matière : ton professeur, ton prochain cours avec lui (en vert si c’est aujourd’hui) et ses heures par semaine." },
    { id: "profs.write", icon: <Mail />, title: "Écrire à un professeur", message: "Touche « Écrire » pour lui envoyer un message. La discussion s’ouvre dans Messages." },
    { id: "profs.help", icon: <CircleHelp />, title: "Revoir ce guide", message: "Touche ce bouton à tout moment pour relancer la visite." },
  ];
  const tour = useTabTour("mes-profs", steps);
  useEffect(() => {
    if (data) tour.autoStartOnce();
  }, [data, tour]);

  if (isLoading) return <ScreenSkeleton />;
  if (isError || !data) return <QueryError message="Impossible de charger tes enseignants." onRetry={() => void refetch()} />;

  const total = data.teachers.reduce((s, t) => s + t.minutesPerWeek, 0);
  const parts = [
    data.className,
    data.teachers.length ? `${data.teachers.length} enseignant${data.teachers.length > 1 ? "s" : ""}` : null,
    total > 0 ? `${hours(total)} de cours par semaine` : null,
  ].filter(Boolean);
  const today = isoWeekday();
  const card = "rounded-[6px] border border-[#cbd5e1]/70 bg-white dark:border-[var(--border)] dark:bg-[var(--surface)]";

  return (
    <div className="space-y-4 pb-8 pt-1">
      <div className="flex items-start gap-3" {...coachTarget("profs.summary")}>
        <div className="min-w-0 flex-1 space-y-1">
          <h1 className={cn("text-[24px] font-bold tracking-[-0.3px]", INK)}>Mes profs</h1>
          <p className={cn("text-[15px]", MUTED)}>{parts.length ? parts.join(" · ") : "Les enseignants de ta classe"}</p>
        </div>
        <TourHelpButton onDark={false} onClick={tour.start} {...coachTarget("profs.help")} />
      </div>
      {data.notEnrolled || data.teachers.length === 0 ? (
        <div className={cn(card, "flex flex-col items-center gap-2 px-4 py-7 text-center")}>
          <Users className="h-6 w-6 text-[#0f766e]" />
          <p className={cn("text-[15px]", MUTED)}>
            {data.notEnrolled ? "Tu n’es inscrit dans aucune classe pour le moment." : "Aucun enseignant n’est encore affecté à ta classe."}
          </p>
        </div>
      ) : (
        <div className={cn(card, "overflow-hidden")}>
          {data.teachers.map((t, i) => {
            const subject = t.subjects[0] ?? "Matière non précisée";
            const isToday = t.next?.day === today;
            const room = t.next ? roomOf(t.next.room) : null;
            return (
              <div key={t.id} className={cn("flex items-stretch gap-3 pr-3", i > 0 && "border-t border-[#e2e8f0] dark:border-[var(--border)]")} {...(i === 0 ? coachTarget("profs.row") : {})}>
                <span className="w-1 shrink-0" style={{ background: rgbOf(subjectSwatch(subject).border) }} />
                <div className="min-w-0 flex-1 space-y-1 py-3">
                  <p className="flex min-w-0 items-baseline gap-1.5">
                    <span className={cn("text-[15px] font-semibold", INK)}>{subject}</span>
                    {t.subjects.length > 1 ? <span className={cn("truncate text-[12px]", MUTED)}>+ {t.subjects.slice(1).join(", ")}</span> : null}
                  </p>
                  <p className={cn("flex items-center gap-1.5 text-[15px] opacity-85", INK)}>
                    <User className="h-3.5 w-3.5" fill="currentColor" /> {t.name}
                  </p>
                  <p className="text-[12px]">
                    {t.next ? (
                      <>
                        <span className={isToday ? "font-semibold text-[#047857] dark:text-emerald-400" : MUTED}>
                          {isToday ? "Aujourd’hui" : DAY[t.next.day]} à {clockFr(t.next.start)}
                        </span>
                        {room ? <span className={SUBTLE}> · {room}</span> : null}
                      </>
                    ) : (
                      <span className={SUBTLE}>Pas encore à l’emploi du temps</span>
                    )}
                  </p>
                  {t.minutesPerWeek > 0 ? <p className={cn("text-[12px]", MUTED)}>{hours(t.minutesPerWeek)} par semaine</p> : null}
                </div>
                <Link
                  to={`/messages?avec=${encodeURIComponent(t.id)}&retour=${encodeURIComponent("/mes-profs")}`}
                  aria-label={`Écrire à ${t.name}`}
                  className="mt-3 inline-flex h-[34px] shrink-0 items-center gap-1.5 self-start rounded-[6px] bg-[#0f766e] px-3 text-[12px] font-semibold text-white"
                  {...(i === 0 ? coachTarget("profs.write") : {})}
                >
                  <Mail className="h-3.5 w-3.5" fill="currentColor" stroke="#0f766e" /> Écrire
                </Link>
              </div>
            );
          })}
        </div>
      )}
      {tour.overlay}
    </div>
  );
}
