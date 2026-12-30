import { useMemo } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { format, subDays } from "date-fns";
import { Check, ClipboardCheck, UserX } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { fetchClassStudentCounts, fetchPresenceToday } from "@/lib/scaleApi";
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
  // today's roll calls and the repeated absences, added up by the database (≈50 small rows
  // instead of every attendance row of the day)
  const { data: summary } = useQuery({
    queryKey: ["presence-today", schoolId, today, since],
    refetchInterval: 120_000,
    queryFn: () => fetchPresenceToday(schoolId, today, since),
  });
  const { data: counts = {} } = useQuery({
    queryKey: ["eleves-class-counts", schoolId],
    queryFn: () => fetchClassStudentCounts(schoolId),
  });
  const repeated = summary?.repeated ?? [];
  const repeatedTotal = summary?.repeatedTotal ?? 0;

  const roll = useMemo(() => {
    const per = new Map<string, number>();
    for (const r of summary?.recorded ?? []) per.set(`${r.c}|${r.s ?? ""}`, r.n);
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
  }, [slots, summary, counts, nowHm]);

  return (
    <div className="mb-4 grid gap-3 lg:grid-cols-2">
      <section data-tour="today-calls" className="rounded-md border border-slate-200 bg-white px-4 py-3 dark:border-[var(--border)] dark:bg-[var(--surface)]">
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

      <section data-tour="today-repeated" className="rounded-md border border-slate-200 bg-white px-4 py-3 dark:border-[var(--border)] dark:bg-[var(--surface)]">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
          <UserX className="h-4 w-4 text-rose-600" /> Absences répétées · 30 derniers jours
        </h2>
        {repeated.length === 0 ? (
          <p className="mt-1 text-sm text-slate-500">Aucun élève avec 3 jours d’absence non justifiée ou plus.</p>
        ) : (
          <>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              {repeatedTotal} élève{repeatedTotal > 1 ? "s" : ""} avec 3 jours d’absence non justifiée ou plus. Touchez un nom pour voir ses parents.
            </p>
            <ul className="mt-2 max-h-52 divide-y divide-slate-100 overflow-y-auto text-sm dark:divide-[var(--border)]">
              {repeated.slice(0, 12).map((r) => (
                <li key={r.id} className="flex items-center gap-2 py-1.5">
                  <button type="button" onClick={() => panel.open(r.id)} className="min-w-0 flex-1 truncate text-left hover:underline">
                    <span className="font-semibold text-slate-900 dark:text-slate-50">{r.name || "Élève"}</span>
                    <span className="text-slate-500"> · {r.className}</span>
                  </button>
                  <span className="shrink-0 rounded bg-rose-100 px-1.5 text-xs font-semibold text-rose-800">{r.days} jours</span>
                  <button type="button" onClick={() => onShowAbsences(r.id)} className="shrink-0 text-xs font-semibold text-brand-700 hover:underline">
                    Voir les absences
                  </button>
                </li>
              ))}
            </ul>
            {repeatedTotal > 12 ? <p className="mt-1 text-xs text-slate-500">et {repeatedTotal - 12} autres</p> : null}
          </>
        )}
      </section>
    </div>
  );
}
