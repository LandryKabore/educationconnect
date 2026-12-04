import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { addDays, format } from "date-fns";
import { BookOpen, CircleHelp, ListFilter } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { fetchCahierCoverage } from "@/lib/scaleApi";
import { cn } from "@/lib/utils";
import { coachTarget, useTabTour, type CoachMarkStep } from "@/native/common/CoachMarks";
import { frDate } from "@/native/eleve/kit";
import { ErrorRetry, HOME_CARD, INK, Loading, MUTED, SchoolBanner } from "./ui";

/** Android « Cahier de textes — suivi » = iOS SchoolCahierView (7 / 14 / 30 jours, par classe). */
const STEPS: CoachMarkStep[] = [
  { id: "ce.filters", icon: <ListFilter />, title: "Période et classe", message: "Les 7, 14 ou 30 derniers jours, pour toutes les classes ou une seule." },
  { id: "ce.list", icon: <BookOpen />, title: "Le suivi", message: "Pour chaque matière : l’enseignant, ses cours par semaine, le nombre de saisies et la dernière. En orange : aucune saisie sur la période." },
  { id: "ce.help", icon: <CircleHelp />, title: "Revoir ce guide", message: "Touchez ce bouton à tout moment pour relancer la visite." },
];

const SELECT =
  "min-h-11 max-w-[60%] rounded-[6px] bg-transparent text-right text-[15px] font-medium text-[#0f766e] outline-none dark:text-teal-300";

export default function SchoolCahierNative() {
  const { schoolId } = useAuth();
  const [days, setDays] = useState(14);
  const [classFilter, setClassFilter] = useState("");
  const to = format(new Date(), "yyyy-MM-dd");
  const from = format(addDays(new Date(), -days), "yyyy-MM-dd");
  const { data = [], isLoading, isError, error, refetch } = useQuery({
    queryKey: ["cahier-couverture", schoolId, from, to],
    enabled: !!schoolId,
    queryFn: () => fetchCahierCoverage(schoolId!, from, to),
  });
  const tour = useTabTour("cahier-ecole", STEPS);
  useEffect(() => {
    if (!isLoading) tour.autoStartOnce();
  }, [isLoading, tour]);

  const classes = useMemo(() => {
    const m = new Map<string, string>();
    data.forEach((r) => m.set(r.classId, r.className));
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1], "fr", { numeric: true }));
  }, [data]);
  const shown = data.filter((r) => !classFilter || r.classId === classFilter);
  const empty = shown.filter((r) => r.entries === 0).length;

  return (
    <div className="space-y-3.5 pb-8">
      <SchoolBanner
        title="Cahier de textes — suivi"
        titleSize={24}
        subtitle="Quels enseignants remplissent le cahier de textes de leur classe."
        onHelp={tour.start}
        helpCoach="ce.help"
      />
      <section className={cn(HOME_CARD, "divide-y divide-[#e2e8f0] px-4 py-1 dark:divide-[var(--border)]")} {...coachTarget("ce.filters")}>
        <label className="flex items-center justify-between gap-3">
          <span className={cn("text-[15px]", INK)}>Période</span>
          <select className={SELECT} value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Période">
            <option value={7}>7 derniers jours</option>
            <option value={14}>14 derniers jours</option>
            <option value={30}>30 derniers jours</option>
          </select>
        </label>
        <label className="flex items-center justify-between gap-3">
          <span className={cn("text-[15px]", INK)}>Classe</span>
          <select className={SELECT} value={classFilter} onChange={(e) => setClassFilter(e.target.value)} aria-label="Classe">
            <option value="">Toutes les classes</option>
            {classes.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
      </section>
      {isLoading ? (
        <Loading />
      ) : isError ? (
        <ErrorRetry text={error instanceof Error ? error.message : "Le suivi n’a pas pu être chargé."} onRetry={() => void refetch()} />
      ) : shown.length === 0 ? (
        <p className={cn(HOME_CARD, "p-4 text-[15px]", MUTED)} {...coachTarget("ce.list")}>
          Aucune matière affectée à un enseignant : le suivi apparaîtra quand les enseignants seront affectés aux classes.
        </p>
      ) : (
        <>
          <p className="text-[15px]">
            {empty > 0 ? (
              <>
                <b className="text-[#b45309] dark:text-amber-300">{empty}</b>
                <span className={MUTED}> matière{empty > 1 ? "s" : ""} sans aucune saisie sur la période.</span>
              </>
            ) : (
              <span className="text-[#059669] dark:text-emerald-300">Toutes les matières ont au moins une saisie sur la période.</span>
            )}
          </p>
          <ul className={cn(HOME_CARD, "divide-y divide-[#e2e8f0] dark:divide-[var(--border)]")} {...coachTarget("ce.list")}>
            {shown.map((r, i) => (
              <li key={`${r.classId}-${r.subjectId}-${i}`} className="flex items-start gap-2.5 px-4 py-2.5">
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className={cn("text-[15px]", INK)}>
                    <b className="font-semibold">{r.className}</b> · {r.subject}
                  </p>
                  <p className={cn("text-[12px]", MUTED)}>
                    {[r.teacher ?? "—", r.slotsPerWeek > 0 ? `${r.slotsPerWeek} cours / semaine` : null].filter(Boolean).join(" · ")}
                  </p>
                  <p className={cn("text-[12px]", MUTED)}>{r.lastDate ? `Dernière saisie : ${frDate(r.lastDate.slice(0, 10), "d MMM yyyy")}` : "Aucune saisie"}</p>
                </div>
                <span
                  className={cn(
                    "flex min-h-7 min-w-[34px] items-center justify-center rounded-[6px] text-[15px] font-bold tabular-nums",
                    r.entries === 0 ? "bg-[#fffbeb] text-[#b45309] dark:bg-amber-500/15 dark:text-amber-300" : "bg-[#ecfdf5] text-[#059669] dark:bg-emerald-500/15 dark:text-emerald-300",
                  )}
                  aria-label={`${r.entries} saisie${r.entries > 1 ? "s" : ""}`}
                >
                  {r.entries}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {tour.overlay}
    </div>
  );
}
