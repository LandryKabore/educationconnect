import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { buildBulletinPdf } from "@/lib/bulletinData";
import {
  ANNUAL_PERIOD_LABEL,
  TRIMESTER_PERIODS,
} from "@/lib/averages";
import { useGradingPeriodState } from "@/hooks/useGradingPeriodState";
import type { Profile, School } from "@/lib/types";
import { supabase } from "@/lib/supabase";
import { EmptyState, PageHeader, PageLoadingState } from "@/components/ui";
import { BulletinView } from "@/components/BulletinView";
import { isNativeApp } from "@/lib/platform";
import { useEffect } from "react";
import { CalendarDays, ChartColumn, CircleHelp, FileDown, ListChecks } from "lucide-react";
import { coachTarget, TourHelpButton, useTabTour, type CoachMarkStep } from "@/native/common/CoachMarks";

const BULLETIN_TOUR: CoachMarkStep[] = [
  { id: "bulletin.periods", icon: <CalendarDays />, title: "Choisir la période", message: "Trimestre 1, 2, 3 ou l’année entière." },
  { id: "bulletin.stats", icon: <ChartColumn />, title: "Moyenne générale", message: "Ta moyenne de la période, ton rang dans la classe, la moyenne de la classe, tes absences et tes retards." },
  { id: "bulletin.subjects", icon: <ListChecks />, title: "Matières", message: "Chaque matière avec son coefficient, ton professeur et ta moyenne. Touche une matière pour voir tes notes." },
  { id: "bulletin.pdf", icon: <FileDown />, title: "Bulletin officiel", message: "Ce bouton télécharge ou partage ton bulletin en PDF, avec son code QR de vérification." },
  { id: "bulletin.help", icon: <CircleHelp />, title: "Revoir ce guide", message: "Touche ce bouton à tout moment pour relancer la visite." },
];

const BULLETIN_PERIODS = [...TRIMESTER_PERIODS, ANNUAL_PERIOD_LABEL] as const;

export default function MonBulletin() {
  const { user, profile, schoolId, schools } = useAuth();
  const school = schools.find((s) => s.id === schoolId);

  const { data: enrollment, isLoading } = useQuery({
    queryKey: ["mon-inscription-bulletin", user?.id],
    enabled: !!user?.id,
    queryFn: async () => {
      const { data } = await supabase
        .from("inscriptions")
        .select("class_section_id, classes(name)")
        .eq("student_id", user!.id)
        .eq("status", "active")
        .maybeSingle();
      return data as {
        class_section_id: string;
        classes: { name: string } | null;
      } | null;
    },
  });

  const { data: periods = [] } = useQuery({
    queryKey: ["mes-periodes-notes", user?.id],
    enabled: !!user?.id,
    queryFn: async () => {
      const { data } = await supabase
        .from("notes")
        .select("period_label")
        .eq("student_id", user!.id);
      const set = new Set(
        (data ?? []).map((r) => r.period_label as string).filter(Boolean),
      );
      for (const d of TRIMESTER_PERIODS) set.add(d);
      set.add(ANNUAL_PERIOD_LABEL);
      return [
        ...TRIMESTER_PERIODS.filter((p) => set.has(p)),
        ANNUAL_PERIOD_LABEL,
        ...[...set].filter(
          (p) =>
            !(TRIMESTER_PERIODS as readonly string[]).includes(p) &&
            p !== ANNUAL_PERIOD_LABEL,
        ),
      ];
    },
  });

  const periodLabels = periods.length > 0 ? periods : BULLETIN_PERIODS;
  const { period, selectPeriod, closedLabels } = useGradingPeriodState(
    periodLabels,
    { classSectionId: enrollment?.class_section_id, schoolId },
  );

  /** Official PDF (registers the QR code) — only on download / share. */
  const buildPdf = async () => {
    if (!user || !profile || !school || !enrollment?.class_section_id) {
      throw new Error("Profil, classe ou école introuvable");
    }
    const coefficientBySubject: Record<string, number> = {};
    const { data: programme } = await supabase
      .from("programme_classe")
      .select("subject_id, coefficient")
      .eq("class_section_id", enrollment.class_section_id);
    for (const row of programme ?? []) {
      coefficientBySubject[row.subject_id as string] = Number(row.coefficient);
    }
    return buildBulletinPdf({
      school: school as School,
      student: profile as Profile,
      classSectionId: enrollment.class_section_id,
      className: enrollment.classes?.name ?? "—",
      periodLabel: period,
      coefficientBySubject,
    });
  };

  // Android: the iOS guided tour (« bulletin »)
  const native = isNativeApp();
  const tour = useTabTour("bulletin", BULLETIN_TOUR);
  useEffect(() => {
    if (native && enrollment) tour.autoStartOnce();
  }, [native, enrollment, tour]);

  const filePeriod =
    period === ANNUAL_PERIOD_LABEL ? "annee" : period.replace(/\s+/g, "-");

  return (
    <div>
      {native ? (
        <div className="mb-3 flex items-start gap-3 pt-1">
          <div className="min-w-0 flex-1 space-y-1">
            <h1 className="text-[24px] font-bold tracking-[-0.3px] text-[#0f172a] dark:text-slate-100">Mon bulletin</h1>
            <p className="text-[15px] text-[#64748b] dark:text-slate-300">
              {enrollment?.classes?.name ? `${enrollment.classes.name} · ${period}` : "Tes moyennes, ton rang et le bulletin PDF"}
            </p>
          </div>
          <TourHelpButton onDark={false} onClick={tour.start} {...coachTarget("bulletin.help")} />
        </div>
      ) : (
        <PageHeader
        title="Mon bulletin"
        subtitle={
          enrollment?.classes?.name
            ? `${enrollment.classes.name} · ${period}`
            : "Vos moyennes, votre rang et le bulletin PDF"
        }
      />
      )}

      {isLoading ? (
        <PageLoadingState message="Chargement du bulletin…" />
      ) : !enrollment ? (
        <EmptyState message="Vous n’êtes pas encore inscrit dans une classe." />
      ) : (
        <div className="max-w-2xl">
          <BulletinView
            studentId={user!.id}
            classSectionId={enrollment.class_section_id}
            periods={periodLabels}
            period={period}
            onPeriodChange={selectPeriod}
            closedPeriods={closedLabels}
            buildPdf={buildPdf}
            fileName={`bulletin-${profile?.last_name ?? "eleve"}-${filePeriod}.pdf`}
          />
        </div>
      )}
      {native ? tour.overlay : null}
    </div>
  );
}
