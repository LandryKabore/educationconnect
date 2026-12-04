import { useEffect, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, BarChart3, BookOpen, CircleCheck, CircleHelp, ClipboardList, Hourglass, ListChecks, MessageSquare } from "lucide-react";
import { cn } from "@/lib/utils";
import { coachTarget, useTabTour, type CoachMarkStep } from "@/native/common/CoachMarks";
import { C, HOME_CARD, INK, MUTED, IosBanner, frTime, todayIso } from "@/native/eleve/kit";
import { buildLessons, lateLessons, typeLabel, type Lesson } from "./data";
import { useNow, useTeacherSnapshot, useUnreadMessages } from "./hooks";
import { shortDay } from "./TeacherHomeNative";
import { Spinner, TONE, Tile, go } from "./ui";

/** Android « À faire » = iOS TeacherTodoView (late roll calls, cahiers, grades, pending exams). */
const STEPS: CoachMarkStep[] = [
  { id: "todo.stats", icon: <BarChart3 />, title: "En un coup d’œil", message: "Le nombre d’appels, de cahiers et de notes qui vous attendent." },
  { id: "todo.appels", icon: <ListChecks />, title: "Appels à faire", message: "Les cours commencés ou terminés sans appel. Touchez « Faire l’appel » pour le rattraper." },
  { id: "todo.cahiers", icon: <BookOpen />, title: "Cahiers de textes", message: "Les cours terminés sans cahier de textes, des 7 derniers jours." },
  { id: "todo.notes", icon: <ClipboardList />, title: "Notes à saisir", message: "Les interrogations et examens passés dont il manque des notes." },
  { id: "todo.help", icon: <CircleHelp />, title: "Revoir ce guide", message: "Touchez ce bouton à tout moment pour relancer la visite." },
];

export function byDay(lessons: Lesson[]) {
  const today = todayIso();
  return [
    { title: "Aujourd’hui", items: lessons.filter((l) => l.date === today) },
    { title: "Jours précédents", items: lessons.filter((l) => l.date < today) },
  ].filter((g) => g.items.length > 0);
}

export default function TeacherTodoNative() {
  const now = useNow();
  const { data: s, isLoading } = useTeacherSnapshot();
  const unread = useUnreadMessages();
  const tour = useTabTour("a-faire-enseignant", STEPS);
  useEffect(() => {
    if (!isLoading) tour.autoStartOnce();
  }, [isLoading, tour]);
  if (isLoading || !s) return <Spinner />;

  const late = lateLessons(buildLessons(s, now), now);
  const appels = late.filter((l) => l.appelDue && l.appel !== "done");
  const cahiers = late.filter((l) => l.cahierDue && l.cahier !== "done");
  const total = appels.length + cahiers.length + s.ungraded.length;
  const lessonMeta = (l: Lesson) => `${shortDay(l.date)} · ${frTime(l.start)} – ${frTime(l.end)}`;

  return (
    <div className="space-y-4 pb-8">
      <IosBanner title="À faire" titleSize={26} subtitle={total === 0 ? "Tout est à jour. Bravo !" : `${total} tâche${total > 1 ? "s" : ""} en attente`} onHelp={tour.start} helpCoach="todo.help">
        <div className="flex gap-2" {...coachTarget("todo.stats")}>
          <Tile label="Appels" value={appels.length} hint="à faire" />
          <Tile label="Cahiers" value={cahiers.length} hint="à remplir" />
          <Tile label="Notes" value={s.ungraded.length} hint="à noter" />
        </div>
      </IosBanner>

      <Group coach="todo.appels" icon={<ListChecks />} title="Appels à faire" hint="Cours commencés ou terminés sans appel validé" count={appels.length} empty="Tous les appels sont faits.">
        {byDay(appels).map((g) => (
          <div key={g.title}>
            <DayHeader title={g.title} count={g.items.length} />
            {g.items.map((l) => (
              <Item key={l.id} to={go.appel(l.classId, l.subjectId, l.date)} title={`${l.subjectName} · ${l.className}`} meta={lessonMeta(l)} cta="Faire l’appel" />
            ))}
          </div>
        ))}
      </Group>

      <Group coach="todo.cahiers" icon={<BookOpen />} title="Cahiers de textes à remplir" hint="Cours terminés sans cahier de textes" count={cahiers.length} empty="Tous les cahiers sont remplis.">
        {byDay(cahiers).map((g) => (
          <div key={g.title}>
            <DayHeader title={g.title} count={g.items.length} />
            {g.items.map((l) => (
              <Item key={l.id} to={go.cahier(l.classId, l.subjectId, l.date)} title={`${l.subjectName} · ${l.className}`} meta={lessonMeta(l)} cta="Remplir" />
            ))}
          </div>
        ))}
      </Group>

      <Group coach="todo.notes" icon={<ClipboardList />} title="Notes à saisir" hint="Interrogations et examens passés sans toutes les notes" count={s.ungraded.length} empty="Toutes les notes sont saisies.">
        {s.ungraded.map((u) => {
          const e = u.evaluation;
          return (
            <Item
              key={e.id}
              to={go.grades(e.class_section_id ?? "", e.id)}
              title={e.title?.trim() || typeLabel(e.type)}
              meta={[typeLabel(e.type), e.matieres?.name, e.classes?.name, e.eval_date ? shortDay(e.eval_date) : null].filter(Boolean).join(" · ")}
              badge={`${u.missing} note${u.missing > 1 ? "s" : ""} manquante${u.missing > 1 ? "s" : ""}`}
              cta="Saisir"
            />
          );
        })}
      </Group>

      <Group icon={<Hourglass />} title="Examens en attente" hint="Proposés, en attente de confirmation par l’administration" count={s.pendingExams.length} empty="Aucun examen en attente." muted>
        {s.pendingExams.map((e) => (
          <Item
            key={e.id}
            to={`/devoirs?classe=${e.class_section_id ?? ""}`}
            title={e.title?.trim() || typeLabel(e.type)}
            meta={[e.matieres?.name, e.classes?.name, e.eval_date ? shortDay(e.eval_date) : null].filter(Boolean).join(" · ")}
            cta="Voir"
            quiet
          />
        ))}
      </Group>

      <Link to="/messages" className={cn(HOME_CARD, "flex min-h-11 items-center gap-3 p-4")}>
        <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-[6px]", TONE.brand)}>
          <MessageSquare className="h-4 w-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className={cn("block text-[17px] font-semibold", INK)}>Messages</span>
          <span className={cn("block text-[12px]", MUTED)}>{unread > 0 ? `${unread} non lu${unread > 1 ? "s" : ""}` : "Tout est lu"}</span>
        </span>
        <ArrowRight className={cn("h-3.5 w-3.5", MUTED)} />
      </Link>
      {tour.overlay}
    </div>
  );
}

