import { useEffect, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { fr } from "date-fns/locale";
import { BarChart3, CalendarDays, CircleHelp, Users } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { EXIT_REASONS, FAMILY_LEVELS, fetchSchoolStatistics, type SchoolStatistics } from "@/lib/scaleApi";
import { cn } from "@/lib/utils";
import { coachTarget, useTabTour, type CoachMarkStep } from "@/native/common/CoachMarks";
import { FullViewLink, useSchoolYears } from "./kit";
import { ErrorRetry, HOME_CARD, INK, Loading, MUTED, SUBTLE, SchoolBanner } from "./ui";

/** Android « Statistiques » = iOS SchoolStatisticsView (effectif, par niveau, par classe, âges, sorties). */
const STEPS: CoachMarkStep[] = [
  { id: "st.totals", icon: <Users />, title: "Effectif", message: "Les élèves en classe, garçons et filles, et ceux sortis de l’école cette année." },
  { id: "st.levels", icon: <BarChart3 />, title: "Par niveau et par classe", message: "Effectifs, taux de réussite indicatif (moyenne annuelle ≥ 10) et moyenne ; par classe, les absences et retards." },
  { id: "st.help", icon: <CircleHelp />, title: "Revoir ce guide", message: "Touchez ce bouton à tout moment pour relancer la visite." },
];
const SKY = "#0369a1";
const ROSE = "#be123c";
const pct = (a: number, b: number) => (b > 0 ? `${Math.round((a / b) * 100)} %` : "—");
const avg = (n: number | null | undefined) => (n == null ? "—" : n.toFixed(2).replace(".", ","));
const levelOrder = (g: string | null) => {
  const i = FAMILY_LEVELS.findIndex((l) => l.value === g);
  return i === -1 ? 99 : i;
};
const levelLabel = (g: string | null) => (g ? FAMILY_LEVELS.find((l) => l.value === g)?.label ?? g : "Niveau non précisé");

export default function SchoolStatisticsNative() {
  const { schoolId, schools } = useAuth();
  const [yearId, setYearId] = useState("");
  const { data: years = [] } = useSchoolYears();
  const q = useQuery({
    queryKey: ["statistiques", schoolId, yearId],
    enabled: !!schoolId,
    retry: false,
    queryFn: () => fetchSchoolStatistics(schoolId!, yearId || null),
  });
  const s = q.data as SchoolStatistics | undefined;
  const loading = q.isLoading || (q.isFetching && !s);
  const ready = !loading;
  const errObj = q.error as { code?: string; message?: string } | null;
  const isTimeout = errObj?.code === "57014" || /timeout/i.test(errObj?.message ?? "");
  const errorText = isTimeout
    ? "Le calcul des statistiques a expiré pour cet établissement. Veuillez réessayer."
    : "Les statistiques n’ont pas pu être chargées.";
  const tour = useTabTour("statistiques-ecole", STEPS);
  useEffect(() => {
    if (ready && s?.year) tour.autoStartOnce();
  }, [ready, s, tour]);
  const school = schools.find((x) => x.id === schoolId)?.name ?? schools[0]?.name ?? "École";
  const t = s?.totals;
  const students = t?.students ?? 0;

  return (
    <div className="space-y-3.5 pb-8">
      <SchoolBanner title="Statistiques annuelles" titleSize={24} subtitle={school + (s?.year?.label ? ` · année ${s.year.label}` : "")} onHelp={tour.start} helpCoach="st.help">
        {years.length > 1 ? (
          <label className="relative inline-flex min-h-10 items-center gap-1.5 rounded-[6px] border border-white/40 bg-white/15 px-3 text-[15px] font-semibold text-white">
            <CalendarDays className="h-4 w-4" />
            {years.find((y) => y.id === yearId)?.label ?? "Année en cours"}
            <select aria-label="Année" value={yearId} onChange={(e) => setYearId(e.target.value)} className="absolute inset-0 opacity-0">
              <option value="">Année en cours</option>
              {years.map((y) => (
                <option key={y.id} value={y.id}>
                  {y.label}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </SchoolBanner>
      {loading ? (
        <Loading />
      ) : q.isError ? (
        <ErrorRetry text={errorText} onRetry={() => void q.refetch()} />
      ) : !s?.year ? (
        <p className={cn("text-[15px]", MUTED)}>Aucune année scolaire n’est définie. Créez-en une dans « Années scolaires ».</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2.5" {...coachTarget("st.totals")}>
            <Tile label="Élèves en classe" value={students} hint={`${t?.classes ?? 0} classe(s)`} className={INK} />
            <Tile label="Garçons" value={t?.male ?? 0} hint={pct(t?.male ?? 0, students)} color={SKY} />
            <Tile label="Filles" value={t?.female ?? 0} hint={pct(t?.female ?? 0, students)} color={ROSE} />
            <Tile label="Sexe non renseigné" value={t?.unknownSex ?? 0} className={(t?.unknownSex ?? 0) > 0 ? "text-[#b45309] dark:text-amber-300" : MUTED} />
            <Tile label="Sortis de l’école" value={s.departures?.total ?? 0} hint="Non comptés dans l’effectif" className={INK} />
          </div>
          <Section title="Par niveau" coach="st.levels">
            {(s.byLevel ?? [])
              .slice()
              .sort((a, b) => levelOrder(a.grade) - levelOrder(b.grade) || levelLabel(a.grade).localeCompare(levelLabel(b.grade)))
              .map((l) => (
                <Row key={l.grade ?? "-"} title={levelLabel(l.grade)} meta={`${l.classes} classe${l.classes > 1 ? "s" : ""} · ${l.total} élèves`}>
                  <Pairs items={[["Garçons", l.male], ["Filles", l.female], ["Admis*", pct(l.passed, l.graded)], ["Moyenne", avg(l.average)]]} />
                  <Pairs items={[["dont garçons", pct(l.passedMale, l.gradedMale)], ["dont filles", pct(l.passedFemale, l.gradedFemale)]]} />
                </Row>
              ))}
            {s.results ? (
              <Row title="Total école" bold>
                <Pairs items={[["Admis*", pct(s.results.passed, s.results.graded)], ["dont garçons", pct(s.results.passedMale, s.results.gradedMale)], ["dont filles", pct(s.results.passedFemale, s.results.gradedFemale)], ["Moyenne", avg(s.results.average)]]} />
              </Row>
            ) : null}
          </Section>
          <Note>* Taux de réussite indicatif : élèves dont la moyenne annuelle est d’au moins 10/20, parmi ceux qui ont des notes. La décision officielle de passage reste celle du conseil de classe.</Note>
          <Section title="Par classe">
            {(s.byClass ?? [])
              .slice()
              .sort((a, b) => levelOrder(a.grade) - levelOrder(b.grade) || a.name.localeCompare(b.name, "fr", { numeric: true }))
              .map((c) => (
                <Row key={c.classId} title={c.name} meta={`${c.total} élèves`}>
                  <Pairs items={[["Garçons", c.male], ["Filles", c.female], ["Absences", c.absent], ["Retards", c.late]]} />
                  <Pairs items={[["Admis*", pct(c.passed, c.graded)], ["Moyenne", avg(c.average)]]} />
                </Row>
              ))}
          </Section>
          <Note>Absences et retards : nombre de fois marqués dans les présences depuis le début de l’année (pas un pourcentage).</Note>
          <Section title="Âges des élèves">
            <div className="space-y-1.5 px-4 pb-4">
              {!(s.ages ?? []).length ? <p className={cn("text-[15px]", SUBTLE)}>Aucune date de naissance renseignée.</p> : null}
              {(() => {
                const ages = s.ages ?? [];
                const peak = Math.max(1, ...ages.map((a) => a.male + a.female + a.unknownSex));
                return ages.map((a) => (
                  <div key={a.age} className="flex items-center gap-2">
                    <span className={cn("w-[50px] shrink-0 text-[12px]", MUTED)}>{a.age} ans</span>
                    <span className="flex h-3 flex-1 overflow-hidden rounded-[3px]">
                      <span style={{ width: `${(a.male / peak) * 100}%`, background: SKY }} />
                      <span style={{ width: `${(a.female / peak) * 100}%`, background: ROSE }} />
                      <span className="bg-[#94a3b8]" style={{ width: `${(a.unknownSex / peak) * 100}%` }} />
                    </span>
                    <span className={cn("w-[30px] shrink-0 text-right text-[12px] font-semibold tabular-nums", INK)}>{a.male + a.female + a.unknownSex}</span>
                  </div>
                ));
              })()}
              <div className="flex gap-3 pt-1">
                {[[SKY, "Garçons"], [ROSE, "Filles"], ["#94a3b8", "Non précisé"]].map(([c, l]) => (
                  <span key={l} className={cn("flex items-center gap-1 text-[11px]", MUTED)}>
                    <span className="h-2 w-2 rounded-full" style={{ background: c }} /> {l}
                  </span>
                ))}
              </div>
            </div>
          </Section>
          <Section title="Sorties de l’école">
            <div className="space-y-2 px-4 pb-4">
              {s.departures && s.departures.total > 0 ? (
                <>
                  <p className={cn("text-[15px]", INK)}>
                    {s.departures.total} sortie(s) : {s.departures.male} garçon(s), {s.departures.female} fille(s)
                    {s.departures.unknownSex > 0 ? `, ${s.departures.unknownSex} non précisé` : ""}.
                  </p>
                  {EXIT_REASONS.filter((r) => (s.departures!.byReason[r.value] ?? 0) > 0).map((r) => (
                    <div key={r.value} className="flex justify-between">
                      <span className={cn("text-[15px]", INK)}>{r.label}</span>
                      <span className={cn("text-[12px] font-bold", MUTED)}>{s.departures!.byReason[r.value]}</span>
                    </div>
                  ))}
                </>
              ) : (
                <p className={cn("text-[15px]", SUBTLE)}>Aucun élève sorti cette année.</p>
              )}
            </div>
          </Section>
          <p className={cn("text-[11px]", SUBTLE)}>Édité le {format(new Date(), "d MMMM yyyy", { locale: fr })}</p>
          <FullViewLink>Export Excel, impression et identités à compléter</FullViewLink>
        </>
      )}
      {tour.overlay}
    </div>
  );
}

function Tile({ label, value, hint, color, className }: { label: string; value: number; hint?: string; color?: string; className?: string }) {
  return (
    <div className={cn(HOME_CARD, "space-y-1 p-3")}>
      <p className={cn("line-clamp-2 text-[10px] font-semibold uppercase tracking-[0.5px]", MUTED)}>{label}</p>
      <p className={cn("text-[28px] font-bold tabular-nums", className)} style={color ? { color } : undefined}>
        {value}
      </p>
      {hint ? <p className={cn("text-[11px]", MUTED)}>{hint}</p> : null}
    </div>
  );
}
function Section({ title, children, coach }: { title: string; children: ReactNode; coach?: string }) {
  return (
    <section className={cn(HOME_CARD, "overflow-hidden")} {...(coach ? coachTarget(coach) : {})}>
      <p className={cn("p-4 text-[17px] font-semibold", INK)}>{title}</p>
      {children}
    </section>
  );
}
function Row({ title, meta, bold, children }: { title: string; meta?: string; bold?: boolean; children: ReactNode }) {
  return (
    <div className="space-y-1.5 border-t border-[#e2e8f0] px-4 py-2.5 dark:border-[var(--border)]">
      <div className="flex items-baseline justify-between">
        <span className={cn("text-[15px]", bold ? "font-bold" : "font-semibold", INK)}>{title}</span>
        {meta ? <span className={cn("text-[12px]", MUTED)}>{meta}</span> : null}
      </div>
      {children}
    </div>
  );
}
function Pairs({ items }: { items: [string, string | number][] }) {
  return (
    <div className="grid grid-cols-4 gap-1.5">
      {items.map(([l, v]) => (
        <span key={l}>
          <span className={cn("block text-[10px]", MUTED)}>{l}</span>
          <span className={cn("block text-[12px] font-semibold tabular-nums", INK)}>{v}</span>
        </span>
      ))}
    </div>
  );
}
function Note({ children }: { children: ReactNode }) {
  return <p className={cn("px-1 text-[11px]", MUTED)}>{children}</p>;
}
