import { Link } from "react-router-dom";
import { format } from "date-fns";
import { fr } from "date-fns/locale";
import { ArrowRight, BookOpenCheck, CheckCircle2, ClipboardCheck, Hourglass, NotebookPen } from "lucide-react";
import { lessonHours, lessonPath, type Lesson } from "@/hooks/useTeacherLessons";
import { useTeacherTodo } from "@/hooks/useTeacherTodo";
import { evaluationTypeLabel } from "@/lib/evaluationTypes";
import { cn } from "@/lib/utils";
import { useNow } from "@/lib/weekGrid";
import { PageBanner } from "@/components/PageBanner";
import { Card } from "@/components/ui";

const iso = (d: Date) => format(d, "yyyy-MM-dd");
const shortDay = (d: string) => format(new Date(`${d}T12:00:00`), "EEE d MMM", { locale: fr });
const dayLong = (d: string) => format(new Date(`${d}T12:00:00`), "EEEE d MMMM", { locale: fr });

/** Teacher task inbox: everything still to do, each with a button to the right screen. */
export default function AFaire() {
  const now = useNow(60_000);
  const t = useTeacherTodo(now);
  const total = t.count;

  return (
    <div>
      <PageBanner
        title="À faire"
        subtitle={
          t.isLoading ? "Chargement…" : total === 0 ? "Tout est à jour. Bravo !" : `${total} tâche${total > 1 ? "s" : ""} en attente`
        }
        stats={[
          { label: "Appels", value: t.isLoading ? "…" : String(t.lateAppels.length), hint: "à faire" },
          { label: "Cahiers", value: t.isLoading ? "…" : String(t.lateCahiers.length), hint: "à remplir" },
          { label: "Notes", value: t.isLoading ? "…" : String(t.ungraded.length), hint: "évaluations à noter" },
        ]}
      />

      {t.isLoading ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-20 animate-pulse rounded-lg bg-slate-100 dark:bg-[var(--surface-2)]" />
          ))}
        </div>
      ) : (
        <div className="space-y-6">
          <Group
            tour="todo-lessons"
            icon={ClipboardCheck}
            title="Cours à compléter"
            hint="Pour chaque cours : l’appel, puis le cahier de textes"
            count={t.lessons.lateLessons.length}
            empty="Tous les appels et cahiers sont faits."
          >
            <ByDay lessons={t.lessons.lateLessons} today={iso(now)} />
          </Group>

          <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
            <Group tour="todo-notes" icon={NotebookPen} title="Notes à saisir" hint="Interrogations et examens passés sans toutes les notes" count={t.ungraded.length} empty="Toutes les notes sont saisies.">
              {t.ungraded.map((e) => (
                <Item
                  key={e.id}
                  to={`/classes/${e.classId}/notes/${e.id}`}
                  title={e.title}
                  meta={`${evaluationTypeLabel(e.type)} · ${e.subjectName} · ${e.className} · ${shortDay(e.evalDate)}`}
                  badge={`${e.missing} note${e.missing > 1 ? "s" : ""} manquante${e.missing > 1 ? "s" : ""}`}
                  cta="Saisir"
                />
              ))}
            </Group>

            <Group icon={Hourglass} title="Examens en attente" hint="Proposés, en attente de confirmation par l’administration" count={t.pendingExams.length} empty="Aucun examen en attente." muted>
              {t.pendingExams.map((e) => (
                <Item
                  key={e.id}
                  to={`/classes/${e.classId}/notes?subject=${e.subjectId}`}
                  title={e.title}
                  meta={`${e.subjectName} · ${e.className}${e.evalDate ? ` · ${shortDay(e.evalDate)}` : ""}`}
                  cta="Voir"
                  quiet
                />
              ))}
            </Group>
          </div>
        </div>
      )}
    </div>
  );
}

function Group({
  icon: Icon,
  title,
  hint,
  count,
  empty,
  muted,
  children,
  tour,
}: {
  tour?: string;
  icon: typeof ClipboardCheck;
  title: string;
  hint: string;
  count: number;
  empty: string;
  muted?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Card data-tour={tour} className="p-0">
      <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-4 dark:border-[var(--border)]">
        <span
          className={cn(
            "flex h-9 w-9 items-center justify-center rounded-md",
            count === 0
              ? "bg-emerald-50 text-emerald-700"
              : muted
                ? "bg-slate-100 text-slate-600"
                : "bg-amber-50 text-amber-700",
          )}
        >
          {count === 0 ? <CheckCircle2 className="h-4 w-4" /> : <Icon className="h-4 w-4" />}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-bold text-slate-900 dark:text-slate-50">{title}</h2>
          <p className="truncate text-xs text-slate-500">{hint}</p>
        </div>
        <span className="text-xl font-bold tabular-nums text-slate-900 dark:text-slate-50">{count}</span>
      </div>
      {count === 0 ? (
        <p className="px-5 py-4 text-sm text-slate-500">{empty}</p>
      ) : (
        <ul className="max-h-[26rem] divide-y divide-slate-100 overflow-y-auto dark:divide-[var(--border)]">{children}</ul>
      )}
    </Card>
  );
}

