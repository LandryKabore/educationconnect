import { useMemo } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { format, subDays } from "date-fns";
import { Check, ClipboardCheck, UserX } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { fetchClassStudentCounts } from "@/lib/scaleApi";
import { appelStatus } from "@/lib/teacherNow";
import { cn, fullName } from "@/lib/utils";
import { useSchoolPersonPanel } from "@/components/ecole/SchoolPersonPanel";

type Slot = {
  id: string;
  class_section_id: string;
  subject_id: string;
  start_time: string;
  end_time: string;
  classes: { name: string } | null;
  matieres: { name: string } | null;
  profils: { first_name: string | null; last_name: string | null } | null;
};

async function fetchAll<T>(build: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: unknown }>) {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build(from, from + 999);
    if (error) throw error;
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < 1000) return out;
  }
}

const hhmm = (t: string) => t.slice(0, 5);

/**
 * The two daily questions of Présences, at the top of the page:
 * which courses that have started still have no roll call, and which students keep missing school.
 */
export function PresenceToday({ schoolId, onShowAbsences }: { schoolId: string; onShowAbsences: (studentId: string) => void }) {
  const panel = useSchoolPersonPanel();
  const now = new Date();
  const today = format(now, "yyyy-MM-dd");
  const dow = now.getDay() === 0 ? 7 : now.getDay();
  const nowHm = format(now, "HH:mm");
  const since = format(subDays(now, 29), "yyyy-MM-dd");

  const { data: slots = [], isLoading: loadingSlots } = useQuery({
    queryKey: ["presence-today-slots", schoolId, dow],
    queryFn: () =>
      fetchAll<Slot>((f, t) =>
        supabase
          .from("creneaux_edt")
          .select("id, class_section_id, subject_id, start_time, end_time, classes!inner(name, school_id), matieres(name), profils(first_name, last_name)")
          .eq("classes.school_id", schoolId)
          .eq("day_of_week", dow)
          .order("start_time")
          .order("id")
          .range(f, t),
      ),
  });
  const { data: recorded = [] } = useQuery({
    queryKey: ["presence-today-recorded", schoolId, today],
    refetchInterval: 120_000,
    queryFn: () =>
      fetchAll<{ class_section_id: string; subject_id: string | null }>((f, t) =>
        supabase
          .from("presences")
          .select("class_section_id, subject_id, classes!inner(school_id)")
          .eq("classes.school_id", schoolId)
          .eq("date", today)
          .order("id")
          .range(f, t),
      ),
  });
  const { data: counts = {} } = useQuery({
    queryKey: ["eleves-class-counts", schoolId],
    queryFn: () => fetchClassStudentCounts(schoolId),
  });

  // students with 3 or more unjustified absences in 30 days
  const { data: absences = [] } = useQuery({
    queryKey: ["presence-repeated", schoolId, since],
    queryFn: () =>
      fetchAll<{ student_id: string; date: string; classes: { name: string } | null }>((f, t) =>
        supabase
          .from("presences")
          .select("student_id, date, classes!inner(name, school_id)")
          .eq("classes.school_id", schoolId)
          .eq("status", "absent")
          .gte("date", since)
          .order("id")
          .range(f, t),
      ),
  });
  const repeated = useMemo(() => {
    // one absent day counts once, even with several courses missed that day
    const days = new Map<string, { days: Set<string>; className: string }>();
    for (const a of absences) {
      const e = days.get(a.student_id) ?? { days: new Set<string>(), className: a.classes?.name ?? "" };
      e.days.add(a.date);
      days.set(a.student_id, e);
    }
    return [...days]
      .map(([id, e]) => ({ id, days: e.days.size, className: e.className }))
      .filter((x) => x.days >= 3)
      .sort((a, b) => b.days - a.days);
  }, [absences]);
  const ids = repeated.slice(0, 12).map((r) => r.id);
  const { data: names = {} } = useQuery({
    queryKey: ["presence-repeated-names", ids.join(",")],
    enabled: ids.length > 0,
    queryFn: async () => {
      const { data } = await supabase.from("profils").select("id, first_name, last_name").in("id", ids);
      return Object.fromEntries(((data ?? []) as { id: string; first_name: string | null; last_name: string | null }[]).map((p) => [p.id, fullName(p.first_name, p.last_name)]));
    },
  });

  const roll = useMemo(() => {
    const per = new Map<string, number>();
    for (const r of recorded) {
      const k = `${r.class_section_id}|${r.subject_id ?? ""}`;
      per.set(k, (per.get(k) ?? 0) + 1);
    }
    const c = counts as Record<string, number>;
    const started = slots.filter((s) => hhmm(s.start_time) <= nowHm);
    const rows = started.map((s) => ({
      s,
      status: appelStatus(c[s.class_section_id] ?? null, per.get(`${s.class_section_id}|${s.subject_id}`) ?? 0),
    }));
    return {
      late: rows.filter((r) => r.status === "todo" || r.status === "partial"),
      done: rows.filter((r) => r.status === "done").length,
      upcoming: slots.length - started.length,
    };
  }, [slots, recorded, counts, nowHm]);

  return (
    <div className="mb-4 grid gap-3 lg:grid-cols-2">
      <section className="rounded-md border border-slate-200 bg-white px-4 py-3 dark:border-[var(--border)] dark:bg-[var(--surface)]">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
          <ClipboardCheck className="h-4 w-4 text-brand-700" /> Appels d’aujourd’hui
        </h2>
        {loadingSlots ? (
          <p className="mt-1 text-sm text-slate-500">Chargement…</p>
        ) : slots.length === 0 ? (
          <p className="mt-1 text-sm text-slate-500">Pas de cours aujourd’hui dans l’emploi du temps.</p>
        ) : (
          <>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              <span className="font-semibold text-emerald-700">{roll.done} fait{roll.done > 1 ? "s" : ""}</span>
              {" · "}
              <span className={cn("font-semibold", roll.late.length ? "text-amber-700" : "text-slate-500")}>
                {roll.late.length} en retard
              </span>
              {" · "}
              {roll.upcoming} à venir
            </p>
            {roll.late.length === 0 ? (
              <p className="mt-2 flex items-center gap-1.5 text-sm font-semibold text-emerald-700">
                <Check className="h-4 w-4" /> Tous les cours commencés ont leur appel
              </p>
            ) : (
              <ul className="mt-2 max-h-52 divide-y divide-slate-100 overflow-y-auto text-sm dark:divide-[var(--border)]">
                {roll.late.map(({ s, status }) => (
                  <li key={s.id} className="flex items-center gap-2 py-1.5">
                    <span className="w-12 shrink-0 tabular-nums text-slate-500">{hhmm(s.start_time)}</span>
                    <span className="min-w-0 flex-1 truncate">
                      <span className="font-semibold text-slate-900 dark:text-slate-50">{s.classes?.name}</span>
                      <span className="text-slate-600 dark:text-slate-300"> · {s.matieres?.name ?? "Cours"}</span>
                      <span className="text-slate-500"> · {s.profils ? fullName(s.profils.first_name, s.profils.last_name) : "sans enseignant"}</span>
                      {status === "partial" ? <span className="text-amber-700"> · en cours</span> : null}
                    </span>
                    <Link to={`/classes/${s.class_section_id}/presences`} className="shrink-0 text-xs font-semibold text-brand-700 hover:underline">
                      Faire l’appel
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </section>

      <section className="rounded-md border border-slate-200 bg-white px-4 py-3 dark:border-[var(--border)] dark:bg-[var(--surface)]">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
          <UserX className="h-4 w-4 text-rose-600" /> Absences répétées · 30 derniers jours
        </h2>
        {repeated.length === 0 ? (
          <p className="mt-1 text-sm text-slate-500">Aucun élève avec 3 jours d’absence non justifiée ou plus.</p>
        ) : (
          <>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              {repeated.length} élève{repeated.length > 1 ? "s" : ""} avec 3 jours d’absence non justifiée ou plus. Touchez un nom pour voir ses parents.
            </p>
            <ul className="mt-2 max-h-52 divide-y divide-slate-100 overflow-y-auto text-sm dark:divide-[var(--border)]">
              {repeated.slice(0, 12).map((r) => (
                <li key={r.id} className="flex items-center gap-2 py-1.5">
                  <button type="button" onClick={() => panel.open(r.id)} className="min-w-0 flex-1 truncate text-left hover:underline">
                    <span className="font-semibold text-slate-900 dark:text-slate-50">{(names as Record<string, string>)[r.id] ?? "Élève"}</span>
                    <span className="text-slate-500"> · {r.className}</span>
                  </button>
                  <span className="shrink-0 rounded bg-rose-100 px-1.5 text-xs font-semibold text-rose-800">{r.days} jours</span>
                  <button type="button" onClick={() => onShowAbsences(r.id)} className="shrink-0 text-xs font-semibold text-brand-700 hover:underline">
                    Voir les absences
                  </button>
                </li>
              ))}
            </ul>
            {repeated.length > 12 ? <p className="mt-1 text-xs text-slate-500">et {repeated.length - 12} autres</p> : null}
          </>
        )}
      </section>
    </div>
  );
}
