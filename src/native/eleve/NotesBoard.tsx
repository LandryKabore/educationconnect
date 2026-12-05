import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowDownRight, ArrowUpRight, BookOpen, CalendarDays, ChartColumn, CircleHelp, PenLine } from "lucide-react";
import {
  ANNUAL_PERIOD_LABEL,
  bulletinMention,
  computeAnnualAverage,
  computeWeightedAverage,
  formatPassDecision,
  scoreOn20,
  TRIMESTER_PERIODS,
} from "@/lib/averages";
import { cn } from "@/lib/utils";
import type { NotesPeriodGrade } from "@/components/NotesPeriodTables";
import { coachTarget, useTabTour, type CoachMarkStep } from "@/native/common/CoachMarks";
import { deName, useChildSwitchStep, useChildView } from "@/native/parent/child";
import { focusIds, pushHighlight, usePushFocus } from "@/native/common/push";
import { fetchCurrentTrimester } from "./data";
import { BannerStat, C, EmptyCard, HOME_CARD, INK, IosBanner, MUTED, SUBTLE, fmtNumber, frDate, plain } from "./kit";

const ANNUAL = ANNUAL_PERIOD_LABEL;
const PERIODS = [...TRIMESTER_PERIODS, ANNUAL] as string[];

const TYPE_LABEL: Record<string, string> = {
  interrogation: "Interrogation",
  devoir: "Exercice de maison",
  examen: "Devoir",
  composition: "Composition",
};
const TYPE_SHORT: Record<string, string> = { interrogation: "Interro", devoir: "Exercice", examen: "Devoir", composition: "Compo" };
const TYPE_COLOR: Record<string, string> = { examen: C.rose, composition: C.emerald, interrogation: "#0284c7" };
const typeLabel = (t: string) => TYPE_LABEL[t] ?? t.charAt(0).toUpperCase() + t.slice(1);

const scoreColor = (v: number | null | undefined) =>
  v == null ? "#64748b" : v >= 14 ? C.emerald : v >= 10 ? undefined : C.rose;
const scoreFill = (v: number | null | undefined) =>
  v == null || (v >= 10 && v < 14) ? "rgba(148,163,184,0.12)" : v >= 14 ? "rgba(5,150,105,0.1)" : "rgba(225,29,72,0.08)";
const barColor = (v: number | null | undefined) => (v == null ? "transparent" : v >= 14 ? C.emerald : v >= 10 ? "#0f766e" : C.rose);

type Row = NotesPeriodGrade & { comment?: string | null; created_at?: string };

const dateOf = (g: Row) => g.evaluations?.eval_date ?? g.created_at ?? "";
const on20Of = (g: Row) => (g.is_absent || g.score == null ? null : scoreOn20(Number(g.score), Number(g.max_score) || 20));
const subjectKey = (g: Row) => g.subject_id || g.matieres?.id || g.matieres?.name || "unknown";

/**
 * Android « Mes notes » — the iOS StudentGradesView: teal banner (period average + mention + trend,
 * annual average → bulletin, number of notes), latest grade, sticky Trimestre tabs, one card per subject.
 */
