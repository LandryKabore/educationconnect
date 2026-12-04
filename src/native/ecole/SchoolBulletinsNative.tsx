import { useEffect, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { ChevronLeft, CircleHelp, FileText, Search } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import { buildBulletinPdf } from "@/lib/bulletinData";
import { ANNUAL_PERIOD_LABEL, TRIMESTER_PERIODS } from "@/lib/averages";
import { useGradingPeriodState } from "@/hooks/useGradingPeriodState";
import { fetchStudentsPage, type StudentPageRow } from "@/lib/scaleApi";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useNativeBack } from "@/lib/nativeBack";
import type { School } from "@/lib/types";
import { cn, personName } from "@/lib/utils";
import { BulletinView } from "@/components/BulletinView";
import { coachTarget, useTabTour, type CoachMarkStep } from "@/native/common/CoachMarks";
import { usePushFocus } from "@/native/common/push";
import { FullViewLink, Initials, PickerLine, SearchRow, useSchoolClasses } from "./kit";
import { HOME_CARD, INK, Loading, MUTED, SchoolBanner, plural } from "./ui";

/** Android « Bulletins » = iOS SchoolBulletinsView (recherche d’élève, puis son bulletin à l’écran + PDF officiel). */
const STEPS: CoachMarkStep[] = [
  { id: "bu.search", icon: <Search />, title: "Trouver un élève", message: "Cherchez par nom, prénom ou matricule, dans toutes les classes ou une seule." },
  { id: "bu.list", icon: <FileText />, title: "Le bulletin", message: "Touchez un élève : son bulletin par Trimestre ou pour l’année, tel que le voient l’élève et ses parents, avec le PDF officiel." },
  { id: "bu.help", icon: <CircleHelp />, title: "Revoir ce guide", message: "Touchez ce bouton à tout moment pour relancer la visite." },
];
const PERIODS = [...TRIMESTER_PERIODS, ANNUAL_PERIOD_LABEL] as const;

export default function SchoolBulletinsNative() {
  const { schoolId } = useAuth();
  const [classId, setClassId] = useState("");
  const [search, setSearch] = useState("");
  const q = useDebouncedValue(search.trim(), 350);
  const [open, setOpen] = useState<StudentPageRow | null>(null);
  const { data: classes = [] } = useSchoolClasses();
  const listQ = useInfiniteQuery({
    queryKey: ["bulletin-students", schoolId, "ios", classId, q],
    enabled: !!schoolId,
    initialPageParam: 0,
    queryFn: ({ pageParam }) => fetchStudentsPage(schoolId!, { classId, search: q, limit: 80, offset: pageParam }),
    getNextPageParam: (last, all) => {
      const n = all.reduce((k, p) => k + p.rows.length, 0);
      return n < last.total ? n : undefined;
    },
  });
  const rows = listQ.data?.pages.flatMap((p) => p.rows) ?? [];
  const total = listQ.data?.pages[0]?.total ?? 0;
  const ready = !listQ.isLoading;
  const tour = useTabTour("bulletins-ecole", STEPS);
  useEffect(() => {
    if (ready && !open) tour.autoStartOnce();
  }, [ready, tour, open]);
  // « période clôturée » push: just land on the list (iOS opens Bulletins)
  usePushFocus(["periode"], true, () => null);

  if (open) return <BulletinBoard student={open} onBack={() => setOpen(null)} />;
  if (!ready) return <Loading />;
  return (
    <div className="space-y-3.5 pb-8">
      <SchoolBanner title="Bulletins" subtitle="Recherchez un élève (toutes classes, ou filtrez par classe), puis téléchargez le PDF." onHelp={tour.start} helpCoach="bu.help" />
      <section className={cn(HOME_CARD, "space-y-1 px-4 pb-1 pt-3")} {...coachTarget("bu.search")}>
        <SearchRow value={search} onChange={setSearch} placeholder="Nom, prénom, matricule…" />
        <PickerLine label="Classe" value={classId} onChange={setClassId} options={[{ value: "", label: "Toutes les classes" }, ...classes.map((c) => ({ value: c.id, label: c.name }))]} />
      </section>
      <p className={cn("px-1 text-[12px]", MUTED)}>Bulletin A4 officiel : moyenne, total, rang et appréciation automatique par matière ; mention et appréciation du conseil selon la moyenne générale.</p>
      {listQ.error ? <p className="text-[15px] text-[#d4372e]">{(listQ.error as Error).message}</p> : null}
      <section className={cn(HOME_CARD, "overflow-hidden")} {...coachTarget("bu.list")}>
        <p className={cn("p-4 text-[15px] font-semibold", INK)}>{plural(total, "élève")}</p>
        {rows.length === 0 ? (
          <p className={cn("px-4 pb-4 text-[15px]", MUTED)}>{search.trim() ? `Aucun élève ne correspond à « ${search.trim()} ».` : "Aucun élève dans cette classe."}</p>
        ) : (
          <ul className="divide-y divide-[#e2e8f0] border-t border-[#e2e8f0] dark:divide-[var(--border)] dark:border-[var(--border)]">
            {rows.map((r) => (
              <li key={r.id}>
                <button type="button" onClick={() => setOpen(r)} className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left">
                  <Initials first={r.first_name} last={r.last_name} />
                  <span className="min-w-0 flex-1">
                    <span className={cn("block truncate text-[15px] font-semibold", INK)}>{personName(r.first_name, r.last_name) || "Élève"}</span>
                    <span className={cn("block truncate text-[12px]", MUTED)}>{[r.className ?? "Sans classe", r.matricule].filter(Boolean).join(" · ")}</span>
                  </span>
                  <FileText className="h-4 w-4 shrink-0 text-[#0f766e] dark:text-teal-300" />
                </button>
              </li>
            ))}
          </ul>
        )}
        {listQ.hasNextPage ? (
          <button type="button" disabled={listQ.isFetchingNextPage} onClick={() => void listQ.fetchNextPage()} className="min-h-11 w-full border-t border-[#e2e8f0] text-[15px] font-semibold text-[#0f766e] dark:border-[var(--border)] dark:text-teal-300">
            {listQ.isFetchingNextPage ? "Chargement…" : `Afficher plus (${total - rows.length} restants)`}
          </button>
        ) : null}
      </section>
      <FullViewLink>Toute la classe en .zip et registre des documents</FullViewLink>
      {tour.overlay}
    </div>
  );
}

