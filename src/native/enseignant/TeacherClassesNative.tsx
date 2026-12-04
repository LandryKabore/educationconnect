import { useEffect } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { BarChart3, BookOpen, ChevronRight, CircleHelp, GraduationCap, Hand, LayoutGrid, ListChecks, TrendingDown, Users } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { cn } from "@/lib/utils";
import { coachTarget, useTabTour, type CoachMarkStep } from "@/native/common/CoachMarks";
import { HOME_CARD, INK, MUTED, SUBTLE, IosBanner } from "@/native/eleve/kit";
import { fetchAssignments, fetchClassStats, groupAssignments, shortName } from "./data";
import { EmptyNote, ErrorText, Spinner, TONE, Tile, go, type ToneName } from "./ui";

/** Android « Mes classes » = iOS TeacherClassesView: class cards with the class average in each of your subjects. */
type SubjectAvg = { subjectId: string; subjectName: string; avg: number | null; n: number };
type ClassCard = { classId: string; className: string; gradeLevel: string | null; studentCount: number; subjects: SubjectAvg[]; average: number | null };

const fmt = (v: number) => v.toFixed(2).replace(".", ",");
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

function tone(avg: number | null): { label: string; tone: ToneName; bar: string; text: string } {
  if (avg == null) return { label: "Pas de notes", tone: "slate", bar: "#e2e8f0", text: "text-[#94a3b8]" };
  if (avg >= 12) return { label: "Bon niveau", tone: "emerald", bar: "#10b981", text: "text-[#059669] dark:text-emerald-300" };
  if (avg >= 10) return { label: "Moyen", tone: "amber", bar: "#fbbf24", text: "text-[#b45309] dark:text-amber-300" };
  return { label: "En difficulté", tone: "rose", bar: "#f43f5e", text: "text-[#be123c] dark:text-rose-300" };
}

export function useTeacherClasses() {
  const { user, schoolId } = useAuth();
  return useQuery({
    queryKey: ["enseignant", "classes", user?.id, schoolId],
    enabled: !!user?.id,
    queryFn: async (): Promise<ClassCard[]> => {
      const groups = groupAssignments(await fetchAssignments(user!.id, schoolId));
      const stats = await fetchClassStats(groups.map((g) => g.classId));
      const avg = new Map(stats.averages.map((a) => [`${a.classId}|${a.subjectId}`, a]));
      return groups.map((g) => {
        const subjects = g.subjects
          .map((s) => {
            const a = avg.get(`${g.classId}|${s.id}`);
            return { subjectId: s.id, subjectName: s.name, avg: a ? Number(a.avg) : null, n: a?.n ?? 0 };
          })
          .sort((a, b) => a.subjectName.localeCompare(b.subjectName, "fr"));
        return { ...g, studentCount: stats.counts[g.classId] ?? 0, subjects, average: mean(subjects.map((s) => s.avg).filter((x): x is number => x != null)) };
      });
    },
  });
}

export function TeacherClassesNative() {
  const { data: classes = [], isLoading, error } = useTeacherClasses();
  const total = classes.reduce((a, c) => a + c.studentCount, 0);
  const overall = mean(classes.flatMap((c) => c.subjects.map((s) => s.avg).filter((x): x is number => x != null)));
  const below = classes.filter((c) => (c.average ?? 20) < 10).length;
  const weakest = classes.filter((c) => c.average != null).sort((a, b) => (a.average ?? 0) - (b.average ?? 0))[0];
  const steps = (): CoachMarkStep[] => [
    { id: "classes.stats", icon: <BarChart3 />, title: "En un coup d’œil", message: "Vos classes, le nombre total d’élèves et la moyenne de vos classes dans vos matières." },
    ...(weakest ? [{ id: "classes.watch", icon: <TrendingDown />, title: "Classe à suivre", message: "La classe qui a la moyenne la plus basse. Touchez pour l’ouvrir." }] : []),
    ...(classes.length > 0
      ? [
          { id: "classes.card", icon: <LayoutGrid />, title: "Vos classes", message: "Pour chaque matière : la moyenne de classe sur 20 et le nombre de notes. Le trait au milieu marque 10/20. Touchez la carte pour ouvrir la classe." },
          { id: "classes.actions", icon: <Hand />, title: "Raccourcis", message: "Ouvrez directement les évaluations, l’appel ou la liste des élèves de la classe." },
        ]
      : []),
    { id: "classes.help", icon: <CircleHelp />, title: "Revoir ce guide", message: "Touchez ce bouton à tout moment pour relancer la visite." },
  ];
  const tour = useTabTour("mes-classes-enseignant", steps);
  useEffect(() => {
    if (!isLoading) tour.autoStartOnce();
  }, [isLoading, tour]);
  if (isLoading) return <Spinner />;

  return (
    <div className="space-y-4 pb-8">
      <IosBanner title="Mes classes" titleSize={26} subtitle="Les classes où vous enseignez, avec la moyenne de classe dans votre matière." onHelp={tour.start} helpCoach="classes.help">
        <div className="flex gap-2" {...coachTarget("classes.stats")}>
          <Tile label="Classes" value={classes.length} hint="cette année" />
          <Tile label="Élèves" value={total} hint="au total" />
          <Tile label="Moyenne" value={overall != null ? fmt(overall) : "—"} unit={overall != null ? "/20" : undefined} hint={below > 0 ? `${below} classe${below > 1 ? "s" : ""} sous 10` : "toutes classes"} />
        </div>
        {weakest ? (
          <Link to={go.classHub(weakest.classId)} className="block space-y-2 rounded-[6px] bg-white p-4 dark:bg-[var(--surface)]" {...coachTarget("classes.watch")}>
            <span className={cn("inline-flex items-center gap-1.5 rounded-[6px] px-2 py-1 text-[11px] font-bold tracking-[0.6px]", TONE[tone(weakest.average).tone])}>
              <TrendingDown className="h-3 w-3" /> CLASSE À SUIVRE
            </span>
            <div className="flex items-end justify-between gap-2">
              <div className="min-w-0">
                <p className={cn("truncate text-[20px] font-bold", INK)}>{weakest.className}</p>
                <p className={cn("text-[12px]", MUTED)}>la moyenne la plus basse de vos classes</p>
              </div>
              <p className={cn("text-[22px] font-bold tabular-nums", tone(weakest.average).text)}>
                {fmt(weakest.average ?? 0)}
                <span className={cn("text-[12px] font-semibold", SUBTLE)}>/20</span>
              </p>
            </div>
            <p className="flex items-center gap-1 text-[13px] font-semibold text-[#0f766e] dark:text-teal-300">
              Ouvrir la classe <ChevronRight className="h-3.5 w-3.5" />
            </p>
          </Link>
        ) : null}
      </IosBanner>
      <ErrorText text={error ? (error as Error).message : null} />
      {classes.length === 0 ? (
        <EmptyNote text="Aucune classe assignée pour le moment." />
      ) : (
        classes.map((c, i) => <ClassCardView key={c.classId} c={c} first={i === 0} />)
      )}
      {tour.overlay}
    </div>
  );
}

