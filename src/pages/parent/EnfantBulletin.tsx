import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { CalendarDays, ChartColumn, CircleHelp, FileDown, ListChecks } from "lucide-react";
import { isNativeApp } from "@/lib/platform";
import { coachTarget, TourHelpButton, useTabTour, type CoachMarkStep } from "@/native/common/CoachMarks";
import { deName, ParentChildScreen, useChildSwitchStep, useChildView } from "@/native/parent/child";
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
import {
  childDisplayName,
  useChildEnrollment,
  useParentChildLink,
  useParentChildParams,
} from "@/pages/parent/parentChildAccess";
import {
  ParentChildBackLink,
  ParentChildGate,
} from "@/pages/parent/ParentChildGate";

/** iOS BulletinBoard tour, parent wording (« vous »). */
const PARENT_BULLETIN_TOUR: CoachMarkStep[] = [
  { id: "bulletin.periods", icon: <CalendarDays />, title: "Choisir la période", message: "Trimestre 1, 2, 3 ou l’année entière." },
  { id: "bulletin.stats", icon: <ChartColumn />, title: "Moyenne générale", message: "La moyenne de la période, le rang dans la classe, la moyenne de la classe, les absences et les retards." },
  { id: "bulletin.subjects", icon: <ListChecks />, title: "Matières", message: "Chaque matière avec son coefficient, l’enseignant et la moyenne. Touchez une matière pour voir ses notes." },
  { id: "bulletin.pdf", icon: <FileDown />, title: "Bulletin officiel", message: "Ce bouton télécharge ou partage le bulletin en PDF, avec son code QR de vérification." },
  { id: "bulletin.help", icon: <CircleHelp />, title: "Revoir ce guide", message: "Touchez ce bouton à tout moment pour relancer la visite." },
];

const BULLETIN_PERIODS = [...TRIMESTER_PERIODS, ANNUAL_PERIOD_LABEL] as const;

function EnfantBulletinInner() {
  const id = useParentChildParams();
  const { schools, schoolId } = useAuth();
  const school = schools.find((s) => s.id === schoolId);

  const { data: link, isLoading: linkLoading } = useParentChildLink(id);
  const child = link?.profils;
  const childName = childDisplayName(child);

  const { data: enrollment, isLoading: enrollLoading } = useChildEnrollment(
    id,
    !!link,
  );

  const { data: periods = [] } = useQuery({
    queryKey: ["enfant-periodes-notes", id],
    enabled: !!id && !!link,
    queryFn: async () => {
      const { data } = await supabase
        .from("notes")
        .select("period_label")
        .eq("student_id", id!);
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
    if (!id || !child || !school || !enrollment?.class_section_id) {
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

    // the link query selects the whole profile row: pass birth date / gender when present
    const extra = child as typeof child & {
      date_of_birth?: string | null;
      gender?: string | null;
      avatar_url?: string | null;
    };
    const studentProfile = {
      id: child.id,
      first_name: child.first_name,
      last_name: child.last_name,
      email: child.email ?? null,
      phone: null,
      avatar_url: extra.avatar_url ?? null,
      date_of_birth: extra.date_of_birth ?? null,
      gender: extra.gender ?? null,
      matricule: child.matricule ?? null,
      must_change_password: false,
      active: true,
      created_at: "",
    } as Profile;

    return buildBulletinPdf({
      school: school as School,
      student: studentProfile,
      classSectionId: enrollment.class_section_id,
      className: enrollment.classes?.name ?? "—",
      periodLabel: period,
      coefficientBySubject,
    });
  };

  const filePeriod =
    period === ANNUAL_PERIOD_LABEL ? "annee" : period.replace(/\s+/g, "-");

  const isLoading = linkLoading || enrollLoading;

  // Android: iOS header « Bulletin de X » + guided tour (the child bar is above)
  const native = isNativeApp();
  const childView = useChildView();
  const sw = useChildSwitchStep("le bulletin");
  const tour = useTabTour("bulletin", () => sw.withStep(PARENT_BULLETIN_TOUR), { actionDone: sw.done });
  sw.sync(tour.showing);
  useEffect(() => {
    if (native && enrollment) tour.autoStartOnce();
  }, [native, enrollment, tour]);

  return (
    <ParentChildGate link={link} isLoading={linkLoading}>
      <div>
        {native ? (
          <div className="mb-3 flex items-start gap-3 pt-1">
            <div className="min-w-0 flex-1 space-y-1">
              <h1 className="text-[24px] font-bold tracking-[-0.3px] text-[#0f172a] dark:text-slate-100">
                {childView ? `Bulletin ${deName(childView.firstName)}` : "Bulletin"}
              </h1>
              <p className="text-[15px] text-[#64748b] dark:text-slate-300">
                {enrollment?.classes?.name ? `${enrollment.classes.name} · ${period}` : "Moyennes, rang et bulletin PDF"}
              </p>
            </div>
            <TourHelpButton onDark={false} onClick={tour.start} {...coachTarget("bulletin.help")} />
          </div>
        ) : (
          <>
            <ParentChildBackLink childName={childName} />
            <PageHeader
              title={childName ? `Bulletin — ${childName}` : "Bulletin"}
              subtitle={
                enrollment?.classes?.name
                  ? `${enrollment.classes.name} · ${period}`
                  : "Moyennes, rang et bulletin PDF"
              }
            />
          </>
        )}

        {isLoading ? (
          <PageLoadingState message="Chargement du bulletin…" />
        ) : !enrollment || !id ? (
          <EmptyState message="Cet élève n’est pas encore inscrit dans une classe." />
        ) : (
          <div className="max-w-2xl">
            <BulletinView
              studentId={id}
              classSectionId={enrollment.class_section_id}
              periods={periodLabels}
              period={period}
              onPeriodChange={selectPeriod}
              closedPeriods={closedLabels}
              buildPdf={buildPdf}
              fileName={`bulletin-${child?.last_name ?? "eleve"}-${filePeriod}.pdf`}
            />
          </div>
        )}
        {native ? tour.overlay : null}
      </div>
    </ParentChildGate>
  );
}

export default function EnfantBulletin() {
  return isNativeApp() ? (
    <ParentChildScreen page="bulletin">
      <EnfantBulletinInner />
    </ParentChildScreen>
  ) : (
    <EnfantBulletinInner />
  );
}
