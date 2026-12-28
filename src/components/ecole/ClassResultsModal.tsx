import { useEffect, useMemo, useState } from "react";
import { Download, Eye, Loader2 } from "lucide-react";
import { Modal } from "@/components/Modal";
import { Button } from "@/components/ui";
import { fetchAllStudents } from "@/lib/scaleApi";
import { fetchBulletinStats } from "@/lib/bulletinData";
import { bulletinMention, formatAverageFr, PASSING_AVERAGE } from "@/lib/averages";
import { downloadTextFile } from "@/lib/studentCsv";
import { cn, fullName } from "@/lib/utils";
import type { Profile } from "@/lib/types";

type Student = Profile & { classSectionId?: string | null; className?: string | null; matricule?: string | null };
type Line = {
  student: Student;
  avg: number | null;
  rank: number | null;
  absences: number;
  lates: number;
  failed?: boolean;
};

const MENTIONS = ["Félicitations", "Encouragements", "Compliments", "Passable", "Insuffisant"] as const;

/**
 * The whole class for one period, for the conseil de classe: ranking, averages, mentions,
 * absences, and the class figures (average, highest, lowest, success rate). Read-only; it uses
 * the same numbers as the bulletins and issues no document.
 */
export function ClassResultsModal(props: {
  schoolId: string;
  classId: string;
  className: string;
  period: string;
  onPreview: (s: Student) => void;
  onClose: () => void;
}) {
  const { schoolId, classId, className, period } = props;
  const [lines, setLines] = useState<Line[] | null>(null);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const roster = (await fetchAllStudents(schoolId, { classId })) as Student[];
        if (!alive) return;
        setProgress({ done: 0, total: roster.length });
        const out: Line[] = new Array(roster.length);
        let next = 0;
        let done = 0;
        // 5 at a time keeps the database comfortable
        const worker = async () => {
          while (next < roster.length) {
            const i = next++;
            const student = roster[i];
            try {
              const st = await fetchBulletinStats(student.id, classId, period);
              out[i] = {
                student,
                avg: st.general?.student_avg ?? null,
                rank: st.general?.rank ?? null,
                absences: st.attendance.absences,
                lates: st.attendance.lates,
              };
            } catch {
              out[i] = { student, avg: null, rank: null, absences: 0, lates: 0, failed: true };
            }
            done += 1;
            if (alive) setProgress({ done, total: roster.length });
          }
        };
        await Promise.all(Array.from({ length: Math.min(5, roster.length) }, worker));
        if (alive) setLines(out);
      } catch (err) {
        if (alive) setError(err instanceof Error ? err.message : "Chargement impossible");
      }
    })();
    return () => {
      alive = false;
    };
  }, [schoolId, classId, period]);

  const sorted = useMemo(
    () =>
      (lines ?? []).slice().sort((a, b) => {
        if (a.avg == null && b.avg == null) return a.student.last_name.localeCompare(b.student.last_name, "fr");
        if (a.avg == null) return 1;
        if (b.avg == null) return -1;
        return b.avg - a.avg;
      }),
    [lines],
  );
  const figures = useMemo(() => {
    const avgs = sorted.map((l) => l.avg).filter((x): x is number => x != null);
    const mentions = new Map<string, number>();
    for (const a of avgs) mentions.set(bulletinMention(a), (mentions.get(bulletinMention(a)) ?? 0) + 1);
    return {
      graded: avgs.length,
      none: sorted.length - avgs.length,
      mean: avgs.length ? avgs.reduce((n, x) => n + x, 0) / avgs.length : null,
      max: avgs.length ? Math.max(...avgs) : null,
      min: avgs.length ? Math.min(...avgs) : null,
      passed: avgs.filter((a) => a >= PASSING_AVERAGE).length,
      mentions,
    };
  }, [sorted]);

  const exportCsv = () => {
    const esc = (v: string) => (/[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
    const rows = [
      ["Rang", "Nom", "Prénom", "Matricule", "Moyenne", "Mention", "Absences", "Retards"].join(";"),
      ...sorted.map((l) =>
        [
          l.rank ? String(l.rank) : "",
          l.student.last_name ?? "",
          l.student.first_name ?? "",
          l.student.matricule ?? "",
          l.avg != null ? formatAverageFr(l.avg) : "",
          l.avg != null ? bulletinMention(l.avg) : "Sans moyenne",
          String(l.absences),
          String(l.lates),
        ]
          .map(esc)
          .join(";"),
      ),
    ];
    downloadTextFile(`resultats-${className.replace(/\s+/g, "-")}-${period.replace(/\s+/g, "-")}.csv`, rows.join("\n"));
  };

  const pct = (n: number) => (figures.graded ? `${Math.round((n / figures.graded) * 100)} %` : "—");

  return (
    <Modal open size="xl" title={`Résultats de la classe — ${className} · ${period}`} onClose={props.onClose}>
      {error ? (
        <p className="text-sm text-rose-700">{error}</p>
      ) : !lines ? (
        <p className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
          <Loader2 className="h-4 w-4 animate-spin" /> Calcul des moyennes… {progress.done}/{progress.total || "…"}
        </p>
      ) : sorted.length === 0 ? (
        <p className="text-sm text-slate-500">Aucun élève dans cette classe.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              ["Moyenne de la classe", figures.mean != null ? formatAverageFr(figures.mean) : "—"],
              ["Plus haute · plus basse", figures.max != null ? `${formatAverageFr(figures.max)} · ${formatAverageFr(figures.min!)}` : "—"],
              ["Moyenne ≥ 10", `${figures.passed} / ${figures.graded} · ${pct(figures.passed)}`],
              ["Sans moyenne", String(figures.none)],
            ].map(([label, value]) => (
              <div key={label} className="rounded-md border border-slate-200 px-3 py-2 dark:border-[var(--border)]">
                <p className="text-xs text-slate-500">{label}</p>
                <p className="mt-0.5 text-lg font-bold tabular-nums text-slate-900 dark:text-slate-50">{value}</p>
              </div>
            ))}
          </div>
          <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-700 dark:text-slate-200">
            {MENTIONS.map((m) => (
              <span key={m}>
                <span className="font-semibold">{figures.mentions.get(m) ?? 0}</span> {m}
              </span>
            ))}
          </p>

          <div className="mt-4 max-h-[50vh] overflow-y-auto rounded-md border border-slate-200 dark:border-[var(--border)]">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-900">
                <tr>
                  <th className="px-3 py-2">Rang</th>
                  <th className="px-3 py-2">Élève</th>
                  <th className="px-3 py-2 text-right">Moyenne</th>
                  <th className="px-3 py-2">Mention</th>
                  <th className="px-3 py-2 text-right">Abs. · Ret.</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[var(--border)]">
                {sorted.map((l) => (
                  <tr key={l.student.id} className={cn(l.avg != null && l.avg < PASSING_AVERAGE && "bg-rose-50/50 dark:bg-rose-950/20")}>
                    <td className="px-3 py-1.5 tabular-nums text-slate-500">{l.rank ?? "—"}</td>
                    <td className="px-3 py-1.5 font-medium text-slate-900 dark:text-slate-50">{fullName(l.student.first_name, l.student.last_name)}</td>
                    <td className="px-3 py-1.5 text-right font-semibold tabular-nums">{l.avg != null ? formatAverageFr(l.avg) : "—"}</td>
                    <td className="px-3 py-1.5 text-slate-700 dark:text-slate-200">
                      {l.failed ? <span className="text-rose-700">Erreur de calcul</span> : l.avg != null ? bulletinMention(l.avg) : <span className="text-slate-400">Sans note</span>}
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums text-slate-600 dark:text-slate-300">
                      {l.absences} · {l.lates}
                    </td>
                    <td className="px-3 py-1.5 text-right">
                      <button type="button" onClick={() => props.onPreview(l.student)} className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline">
                        <Eye className="h-3.5 w-3.5" /> Bulletin
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={exportCsv}>
              <Download className="h-4 w-4" /> Télécharger (CSV)
            </Button>
            <Button type="button" onClick={props.onClose}>
              Fermer
            </Button>
          </div>
        </>
      )}
    </Modal>
  );
}
