import { useMemo } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { format, subDays } from "date-fns";
import { CalendarDays, CheckCircle2, ClipboardList, Pencil } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { WEEKDAY_LABELS } from "@/lib/timetableSchedule";
import { formatDateSafe } from "@/lib/dateFr";
import { fr } from "date-fns/locale";
import { cn, fullName } from "@/lib/utils";
import { Button } from "@/components/ui";

const box = "rounded-md border border-slate-200 bg-white dark:border-[var(--border)] dark:bg-[var(--surface)]";
const head = "flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 dark:border-[var(--border)]";
const h2 = "text-sm font-semibold text-slate-900 dark:text-slate-50";
const hhmm = (t: string | null) => (t ? t.slice(0, 5).replace(":", "h") : "");

/** The class's week, read-only; it is edited on the Emplois du temps page. */
export function ClassTimetableTab({ classId }: { classId: string }) {
  const { data: slots = [], isLoading } = useQuery({
    queryKey: ["class-edt", classId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("creneaux_edt")
        .select("id, day_of_week, start_time, end_time, room, matieres(name), profils(first_name, last_name)")
        .eq("class_section_id", classId)
        .order("day_of_week")
        .order("start_time");
      if (error) throw error;
      return (data ?? []) as unknown as {
        id: string;
        day_of_week: number;
        start_time: string;
        end_time: string;
        room: string | null;
        matieres: { name: string } | null;
        profils: { first_name: string; last_name: string } | null;
      }[];
    },
  });
  const days = [1, 2, 3, 4, 5, 6].filter((d) => d <= 5 || slots.some((s) => s.day_of_week === d));

  return (
    <div className={box}>
      <div className={head}>
        <h2 className={h2}>Emploi du temps · {slots.length} créneau{slots.length > 1 ? "x" : ""} par semaine</h2>
        <Link to="/emplois-du-temps">
          <Button type="button" size="sm" variant="outline">
            <Pencil className="h-4 w-4" />
            Modifier
          </Button>
        </Link>
      </div>
      {isLoading ? (
        <p className="px-4 py-4 text-sm text-slate-500">Chargement…</p>
      ) : slots.length === 0 ? (
        <p className="px-4 py-6 text-sm text-slate-500">
          Pas encore d’emploi du temps pour cette classe.{" "}
          <Link to="/emplois-du-temps" className="font-semibold text-brand-700 hover:underline">
            Le créer
          </Link>
        </p>
      ) : (
        <div className="grid gap-px bg-slate-100 sm:grid-cols-3 lg:grid-cols-6 dark:bg-[var(--border)]">
          {days.map((d) => {
            const list = slots.filter((s) => s.day_of_week === d);
            return (
              <div key={d} className="bg-white p-3 dark:bg-[var(--surface)]">
                <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">{WEEKDAY_LABELS[d]}</p>
                {list.length === 0 ? (
                  <p className="text-xs text-slate-400">—</p>
                ) : (
                  <ul className="space-y-2">
                    {list.map((s) => (
                      <li key={s.id} className="rounded-md bg-brand-50 px-2.5 py-2 dark:bg-emerald-950/40">
                        <span className="block text-[11px] font-semibold tabular-nums text-brand-800 dark:text-brand-200">
                          {hhmm(s.start_time)} – {hhmm(s.end_time)}
                        </span>
                        <span className="block truncate text-sm font-semibold text-slate-900 dark:text-slate-50">{s.matieres?.name ?? "Matière"}</span>
                        <span className="block truncate text-xs text-slate-500">
                          {[s.profils ? fullName(s.profils.first_name, s.profils.last_name) : "Sans enseignant", s.room].filter(Boolean).join(" · ")}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** The class's last 30 days: absences, lateness, the pupils most often missing. */
export function ClassAttendanceTab({ classId }: { classId: string }) {
  const since = format(subDays(new Date(), 29), "yyyy-MM-dd");
  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["class-attendance-30", classId, since],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("presences")
        .select("id, date, status, student_id, profils:profils!presences_student_id_fkey(first_name, last_name)")
        .eq("class_section_id", classId)
        .gte("date", since)
        .in("status", ["absent", "late", "excused"])
        .order("date", { ascending: false })
        .limit(1000);
      if (error) throw error;
      return (data ?? []) as unknown as { id: string; date: string; status: "absent" | "late" | "excused"; student_id: string; profils: { first_name: string; last_name: string } | null }[];
    },
  });

  const { counts, top } = useMemo(() => {
    const c = { absent: 0, late: 0, excused: 0 };
    const per = new Map<string, { name: string; absent: number; late: number; excused: number }>();
    for (const r of rows) {
      c[r.status] += 1;
      const p = per.get(r.student_id) ?? { name: fullName(r.profils?.first_name, r.profils?.last_name) || "Élève", absent: 0, late: 0, excused: 0 };
      p[r.status] += 1;
      per.set(r.student_id, p);
    }
    return {
      counts: c,
      top: [...per.entries()].sort((a, b) => b[1].absent - a[1].absent || b[1].late - a[1].late).slice(0, 8),
    };
  }, [rows]);

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      <div className={cn(box, "lg:col-span-5")}>
        <div className={head}>
          <h2 className={h2}>30 derniers jours</h2>
          <Link to={`/classes/${classId}/presences`}>
            <Button type="button" size="sm">
              <CheckCircle2 className="h-4 w-4" />
              Faire l’appel
            </Button>
          </Link>
        </div>
        <div className="grid grid-cols-3 gap-2 px-4 py-4 text-center">
          {([["absent", "Absences", "text-rose-700"], ["late", "Retards", "text-amber-700"], ["excused", "Justifiées", "text-sky-700"]] as const).map(([k, label, tone]) => (
            <span key={k}>
              <span className={cn("block text-2xl font-bold tabular-nums", counts[k] ? tone : "text-slate-400")}>{counts[k]}</span>
              <span className="block text-xs text-slate-500">{label}</span>
            </span>
          ))}
        </div>
        <div className="border-t border-slate-100 px-4 py-3 dark:border-[var(--border)]">
          <Link to={`/presences-ecole?classe=${classId}`} className="text-sm font-semibold text-brand-700 hover:underline">
            Voir le détail dans Présences →
          </Link>
        </div>
      </div>
      <div className={cn(box, "lg:col-span-7")}>
        <div className={head}>
          <h2 className={h2}>Élèves les plus absents</h2>
        </div>
        {isLoading ? (
          <p className="px-4 py-4 text-sm text-slate-500">Chargement…</p>
        ) : top.length === 0 ? (
          <p className="px-4 py-6 text-sm text-slate-500">Aucune absence ni retard ces 30 derniers jours.</p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-[var(--border)]">
            {top.map(([sid, p]) => (
              <li key={sid} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                <Link to={`/eleves/${sid}`} className="min-w-0 flex-1 truncate font-medium text-slate-900 hover:text-brand-700 hover:underline dark:text-slate-100">
                  {p.name}
                </Link>
                <span className="shrink-0 text-xs text-slate-500">
                  {[p.absent ? `${p.absent} absence${p.absent > 1 ? "s" : ""}` : null, p.late ? `${p.late} retard${p.late > 1 ? "s" : ""}` : null, p.excused ? `${p.excused} justifiée${p.excused > 1 ? "s" : ""}` : null]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

const TYPE_LABEL: Record<string, string> = { interrogation: "Interrogation", devoir: "Devoir", composition: "Composition", examen: "Examen" };

/** The class's evaluations, by Trimestre, each opening its grade sheet. */
export function ClassNotesTab({ classId }: { classId: string }) {
  const { data: evals = [], isLoading } = useQuery({
    queryKey: ["class-evaluations", classId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("evaluations")
        .select("id, title, type, eval_date, period_label, matieres(name), teacher:profils!evaluations_teacher_id_fkey(first_name, last_name)")
        .eq("class_section_id", classId)
        .order("eval_date", { ascending: false, nullsFirst: false })
        .limit(300);
      if (error) throw error;
      return (data ?? []) as unknown as {
        id: string;
        title: string;
        type: string;
        eval_date: string | null;
        period_label: string;
        matieres: { name: string } | null;
        teacher: { first_name: string; last_name: string } | null;
      }[];
    },
  });
  const periods = useMemo(() => {
    const m = new Map<string, typeof evals>();
    for (const e of evals) m.set(e.period_label, [...(m.get(e.period_label) ?? []), e]);
    return [...m.entries()].sort((a, b) => b[0].localeCompare(a[0], "fr"));
  }, [evals]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <Link to={`/classes/${classId}/notes`}>
          <Button type="button" size="sm">
            <ClipboardList className="h-4 w-4" />
            Notes et évaluations
          </Button>
        </Link>
        <Link to="/bulletins">
          <Button type="button" size="sm" variant="outline">
            Bulletins
          </Button>
        </Link>
      </div>
      {isLoading ? (
        <p className="text-sm text-slate-500">Chargement…</p>
      ) : periods.length === 0 ? (
        <div className={cn(box, "px-4 py-6 text-sm text-slate-500")}>Aucune évaluation pour cette classe.</div>
      ) : (
        periods.map(([label, list]) => (
          <div key={label} className={box}>
            <div className={head}>
              <h2 className={h2}>
                {label} · {list.length} évaluation{list.length > 1 ? "s" : ""}
              </h2>
            </div>
            <ul className="divide-y divide-slate-100 dark:divide-[var(--border)]">
              {list.map((e) => (
                <li key={e.id}>
                  <Link to={`/classes/${classId}/notes/${e.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-4 py-2.5 text-sm hover:bg-slate-50 dark:hover:bg-slate-900/40">
                    <span className="min-w-0 flex-1 basis-48">
                      <span className="block truncate font-semibold text-slate-900 dark:text-slate-50">{e.title}</span>
                      <span className="block truncate text-xs text-slate-500">
                        {[e.matieres?.name, e.teacher ? fullName(e.teacher.first_name, e.teacher.last_name) : null].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                    <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-xs font-medium text-slate-700 dark:bg-[var(--surface-2)] dark:text-slate-200">{TYPE_LABEL[e.type] ?? e.type}</span>
                    <span className="inline-flex shrink-0 items-center gap-1 text-xs text-slate-500">
                      <CalendarDays className="h-3.5 w-3.5" />
                      {e.eval_date ? formatDateSafe(e.eval_date, "d MMM yyyy", { locale: fr }) : "Sans date"}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))
      )}
    </div>
  );
}
