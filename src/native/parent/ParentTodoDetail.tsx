import { Link, useParams } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { ScreenSkeleton } from "@/components/Skeleton";
import { QueryError } from "@/components/QueryError";
import { WriteToSchoolButton } from "@/native/common/WriteToSchoolButton";
import { HOME_CARD, INK, MUTED, SUBTLE, capitalize, fmtNumber, frDate, plain, subjectBorder } from "@/native/eleve/kit";
import { deName, ParentChildScreen, useChildView } from "./child";
import { scoreOn20 } from "./data";
import { useParentChildHome } from "./ParentHomeNative";

/**
 * iOS ParentTodoDetailView: the precise list behind a « Voir » of the parent home « À faire » —
 * notes sous 6/20 des 14 derniers jours, or absences non justifiées des 30 derniers jours with
 * « Écrire à l’école » pre-filled (only the administration can justify an absence).
 */
const TYPE_LABEL: Record<string, string> = { interrogation: "Interrogation", devoir: "Exercice", examen: "Examen", composition: "Composition" };

function Detail({ kind }: { kind: "notes" | "absences" }) {
  const child = useChildView()!;
  const name = child.firstName;
  const { data: home, isLoading, isError, refetch } = useParentChildHome(child.id);
  if (isLoading) return <ScreenSkeleton variant="list" label="Chargement…" />;
  if (isError || !home) return <QueryError message="Impossible de charger le détail." onRetry={() => void refetch()} />;

  const grades = home.lowGrades;
  const absences = home.recentAbsences;
  const isGrades = kind === "notes";
  const title = isGrades
    ? `${grades.length} note${grades.length > 1 ? "s" : ""} à retravailler`
    : `${absences.length} absence${absences.length > 1 ? "s" : ""} non justifiée${absences.length > 1 ? "s" : ""}`;
  const lines = absences.map((a) => `– ${frDate(a.date, "EEEE d MMMM")} (${a.matieres?.name ?? "cours"})`);
  const subject = absences.length === 1 ? `Absence ${deName(name)} du ${frDate(absences[0]!.date, "d MMMM")}` : `Absences ${deName(name)}`;
  const message =
    (absences.length === 1
      ? `Bonjour,\n\nJe vous écris au sujet de l’absence ${deName(name)} :`
      : `Bonjour,\n\nJe vous écris au sujet des absences ${deName(name)} :`) +
    `\n${lines.join("\n")}\n\nMotif : \n\nMerci et bonne journée.`;

  return (
    <div className="space-y-4 pb-8 pt-1">
      <div className="space-y-1">
        <h1 className={cn("text-[24px] font-bold tracking-[-0.3px]", INK)}>{title}</h1>
        <p className={cn("text-[15px]", MUTED)}>
          {isGrades
            ? `Notes ${deName(name)} sous 6/20 ces 14 derniers jours. Un petit coup de pouce à la maison l’aidera à remonter !`
            : `Absences ${deName(name)} ces 30 derniers jours que l’école n’a pas encore justifiées.`}
        </p>
      </div>

      <div className={cn(HOME_CARD, "overflow-hidden")}>
        {(isGrades ? grades : absences).length === 0 ? (
          <p className={cn("px-4 py-6 text-center text-[15px]", MUTED)}>{isGrades ? "Aucune note à retravailler." : "Aucune absence à justifier."}</p>
        ) : null}
        {isGrades
          ? grades.map((g, i) => {
              const on20 = scoreOn20(g);
              const date = g.evaluations?.eval_date ?? g.created_at;
              return (
                <div key={g.id} className={cn("flex items-stretch gap-3 px-3.5 py-3", i > 0 && "border-t border-[#e2e8f0] dark:border-[var(--border)]")}>
                  <span className="w-1 shrink-0 rounded-[2px]" style={{ background: subjectBorder(g.matieres?.name) }} />
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className={cn("text-[15px] font-semibold", INK)}>{g.matieres?.name ?? "Matière"}</p>
                    <p className={cn("text-[12px]", MUTED)}>
                      {[g.evaluations?.type ? TYPE_LABEL[g.evaluations.type] ?? g.evaluations.type : null, g.evaluations?.title, date ? frDate(date.slice(0, 10), "EEE d MMM") : null, g.period_label]
                        .filter((x) => x && String(x).trim())
                        .join(" · ")}
                    </p>
                    {g.comment?.trim() ? <p className={cn("line-clamp-2 text-[12px] italic", MUTED)}>« {g.comment.trim()} »</p> : null}
                  </div>
                  <div className="shrink-0 text-right">
                    <p>
                      <span className="text-[20px] font-bold tabular-nums text-[#78350f] dark:text-amber-300">{g.score != null ? plain(g.score) : "—"}</span>
                      <span className={cn("text-[12px] font-semibold", SUBTLE)}>/{g.max_score != null ? plain(g.max_score) : "—"}</span>
                    </p>
                    {on20 != null && g.max_score !== 20 ? <p className={cn("text-[11px]", MUTED)}>soit {fmtNumber(on20, 1)}/20</p> : null}
                  </div>
                </div>
              );
            })
          : absences.map((a, i) => (
              <div key={a.id} className={cn("flex items-center gap-3 px-3.5 py-3", i > 0 && "border-t border-[#e2e8f0] dark:border-[var(--border)]")}>
                <div className="w-9 shrink-0 text-center">
                  <p className={cn("text-[20px] font-bold tabular-nums leading-none", INK)}>{frDate(a.date, "d")}</p>
                  <p className={cn("text-[10px] font-semibold uppercase", MUTED)}>{frDate(a.date, "MMM")}</p>
                </div>
                <span className="w-1 self-stretch rounded-[2px]" style={{ background: subjectBorder(a.matieres?.name) }} />
                <div className="min-w-0 flex-1">
                  <p className={cn("text-[15px] font-semibold", INK)}>{a.matieres?.name ?? "Cours"}</p>
                  <p className={cn("text-[12px]", MUTED)}>{capitalize(frDate(a.date, "EEEE d MMMM"))}</p>
                  {a.note ? <p className={cn("line-clamp-2 text-[12px]", MUTED)}>{a.note}</p> : null}
                </div>
                <span className="shrink-0 rounded-[4px] bg-[#ffe4e6] px-2 py-1 text-[11px] font-bold text-[#9f1239]">Absent</span>
              </div>
            ))}
      </div>

      {!isGrades && absences.length > 0 ? (
        <div className={cn(HOME_CARD, "space-y-1.5 p-4")}>
          <p className={cn("text-[17px] font-semibold", INK)}>Une absence à justifier ?</p>
          <p className={cn("text-[15px]", MUTED)}>Écrivez à l’école : seule l’administration peut justifier une absence.</p>
          <div className="pt-1.5">
            <WriteToSchoolButton subject={subject} message={message} />
          </div>
        </div>
      ) : null}

      <Link
        to={`/enfants/${child.id}/${isGrades ? "notes" : "presences"}`}
        className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-[6px] bg-[#0f766e] px-3 text-[15px] font-semibold text-white"
      >
        {isGrades ? "Voir toutes les notes" : "Voir toutes les présences"} <ChevronRight className="h-4 w-4" />
      </Link>
    </div>
  );
}

/** Route /enfants/:id/a-faire/:kind (Android only). */
export default function ParentTodoDetail() {
  const { kind } = useParams<{ kind: string }>();
  const k = kind === "notes" ? "notes" : "absences";
  return (
    <ParentChildScreen page={`a-faire/${k}`}>
      <Detail kind={k} />
    </ParentChildScreen>
  );
}