function ClassCardView({ c, first }: { c: ClassCard; first: boolean }) {
  const t = tone(c.average);
  const meta = `${c.studentCount} élève${c.studentCount > 1 ? "s" : ""}${c.gradeLevel && c.gradeLevel !== c.className ? ` · ${c.gradeLevel}` : ""}`;
  return (
    <section className={cn(HOME_CARD, "overflow-hidden")}>
      <Link to={go.classHub(c.classId)} className="block" {...(first ? coachTarget("classes.card") : {})}>
        <span className="block h-1" style={{ background: t.bar }} />
        <div className="flex items-start gap-3 p-4 pb-3">
          <span className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-[6px] text-[15px] font-bold", TONE.brand)}>{shortName(c.className)}</span>
          <div className="min-w-0 flex-1">
            <p className={cn("truncate text-[17px] font-bold", INK)}>{c.className}</p>
            <p className={cn("flex items-center gap-1 text-[12px]", MUTED)}>
              <Users className="h-3 w-3" /> {meta}
            </p>
          </div>
          <span className={cn("shrink-0 rounded-[6px] px-2 py-1 text-[11px] font-bold", TONE[t.tone])}>{t.label}</span>
        </div>
        <div className="space-y-3.5 px-4 pb-4">
          {c.subjects.map((s) => {
            const st = tone(s.avg);
            const progress = s.avg != null ? Math.min(1, Math.max(0, s.avg / 20)) : 0;
            return (
              <div key={s.subjectId} className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-2">
                  <span className={cn("truncate text-[15px] font-semibold", INK)}>{s.subjectName}</span>
                  <span className={cn("text-[17px] font-bold tabular-nums", st.text)}>
                    {s.avg != null ? fmt(s.avg) : "—"}
                    <span className={cn("text-[12px] font-semibold", SUBTLE)}>/20</span>
                  </span>
                </div>
                <div className="relative h-1.5 rounded-full bg-[#f1f5f9] dark:bg-white/10">
                  <div className="h-full rounded-full" style={{ width: `${progress * 100}%`, background: st.bar }} />
                  <span className="absolute left-1/2 top-[-2px] h-[10px] w-px bg-[#94a3b8]/60" aria-hidden />
                </div>
                <p className={cn("text-[11px]", MUTED)}>{s.n > 0 ? `Moyenne de classe · ${s.n} note${s.n > 1 ? "s" : ""}` : "Aucune note encore"}</p>
              </div>
            );
          })}
        </div>
      </Link>
      <div className="flex gap-2 border-t border-[#e2e8f0] p-2.5 dark:border-[var(--border)]" {...(first ? coachTarget("classes.actions") : {})}>
        <Footer to={`/devoirs?classe=${c.classId}`} icon={<BookOpen />} label="Évaluations" />
        <Footer to={go.appel(c.classId)} icon={<ListChecks />} label="Appel" />
        <Footer to={`/mes-eleves?classe=${c.classId}`} icon={<GraduationCap />} label="Élèves" />
      </div>
    </section>
  );
}

function Footer({ to, icon, label }: { to: string; icon: React.ReactNode; label: string }) {
  return (
    <Link to={to} className={cn("flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-[6px] text-[13px] font-semibold [&>svg]:h-4 [&>svg]:w-4", TONE.brand)}>
      {icon}
      {label}
    </Link>
  );
}
