import { useEffect } from "react";
import { Link } from "react-router-dom";
import { BarChart3, Check, ChevronRight, Circle, CircleHelp, ListOrdered, Sparkles } from "lucide-react";
import { useSchoolSetupProgress } from "@/hooks/useSchoolSetupProgress";
import { enterSetupGuide } from "@/lib/setupGuide";
import { cn } from "@/lib/utils";
import { coachTarget, useTabTour, type CoachMarkStep } from "@/native/common/CoachMarks";
import { EmptyRow, HOME_CARD, INK, Loading, MUTED, OutlineLink, SUBTLE, SchoolBanner, SmallTag } from "./ui";

/** Android « Configuration » = iOS SchoolConfigView: the 10 steps of the web SCHOOL_SETUP_STEPS. */
const STEPS: CoachMarkStep[] = [
  { id: "config.progress", icon: <BarChart3 />, title: "Progression", message: "Les étapes obligatoires déjà faites. « Continuer » ouvre la prochaine étape à faire." },
  { id: "config.steps", icon: <ListOrdered />, title: "Les étapes", message: "À suivre dans l’ordre pour préparer l’année. Touchez une étape pour l’ouvrir ; elle passe à « Fait » toute seule." },
  { id: "config.help", icon: <CircleHelp />, title: "Revoir ce guide", message: "Touchez ce bouton à tout moment pour relancer la visite." },
];

const setupLink = (to: string) => `${to}${to.includes("?") ? "&" : "?"}setup=1`;

export default function SchoolConfigNative() {
  const { steps, progress, nextStep, isLoading, counts } = useSchoolSetupProgress();
  const tour = useTabTour("configuration-ecole", STEPS);
  useEffect(() => {
    if (counts) tour.autoStartOnce();
  }, [counts, tour]);

  if (isLoading && !counts) return <Loading />;

  return (
    <div className="space-y-4 pb-8">
      <SchoolBanner
        title="Configuration de l’école"
        subtitle="Suivez ces étapes dans l’ordre pour préparer l’année scolaire."
        onHelp={tour.start}
        helpCoach="config.help"
      />
      {!counts ? (
        <EmptyRow text="Aucune école associée à votre compte." />
      ) : (
        <>
          <section className={cn(HOME_CARD, "space-y-3 p-4")} {...coachTarget("config.progress")}>
            <p className={cn("text-[15px] font-medium", MUTED)}>Progression obligatoire</p>
            <div className="flex items-baseline gap-1.5">
              <span className={cn("text-[28px] font-bold tabular-nums", INK)}>
                {progress?.doneRequired ?? 0} / {progress?.totalRequired ?? 0}
              </span>
              <span className={cn("text-[15px]", MUTED)}>({progress?.percent ?? 0} %)</span>
              <span className="flex-1" />
              {progress?.complete ? <SmallTag tone="emerald">École prête</SmallTag> : null}
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-[#f1f5f9] dark:bg-white/[0.08]">
              <div className="h-full rounded-full bg-[#0d9488] transition-all" style={{ width: `${progress?.percent ?? 0}%` }} />
            </div>
            {!progress?.complete && nextStep ? (
              <Link
                to={setupLink(nextStep.to)}
                onClick={() => enterSetupGuide()}
                className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-[6px] bg-[#0f766e] px-3 text-[15px] font-semibold text-white"
              >
                Continuer : {nextStep.title}
                <ChevronRight className="h-4 w-4" />
              </Link>
            ) : null}
          </section>

          {progress?.complete ? (
            <section className="space-y-2.5 rounded-[6px] border border-[#059669]/30 bg-[#ecfdf5] p-4 dark:bg-emerald-500/10">
              <p className="flex items-center gap-1.5 text-[17px] font-semibold text-[#059669] dark:text-emerald-300">
                <Sparkles className="h-4 w-4" /> Configuration de base terminée
              </p>
              <p className={cn("text-[15px]", MUTED)}>
                Vous pouvez encore compléter les parents et l’emploi du temps, puis gérer les bulletins et les messages au quotidien.
              </p>
              <div className="flex gap-2">
                <OutlineLink to="/bulletins">Bulletins</OutlineLink>
                <OutlineLink to="/messages">Messages</OutlineLink>
              </div>
              <Link to="/ecole" className="flex min-h-11 w-full items-center justify-center rounded-[6px] bg-[#0f766e] text-[15px] font-semibold text-white">
                Retour à mon école
              </Link>
            </section>
          ) : null}

          <ol className="space-y-2.5" {...coachTarget("config.steps")}>
            {steps.map((step) => {
              const done = step.status === "done";
              return (
                <li key={step.id}>
                  <Link
                    to={setupLink(step.to)}
                    onClick={() => enterSetupGuide()}
                    className={cn(
                      "flex items-start gap-3 rounded-[6px] border p-3.5",
                      done
                        ? "border-[#059669]/30 bg-[#ecfdf5]/60 dark:bg-emerald-500/[0.07]"
                        : "border-[#e2e8f0] bg-white dark:border-[var(--border)] dark:bg-[var(--surface)]",
                    )}
                  >
                    <span
                      className={cn(
                        "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full",
                        done ? "bg-[#059669] text-white" : "bg-[#f1f5f9] text-[#94a3b8] dark:bg-white/[0.08]",
                      )}
                    >
                      {done ? <Check className="h-4 w-4" /> : <Circle className="h-4 w-4" />}
                    </span>
                    <span className="min-w-0 flex-1 space-y-1">
                      <span className="flex items-center gap-1.5">
                        <span className={cn("text-[12px] font-medium", SUBTLE)}>Étape {step.order}</span>
                        {done ? <SmallTag tone="emerald">Fait</SmallTag> : step.status === "optional" ? <SmallTag tone="slate">Optionnel</SmallTag> : <SmallTag tone="amber">À faire</SmallTag>}
                      </span>
                      <span className={cn("block text-[15px] font-semibold", INK)}>{step.title}</span>
                      <span className={cn("block text-[12px]", MUTED)}>{step.description}</span>
                    </span>
                    <ChevronRight className={cn("mt-2 h-4 w-4 shrink-0", SUBTLE)} />
                  </Link>
                </li>
              );
            })}
          </ol>
        </>
      )}
      {tour.overlay}
    </div>
  );
}