/** iOS BulletinBoard (NavigationLink): the on-screen bulletin shared with the student and the parents, with the official PDF. */
function BulletinBoard({ student, onBack }: { student: StudentPageRow; onBack: () => void }) {
  const { schoolId, schools } = useAuth();
  const school = schools.find((s) => s.id === schoolId);
  const [enrol, setEnrol] = useState<{ classSectionId: string | null; className: string } | null>(null);
  useNativeBack(onBack, true);
  useEffect(() => {
    void (async () => {
      const { data } = await supabase.from("inscriptions").select("class_section_id, classes(name)").eq("student_id", student.id).eq("status", "active").maybeSingle();
      const e = data as { class_section_id?: string; classes?: { name: string } | null } | null;
      setEnrol({ classSectionId: e?.class_section_id ?? student.classSectionId ?? null, className: e?.classes?.name ?? student.className ?? "—" });
    })();
  }, [student]);
  const { period, selectPeriod, closedLabels } = useGradingPeriodState(PERIODS, { schoolId, classSectionId: enrol?.classSectionId ?? null });
  const name = personName(student.first_name, student.last_name) || "Élève";
  const filePeriod = period === ANNUAL_PERIOD_LABEL ? "annee" : period.replace(/\s+/g, "-");
  const buildPdf = async () => {
    if (!enrol?.classSectionId || !school) throw new Error("Cet élève n’est pas inscrit dans une classe");
    const coefficientBySubject: Record<string, number> = {};
    const { data: programme } = await supabase.from("programme_classe").select("subject_id, coefficient").eq("class_section_id", enrol.classSectionId);
    for (const row of programme ?? []) coefficientBySubject[row.subject_id as string] = Number(row.coefficient);
    return buildBulletinPdf({ school: school as School, student, classSectionId: enrol.classSectionId, className: enrol.className, periodLabel: period, coefficientBySubject });
  };
  return (
    <div className="space-y-3.5 pb-8">
      <button type="button" onClick={onBack} className="-ml-1 flex min-h-11 items-center gap-0.5 text-[17px] text-[#0f766e] dark:text-teal-300">
        <ChevronLeft className="h-5 w-5" /> Bulletins
      </button>
      <SchoolBanner title={`Bulletin · ${name}`} subtitle={enrol?.className ?? ""} titleSize={22} />
      {!enrol ? (
        <Loading />
      ) : !enrol.classSectionId ? (
        <p className={cn(HOME_CARD, "p-4 text-[15px]", MUTED)}>Cet élève n’est pas inscrit dans une classe.</p>
      ) : (
        <BulletinView
          studentId={student.id}
          classSectionId={enrol.classSectionId}
          periods={PERIODS}
          period={period}
          onPeriodChange={selectPeriod}
          closedPeriods={closedLabels}
          buildPdf={buildPdf}
          fileName={`bulletin-${student.last_name ?? "eleve"}-${filePeriod}.pdf`}
        />
      )}
    </div>
  );
}