/** Today first, then each earlier day, newest first (only days that have lessons left). */
function ByDay({ lessons, today }: { lessons: Lesson[]; today: string }) {
  const days = [...new Set(lessons.map((l) => l.date))].sort((x, y) => y.localeCompare(x));
  return (
    <>
      {days.map((d) => {
        const items = lessons.filter((l) => l.date === d).sort((x, y) => x.start.localeCompare(y.start));
        return (
          <li key={d}>
            <p className="flex items-center justify-between bg-slate-50 px-5 py-1.5 text-xs font-bold capitalize text-slate-700 dark:bg-[var(--surface-2)] dark:text-slate-200">
              {d === today ? "Aujourd’hui" : dayLong(d)}
              <span className="font-semibold normal-case tabular-nums text-slate-500">
                {items.length} cours
              </span>
            </p>
            <ul className="divide-y divide-slate-100 dark:divide-[var(--border)]">
              {items.map((l) => (
                <LessonItem key={l.key} lesson={l} />
              ))}
            </ul>
          </li>
        );
      })}
    </>
  );
}

/** One lesson, with a button for each job still open (roll call, cahier) and a check for done ones. */
function LessonItem({ lesson: l }: { lesson: Lesson }) {
  const appelOpen = l.appelDue && l.appel !== "done";
  const cahierOpen = l.cahierDue && l.cahier !== "done";
  return (
    <li className="flex flex-wrap items-center gap-3 px-5 py-3">
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
          {l.subjectName} · {l.className}
        </span>
        <span className="block truncate text-xs text-slate-500">{lessonHours(l)}</span>
      </span>
      <span className="flex shrink-0 flex-wrap gap-2">
        {appelOpen ? (
          <JobButton to={lessonPath(l, "appel")} icon={ClipboardCheck} label="Faire l’appel" />
        ) : l.appelDue ? (
          <DoneChip label="Appel fait" />
        ) : null}
        {cahierOpen ? (
          <JobButton to={lessonPath(l, "cahier")} icon={BookOpenCheck} label="Remplir le cahier" outline={appelOpen} />
        ) : l.cahierDue ? (
          <DoneChip label="Cahier rempli" />
        ) : null}
      </span>
    </li>
  );
}

function JobButton({ to, icon: Icon, label, outline }: { to: string; icon: typeof ClipboardCheck; label: string; outline?: boolean }) {
  return (
    <Link
      to={to}
      className={cn(
        "inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-semibold transition",
        outline
          ? "border border-brand-700 text-brand-700 hover:bg-brand-50 dark:border-brand-300 dark:text-brand-300"
          : "bg-brand-700 text-white hover:bg-brand-800",
      )}
    >
      <Icon className="h-3.5 w-3.5" />
      {label}
    </Link>
  );
}

function DoneChip({ label }: { label: string }) {
  return (
    <span className="inline-flex h-8 items-center gap-1 rounded-md bg-emerald-50 px-2.5 text-xs font-semibold text-emerald-700">
      <CheckCircle2 className="h-3.5 w-3.5" />
      {label}
    </span>
  );
}

function Item({
  to,
  title,
  meta,
  badge,
  cta,
  quiet,
}: {
  to: string;
  title: string;
  meta: string;
  badge?: string;
  cta: string;
  quiet?: boolean;
}) {
  return (
    <li>
      <Link to={to} className="flex items-center gap-3 px-5 py-3 transition hover:bg-slate-50 dark:hover:bg-[var(--surface-2)]">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</span>
          <span className="block truncate text-xs capitalize text-slate-500">{meta}</span>
          {badge ? <span className="mt-1 inline-block rounded-md bg-amber-50 px-1.5 py-0.5 text-[11px] font-bold text-amber-800">{badge}</span> : null}
        </span>
        <span
          className={cn(
            "inline-flex h-8 shrink-0 items-center gap-1 rounded-md px-3 text-xs font-semibold",
            quiet ? "border border-slate-200 text-slate-700 dark:border-[var(--border)] dark:text-slate-200" : "bg-brand-700 text-white",
          )}
        >
          {cta}
          <ArrowRight className="h-3.5 w-3.5" />
        </span>
      </Link>
    </li>
  );
}