export function NotesBoard({ grades, coefficientBySubject }: { grades: Row[]; coefficientBySubject: Record<string, number> }) {
  // parent: the same screen for one child (iOS StudentGradesView with childName), « vous »
  const child = useChildView();
  const sw = useChildSwitchStep("les notes", (of) => `Voilà ! La page affiche maintenant les notes ${of}. Le bouton plein, en haut, montre toujours l’enfant affiché : revenez à un autre enfant de la même façon.`);
  const { data: currentTrimester } = useQuery({ queryKey: ["eleve", "trimestre-courant"], queryFn: fetchCurrentTrimester, staleTime: 3600_000 });
  const [period, setPeriod] = useState<string>(ANNUAL);
  const [picked, setPicked] = useState(false);
  useEffect(() => {
    if (!picked && currentTrimester && PERIODS.includes(currentTrimester)) setPeriod(currentTrimester);
  }, [currentTrimester, picked]);
  const choose = (p: string) => {
    setPeriod(p);
    setPicked(true);
  };
  const isAnnual = period === ANNUAL;

  const annual = useMemo(() => computeAnnualAverage(grades, { coefficientBySubject }), [grades, coefficientBySubject]);
  const periodRows = useMemo(() => (isAnnual ? grades : grades.filter((g) => g.period_label === period)), [grades, period, isAnnual]);
  const periodAverage = isAnnual
    ? annual.annualAverage
    : annual.trimesters.find((t) => t.periodLabel === period)?.generalAverage ?? null;
  const index = (TRIMESTER_PERIODS as readonly string[]).indexOf(period);
  const previous = index > 0 ? annual.trimesters.find((t) => t.periodLabel === TRIMESTER_PERIODS[index - 1])?.generalAverage ?? null : null;
  const delta = !isAnnual && periodAverage != null && previous != null ? periodAverage - previous : null;
  const decision = formatPassDecision(annual) + (annual.complete ? "" : " · provisoire");
  const latest = useMemo(() => [...periodRows].sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""))[0], [periodRows]);

  const steps: CoachMarkStep[] = [
    { id: "notes.stats", icon: <ChartColumn />, title: "Les moyennes", message: "Ta moyenne du Trimestre choisi avec sa mention, ta moyenne de l’année (touche-la pour ton bulletin) et ton nombre de notes. Elles utilisent les coefficients de la classe, comme le bulletin." },
    { id: "notes.latest", icon: <PenLine />, title: "Dernière note", message: "Ta note la plus récente, avec sa matière et sa date." },
    { id: "notes.tabs", icon: <CalendarDays />, title: "Choisir la période", message: "Trimestre 1, 2, 3 ou l’année entière. Le chiffre indique combien de notes chaque période contient." },
    { id: "notes.subject", icon: <BookOpen />, title: "Une carte par matière", message: "Coefficient, ta moyenne dans la matière et chaque note avec sa date, son type et le commentaire de ton professeur." },
    { id: "notes.help", icon: <CircleHelp />, title: "Revoir ce guide", message: "Touche ce bouton à tout moment pour relancer la visite." },
  ];
  const parentSteps: CoachMarkStep[] = child
    ? sw.withStep([
        { id: "notes.stats", icon: <ChartColumn />, title: "Les moyennes", message: "Moyenne du Trimestre choisi avec sa mention, moyenne de l’année (touchez-la pour le bulletin) et nombre de notes. Elles utilisent les coefficients de la classe, comme le bulletin." },
        { id: "notes.latest", icon: <PenLine />, title: "Dernière note", message: `La note la plus récente publiée pour ${child.firstName}, avec sa matière et sa date.` },
        { id: "notes.tabs", icon: <CalendarDays />, title: "Choisir la période", message: "Trimestre 1, 2, 3 ou l’année entière. Le chiffre indique combien de notes chaque période contient." },
        { id: "notes.subject", icon: <BookOpen />, title: "Une carte par matière", message: `Coefficient, moyenne de la matière (${deName(child.firstName)}) et chaque note avec sa date, son type et le commentaire de l’enseignant.` },
        { id: "notes.help", icon: <CircleHelp />, title: "Revoir ce guide", message: "Touchez ce bouton à tout moment pour relancer la visite." },
      ])
    : [];
  const tour = useTabTour("notes.v3", () => (child ? parentSteps : steps), { actionDone: sw.done });
  sw.sync(tour.showing);
  useEffect(() => {
    tour.autoStartOnce();
  }, [tour]);

  // tapped « note » notification: its Trimestre, then the grade row
  const [hits, setHits] = useState<Set<string>>(new Set());
  const focused = usePushFocus(["note"], true, (f) => {
    const ids = new Set(focusIds(f, "note"));
    const found = grades.filter((g) => ids.has(g.id));
    const first = found[0];
    if (!first) return null;
    if (first.period_label && PERIODS.includes(first.period_label) && !found.some((g) => g.period_label !== first.period_label)) choose(first.period_label);
    else if (found.some((g) => g.period_label !== first.period_label)) choose(ANNUAL);
    setHits(new Set(found.map((g) => g.id)));
    return first.id;
  });
  const lit = (id: string) => focused != null && (focused === id || hits.has(id));

  const shownTrimesters = (TRIMESTER_PERIODS as readonly string[]).filter((p) => grades.some((g) => g.period_label === p));

  return (
    <div className="space-y-5 pb-8">
      <IosBanner
        eyebrow={child ? `Résultats scolaires · ${child.firstName}` : "Résultats scolaires"}
        title={child ? `Notes ${deName(child.firstName)}` : "Mes notes"}
        subtitle="Moyennes calculées avec les coefficients de la classe, comme sur le bulletin."
        onHelp={tour.start}
        helpCoach="notes.help"
      >
        <div className="flex gap-2.5" {...coachTarget("notes.stats")}>
          <BannerStat
            label={isAnnual ? "Moyenne annuelle" : period}
            value={periodAverage != null ? fmtNumber(periodAverage, 2) : "—"}
            hint={periodAverage == null ? "Pas encore de note" : isAnnual ? decision : bulletinMention(periodAverage)}
          />
          <BannerStat
            label="Moyenne annuelle"
            value={annual.annualAverage != null ? fmtNumber(annual.annualAverage, 2) : "—"}
            hint={annual.annualAverage == null ? "Pas encore de note" : decision}
            to={child ? `/enfants/${child.id}/bulletin` : "/mon-bulletin"}
          />
          <BannerStat
            label={isAnnual ? "Notes publiées" : `Notes ${period}`}
            value={String(periodRows.length)}
            hint={isAnnual ? "depuis le début de l’année" : "sur ce Trimestre"}
          />
        </div>
        {delta != null && Math.abs(delta) > 0.05 ? (
          <p className="-mt-3 inline-flex items-center gap-1 rounded-[3px] px-1 text-[11px] font-bold" style={{ background: delta > 0 ? "rgba(34,197,94,0.3)" : "rgba(239,68,68,0.3)" }}>
            {delta > 0 ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}
            {fmtNumber(Math.abs(delta), 1)} depuis {TRIMESTER_PERIODS[index - 1]}
          </p>
        ) : null}
        <div {...coachTarget("notes.latest")}>
          {latest ? (
            <div className="space-y-2.5 rounded-[6px] bg-white p-4 dark:bg-[var(--surface)]">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-[6px] px-2.5 py-[5px] text-[11px] font-bold tracking-[0.8px]" style={{ color: C.skyText, background: C.skyBg }}>
                  <PenLine className="h-3.5 w-3.5" /> DERNIÈRE NOTE
                </span>
                {dateOf(latest) ? <span className={cn("text-[12px] font-semibold", MUTED)}>{frDate(dateOf(latest).slice(0, 10), "EEEE d MMMM")}</span> : null}
              </div>
              <div className="flex items-end gap-3">
                <div className="min-w-0 flex-1">
                  <p className={cn("truncate text-[20px] font-bold", INK)}>{latest.matieres?.name ?? "Matière"}</p>
                  <p className={cn("truncate text-[15px]", MUTED)}>
                    {[latest.evaluations?.type ? typeLabel(latest.evaluations.type) : null, latest.evaluations?.title].filter(Boolean).join(" · ")}
                  </p>
                </div>
                {latest.is_absent ? (
                  <span className={cn("text-[22px] font-bold", SUBTLE)}>Absent</span>
                ) : (
                  <span className="whitespace-nowrap tabular-nums">
                    <span className={cn("text-[30px] font-bold", (on20Of(latest) ?? 20) < 10 ? "" : INK)} style={(on20Of(latest) ?? 20) < 10 ? { color: C.rose } : undefined}>
                      {plain(Number(latest.score))}
                    </span>
                    <span className={cn("text-[15px] font-semibold", SUBTLE)}>/{plain(Number(latest.max_score))}</span>
                  </span>
                )}
              </div>
            </div>
          ) : (
            <div className="rounded-[6px] bg-white/10 p-4">
              <p className="text-[11px] font-semibold tracking-[1px] text-white/70">DERNIÈRE NOTE</p>
              <p className="mt-1.5 text-[17px] font-semibold">Aucune note pour le moment</p>
            </div>
          )}
        </div>
      </IosBanner>

      <div
        className="sticky z-20 -mx-4 bg-[#f3f6f9] px-4 py-1.5 dark:bg-[var(--bg)]"
        style={{ top: "calc(52px + var(--parent-child-bar, 0px))" }}
      >
        <div className="flex gap-1 rounded-[8px] border border-[#99f6e4] bg-[#f0fdfa] p-1 dark:border-teal-500/30 dark:bg-teal-500/10" {...coachTarget("notes.tabs")}>
          {PERIODS.map((p) => {
            const active = p === period;
            const count = p === ANNUAL ? grades.length : grades.filter((g) => g.period_label === p).length;
            return (
              <button
                key={p}
                type="button"
                aria-pressed={active}
                onClick={() => choose(p)}
                className={cn(
                  "flex min-h-[46px] min-w-0 flex-1 flex-col items-center justify-center rounded-[6px] px-1",
                  active ? "bg-[#0f766e] text-white" : "text-[#115e59] dark:text-teal-200",
                )}
              >
                <span className="truncate text-[14px] font-semibold">{p}</span>
                <span className={cn("text-[11px]", active ? "text-white/80" : MUTED)}>
                  {count} note{count > 1 ? "s" : ""}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {grades.length === 0 ? (
        <EmptyCard text="Aucune note disponible." />
      ) : isAnnual ? (
        <div className="space-y-6">
          {annual.annualAverage != null ? (
            <div className="flex items-center gap-3 rounded-[8px] border border-[#99f6e4] bg-[#f0fdfa] p-4 dark:border-teal-500/30 dark:bg-teal-500/10">
              <div className="min-w-0 flex-1">
                <p className={cn("text-[15px] font-semibold", INK)}>Moyenne annuelle</p>
                <p className={cn("mt-0.5 text-[12px]", MUTED)}>
                  Moyenne des trimestres notés ({annual.trimesterCount} sur 3){annual.complete ? "" : " · provisoire"} · admis à partir de 10 / 20
                </p>
              </div>
              <div className="flex flex-col items-end gap-1">
                <span className="tabular-nums">
                  <span className={cn("text-[22px] font-bold", scoreColor(annual.annualAverage) ? "" : INK)} style={{ color: scoreColor(annual.annualAverage) }}>
                    {fmtNumber(annual.annualAverage, 2)}
                  </span>
                  <span className={cn("text-[15px] font-semibold", MUTED)}> / 20</span>
                </span>
                <span
                  className="rounded px-2 py-0.5 text-[12px] font-semibold"
                  style={annual.passed ? { color: C.emerald, background: "rgba(5,150,105,0.12)" } : { color: "#b45309", background: "rgba(255,149,0,0.12)" }}
                >
                  {formatPassDecision(annual)}
                </span>
              </div>
            </div>
          ) : null}
          {shownTrimesters.map((p) => (
            <PeriodSection key={p} label={p} list={grades.filter((g) => g.period_label === p)} coef={coefficientBySubject} markFirst={p === shownTrimesters[0]} lit={lit} />
          ))}
        </div>
      ) : periodRows.length === 0 ? (
        <EmptyCard text={`Aucune note pour ${period} pour le moment.`} />
      ) : (
        <PeriodSection label={period} list={periodRows} coef={coefficientBySubject} markFirst lit={lit} />
      )}
      {tour.overlay}
    </div>
  );
}

function PeriodSection({
  label,
  list,
  coef,
  markFirst,
  lit,
}: {
  label: string;
  list: Row[];
  coef: Record<string, number>;
  markFirst: boolean;
  lit: (id: string) => boolean;
}) {
  const result = computeWeightedAverage(list, { coefficientBySubject: coef });
  const bySubject = new Map<string, Row[]>();
  for (const g of list) bySubject.set(subjectKey(g), [...(bySubject.get(subjectKey(g)) ?? []), g]);
  const subjects: { id: string; name: string; coefficient: number; average: number | null }[] = result.subjects.length
    ? result.subjects.map((s) => ({ id: s.subjectId, name: s.subjectName, coefficient: s.coefficient, average: s.averageOn20 }))
    : [];
  // subjects with only absences are not in the weighted result
  for (const [id, rows] of bySubject) {
    if (!subjects.some((s) => s.id === id)) subjects.push({ id, name: rows[0]?.matieres?.name ?? "Matière", coefficient: coef[id] ?? 1, average: null });
  }
  return (
    <section className="space-y-3">
      <div className="flex items-baseline gap-1.5 border-b border-[#cbd5e1]/70 pb-1.5 dark:border-[var(--border)]">
        <h2 className={cn("flex-1 text-[20px] font-semibold", INK)}>{label}</h2>
        <span className={cn("text-[15px]", MUTED)}>Moyenne générale</span>
        <span className={cn("text-[20px] font-bold tabular-nums", scoreColor(result.generalAverage) ? "" : INK)} style={{ color: scoreColor(result.generalAverage) }}>
          {result.generalAverage != null ? fmtNumber(result.generalAverage, 2) : "—"}
        </span>
        <span className={cn("text-[15px]", MUTED)}>/ 20</span>
      </div>
      {subjects.map((s, i) => {
        const rows = [...(bySubject.get(s.id) ?? [])].sort((a, b) => dateOf(b).localeCompare(dateOf(a)));
        return (
          <div key={s.id} className={cn(HOME_CARD, "overflow-hidden")} {...(i === 0 && markFirst ? coachTarget("notes.subject") : {})}>
            <div className="space-y-2.5 p-3.5">
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className={cn("text-[17px] font-bold", INK)}>{s.name}</p>
                  <p className={cn("text-[12px]", MUTED)}>
                    Coef. {plain(s.coefficient)} · {rows.length} note{rows.length > 1 ? "s" : ""}
                  </p>
                </div>
                <span className="tabular-nums">
                  <span className={cn("text-[22px] font-bold", scoreColor(s.average) ? "" : INK)} style={{ color: scoreColor(s.average) }}>
                    {s.average != null ? fmtNumber(s.average, 2) : "—"}
                  </span>
                  <span className={cn("text-[12px] font-semibold", SUBTLE)}>/20</span>
                </span>
              </div>
              <div className="relative h-1.5 overflow-hidden rounded-full bg-[#f1f5f9] dark:bg-white/10">
                <div className="h-full rounded-full" style={{ width: `${Math.min(Math.max((s.average ?? 0) / 20, 0), 1) * 100}%`, background: barColor(s.average) }} />
                <span className="absolute inset-y-0 left-1/2 w-px bg-[#94a3b8]/60" />
              </div>
            </div>
            {rows.map((g) => (
              <GradeLine key={g.id} g={g} subjectName={s.name} lit={lit(g.id)} />
            ))}
          </div>
        );
      })}
    </section>
  );
}

function GradeLine({ g, subjectName, lit }: { g: Row; subjectName: string; lit: boolean }) {
  const on20 = on20Of(g);
  const date = g.evaluations?.eval_date;
  const type = g.evaluations?.type ?? "";
  const rawTitle = (g.evaluations?.title ?? "").trim();
  const title = rawTitle.toLowerCase() === subjectName.toLowerCase() ? "" : rawTitle;
  const comment = (g.comment ?? "").trim();
  return (
    <div data-push={g.id} className={cn("flex items-center gap-3 border-t border-[#e2e8f0] px-3.5 py-2.5 dark:border-[var(--border)]", pushHighlight(lit))}>
      <div className="w-10 shrink-0 text-center leading-tight">
        {date ? (
          <>
            <p className={cn("text-[15px] font-bold opacity-80", INK)}>{frDate(date, "d")}</p>
            <p className={cn("text-[11px]", MUTED)}>{frDate(date, "MMM")}</p>
          </>
        ) : (
          <p className={cn("text-[12px]", MUTED)}>—</p>
        )}
      </div>
      <div className="min-w-0 flex-1">
        {type ? (
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="shrink-0 rounded-[3px] px-1.5 py-0.5 text-[10px] font-bold uppercase" style={{ color: TYPE_COLOR[type] ?? "#64748b", background: `${TYPE_COLOR[type] ?? "#64748b"}1a` }}>
              {TYPE_SHORT[type] ?? type}
            </span>
            <span className={cn("truncate text-[15px] font-medium", INK)}>{title || typeLabel(type)}</span>
          </div>
        ) : (
          <p className={cn("text-[15px]", MUTED)}>Note</p>
        )}
        {comment ? <p className={cn("truncate text-[12px] italic", MUTED)}>« {comment} »</p> : null}
      </div>
      {g.is_absent ? (
        <span className="rounded-[6px] bg-[#fffbeb] px-2 py-1 text-[12px] font-bold text-[#92400e] dark:bg-amber-500/10 dark:text-amber-300">Absent</span>
      ) : (
        <span className="whitespace-nowrap rounded-[6px] px-2 py-1 tabular-nums" style={{ background: scoreFill(on20) }}>
          <span className={cn("text-[15px] font-bold", scoreColor(on20) ? "" : INK)} style={{ color: scoreColor(on20) }}>
            {plain(Number(g.score))}
          </span>
          <span className={cn("text-[11px] font-medium", SUBTLE)}>/{plain(Number(g.max_score))}</span>
        </span>
      )}
    </div>
  );
}
