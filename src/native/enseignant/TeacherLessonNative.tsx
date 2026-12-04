import type { ReactNode } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { BookMarked, BookOpen, ChevronRight, ClipboardList, ListChecks, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import { HOME_CARD, INK, MUTED, capitalize, frDate, frTime, minutesOf, nowMinutes, subjectBorder, todayIso } from "@/native/eleve/kit";
import { useTeacherSnapshot } from "./hooks";
import { EmptyNote, Spinner, TONE, go } from "./ui";

/** Android lesson sheet = iOS TeacherLessonView (opened from the timetable): appel, cahier, exercices, évaluations. */
export default function TeacherLessonNative() {
  const { slotId } = useParams();
  const [params] = useSearchParams();
  const date = params.get("date") ?? todayIso();
  const { data: s, isLoading } = useTeacherSnapshot();
  if (isLoading) return <Spinner />;
  const slot = s?.slots.find((x) => x.id === slotId);
  if (!slot) return <EmptyNote text="Ce cours n’est plus dans votre emploi du temps." />;

  const className = slot.classes?.name ?? "Classe";
  const subjectName = slot.matieres?.name ?? "Cours";
  const classId = slot.class_section_id ?? "";
  const subjectId = slot.subject_id ?? "";
  const today = todayIso();
  const now = nowMinutes();
  const startMin = minutesOf(slot.start_time);
  const endMin = minutesOf(slot.end_time);
  const started = date < today || (date === today && now >= startMin);
  const live = date === today && now >= startMin && now < endMin;
  const over = date < today || (date === today && now >= endMin);

  return (
    <div className="space-y-4 pb-8">
      <section className={cn(HOME_CARD, "space-y-2.5 p-4")}>
        <div className="flex items-center gap-2">
          <span
            className={cn(
              "rounded-[6px] px-2 py-1 text-[11px] font-bold tracking-[0.5px]",
              live ? "bg-[#4b8f4a] text-white" : over ? TONE.slate : TONE.brand,
            )}
          >
            {live ? "EN COURS" : over ? "TERMINÉ" : "À VENIR"}
          </span>
          <span className={cn("text-[12px] font-semibold", MUTED)}>{capitalize(frDate(date, "EEE d MMM"))}</span>
        </div>
        <div className="flex items-start gap-3">
          <span className="h-12 w-1 shrink-0 rounded-[2px]" style={{ background: subjectBorder(className) }} />
          <div className="min-w-0">
            <h1 className={cn("text-[22px] font-bold", INK)}>{className}</h1>
            <p className={cn("text-[15px]", MUTED)}>{`${subjectName} · ${frTime(slot.start_time)} – ${frTime(slot.end_time)}`}</p>
          </div>
        </div>
      </section>

      <section className={cn(HOME_CARD, "overflow-hidden")}>
        <Action
          icon={<ListChecks />}
          title="Faire l’appel"
          hint={started ? "Présents, absents et retards de ce cours." : "Possible dès le début du cours."}
          primary={(started && !over) || (over && date === today)}
          to={started ? go.appel(classId, subjectId, date) : undefined}
        />
        <Action
          icon={<BookOpen />}
          title={over ? "Remplir le cahier de textes" : "Préparer le cahier de textes"}
          hint="Ce qui a été vu en cours et le travail à faire."
          primary={over}
          to={go.cahier(classId, subjectId, date)}
        />
        <Action icon={<BookMarked />} title="Exercices de maison" hint="Le travail à faire à la maison et sa date." to="/exercices-maison" />
        <Action icon={<ClipboardList />} title="Évaluations & notes" hint="Interrogations de la classe et notes à saisir." to={`/devoirs?classe=${classId}`} />
      </section>

      <Link
        to={go.classHub(classId)}
        className={cn("flex min-h-11 w-full items-center justify-center gap-2 rounded-[6px] border border-[#cbd5e1] bg-white text-[15px] font-semibold dark:border-[var(--border)] dark:bg-[var(--surface)]", INK)}
      >
        <Users className="h-4 w-4" /> {`Ouvrir la classe ${className}`}
      </Link>
    </div>
  );
}

function Action({ icon, title, hint, primary, to }: { icon: ReactNode; title: string; hint: string; primary?: boolean; to?: string }) {
  const body = (
    <>
      <span
        className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-[6px] [&>svg]:h-4 [&>svg]:w-4", primary ? "bg-[#0f766e] text-white" : TONE.brand)}
      >
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn("block text-[15px] font-semibold", INK)}>{title}</span>
        <span className={cn("block text-[12px]", MUTED)}>{hint}</span>
      </span>
      <ChevronRight className="h-4 w-4 text-[#94a3b8]" />
    </>
  );
  const cls = "flex min-h-11 items-center gap-3 border-t border-[#e2e8f0] px-4 py-3 first:border-t-0 dark:border-[var(--border)]";
  return to ? (
    <Link to={to} className={cls}>
      {body}
    </Link>
  ) : (
    <div className={cn(cls, "opacity-45")} aria-disabled>
      {body}
    </div>
  );
}