function DayHeader({ title, count }: { title: string; count: number }) {
  return (
    <div className="flex items-center justify-between bg-[#f1f5f9]/80 px-4 py-[7px] dark:bg-white/[0.05]">
      <span className={cn("text-[13px] font-bold", INK)}>{title}</span>
      <span className={cn("text-[12px] font-semibold tabular-nums", MUTED)}>{count}</span>
    </div>
  );
}

function Group({ icon, title, hint, count, empty, muted, coach, children }: { icon: ReactNode; title: string; hint: string; count: number; empty: string; muted?: boolean; coach?: string; children: ReactNode }) {
  const tone = count === 0 ? TONE.emerald : muted ? TONE.slate : TONE.amber;
  return (
    <section className={cn(HOME_CARD, "overflow-hidden")} {...(coach ? coachTarget(coach) : {})}>
      <div className="flex items-center gap-3 p-4">
        <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-[6px] [&>svg]:h-4 [&>svg]:w-4", tone)}>{count === 0 ? <CircleCheck /> : icon}</span>
        <span className="min-w-0 flex-1">
          <span className={cn("block text-[17px] font-semibold", INK)}>{title}</span>
          <span className={cn("block text-[12px]", MUTED)}>{hint}</span>
        </span>
        <span className={cn("text-[20px] font-bold tabular-nums", INK)}>{count}</span>
      </div>
      <div className="border-t border-[#e2e8f0] dark:border-[var(--border)]">
        {count === 0 ? <p className={cn("p-4 text-[15px]", MUTED)}>{empty}</p> : children}
      </div>
    </section>
  );
}

function Item({ to, title, meta, badge, cta, quiet }: { to: string; title: string; meta: string; badge?: string; cta: string; quiet?: boolean }) {
  return (
    <Link to={to} className="flex min-h-11 items-center gap-2.5 border-t border-[#e2e8f0]/60 px-4 py-3 first:border-t-0 dark:border-[var(--border)]/60">
      <span className="min-w-0 flex-1 space-y-[3px]">
        <span className={cn("block truncate text-[15px] font-semibold", INK)}>{title}</span>
        <span className={cn("block text-[12px]", MUTED)}>{meta}</span>
        {badge ? <span className={cn("inline-block rounded-[6px] px-1.5 py-0.5 text-[11px] font-bold", TONE.amber)}>{badge}</span> : null}
      </span>
      <span
        className={cn(
          "inline-flex min-h-8 shrink-0 items-center gap-1 rounded-[6px] px-2.5 text-[12px] font-semibold",
          quiet ? cn("border border-[#cbd5e1] dark:border-[var(--border)]", INK) : "text-white",
        )}
        style={quiet ? undefined : { background: C.teal }}
      >
        {cta} <ArrowRight className="h-3.5 w-3.5" />
      </span>
    </Link>
  );
}
