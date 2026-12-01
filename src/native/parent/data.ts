import { supabase } from "@/lib/supabase";
import { fetchAnnualAverage } from "@/lib/annualAverage";
import { computeAnnualAverage, type AnnualAverageResult } from "@/lib/averages";
import type { AttendancePeriod } from "@/lib/attendancePeriods";
import { dayOffsetIso, todayIso } from "@/native/eleve/kit";
import {
  fetchCahier, fetchCompositionSessions, fetchEnrollment, fetchEvaluations,
  type CahierEntry, type EvaluationRow,
} from "@/native/eleve/data";

/** Data of the iOS parent home for one child (ParentHomeLoader), loaded in one pass. */
export const LOW_GRADE_ON_20 = 6;
export const LOW_GRADE_WINDOW_DAYS = 14;
export const ABSENCE_WINDOW_DAYS = 30;
export const UPCOMING_WINDOW_DAYS = 7;

export type HomeGrade = {
  id: string;
  score: number | null;
  max_score: number | null;
  is_absent: boolean | null;
  period_label: string | null;
  created_at: string | null;
  comment: string | null;
  matieres: { name: string } | null;
  evaluations: { type: string | null; title: string | null; eval_date: string | null } | null;
};
export type HomeAbsence = { id: string; date: string; status: string; note: string | null; matieres: { name: string } | null };
export type StripDay = { date: string; status: string };
export type UpcomingItem = { id: string; kind: "quiz" | "exam" | "composition"; title: string; subject: string | null; day: string | null };
export type Totals = { total: number; present: number; absent: number; late: number; excused: number };

export type ParentChildHome = {
  classId: string | null;
  className: string | null;
  annual: AnnualAverageResult | null;
  recentGrades: HomeGrade[];
  lowGrades: HomeGrade[];
  attendance: Totals | null;
  recentAbsences: HomeAbsence[];
  strip: StripDay[];
  upcoming: UpcomingItem[];
  weekHomework: EvaluationRow[];
  cahierHomework: CahierEntry[];
  failed: boolean;
};

export function scoreOn20(g: { score: number | null; max_score: number | null; is_absent: boolean | null }) {
  if (g.is_absent) return null;
  if (g.score == null || !g.max_score || g.max_score <= 0) return null;
  return (g.score / g.max_score) * 20;
}

const nonEmpty = (t: string | null | undefined) => (t && t.trim() ? t.trim() : null);

export function buildStrip(rows: { date: string; status: string }[]): StripDay[] {
  const rank: Record<string, number> = { absent: 3, late: 2, excused: 1, present: 0 };
  const byDay = new Map<string, string>();
  for (const r of rows) {
    const cur = byDay.get(r.date);
    if (cur && (rank[cur] ?? 0) >= (rank[r.status] ?? 0)) continue;
    byDay.set(r.date, r.status);
  }
  return [...byDay.keys()].sort().map((date) => ({ date, status: byDay.get(date) ?? "present" }));
}

export async function loadParentChildHome(childId: string, trimester: AttendancePeriod | null): Promise<ParentChildHome> {
  const today = todayIso();
  const weekEnd = dayOffsetIso(UPCOMING_WINDOW_DAYS);
  const stripStart = dayOffsetIso(-27);
  const absenceStart = dayOffsetIso(-ABSENCE_WINDOW_DAYS);
  const lowGradeStart = dayOffsetIso(-LOW_GRADE_WINDOW_DAYS);
  let failed = false;
  const soft = <T,>(p: Promise<T>, fallback: T) => p.catch(() => ((failed = true), fallback));

  const enrollment = await fetchEnrollment(childId).catch(() => null);
  const select = "id, score, max_score, is_absent, period_label, created_at, comment, matieres(name), evaluations(type, title, eval_date)";
  const since = [stripStart, absenceStart, trimester?.from ?? stripStart].sort()[0]!;
  const [gradesRes, windowRes, attRes] = await Promise.all([
    supabase.from("notes").select(select).eq("student_id", childId).order("created_at", { ascending: false }).limit(40),
    // every grade of the low-grade window (the count must be exact)
    supabase.from("notes").select(select).eq("student_id", childId).gte("created_at", lowGradeStart).order("created_at", { ascending: false }).limit(1000),
    supabase.from("presences").select("id, date, status, note, matieres(name)").eq("student_id", childId).gte("date", since).order("date", { ascending: false }).limit(1000),
  ]);
  if (gradesRes.error || attRes.error) failed = true;

  const home: ParentChildHome = {
    classId: enrollment?.classId ?? null,
    className: enrollment?.className ?? null,
    annual: null,
    recentGrades: ((gradesRes.data ?? []) as unknown as HomeGrade[]).slice(0, 4),
    lowGrades: ((windowRes.data ?? []) as unknown as HomeGrade[]).filter((g) => {
      const v = scoreOn20(g);
      return v != null && v < LOW_GRADE_ON_20 && (g.created_at ?? "").slice(0, 10) >= lowGradeStart;
    }),
    attendance: null,
    recentAbsences: [],
    strip: [],
    upcoming: [],
    weekHomework: [],
    cahierHomework: [],
    failed: false,
  };

  const att = (attRes.data ?? []) as unknown as HomeAbsence[];
  home.recentAbsences = att.filter((r) => r.status === "absent" && r.date >= absenceStart);
  home.strip = buildStrip(att.filter((r) => r.date >= stripStart && r.date <= today));
  if (!attRes.error) {
    const inTrim = att.filter((r) => (!trimester?.from || r.date >= trimester.from) && (!trimester?.to || r.date <= trimester.to));
    const n = (s: string) => inTrim.filter((r) => r.status === s).length;
    home.attendance = { total: inTrim.length, present: n("present"), absent: n("absent"), late: n("late"), excused: n("excused") };
  }

  if (enrollment) {
    const classId = enrollment.classId;
    const [annual, quizzes, exams, compositions, devoirs, cahier] = await Promise.all([
      fetchAnnualAverage(childId, classId).catch(() => computeAnnualAverage([])),
      soft(fetchEvaluations(classId, "interrogation"), []),
      soft(fetchEvaluations(classId, "examen", true), []),
      soft(fetchCompositionSessions(classId), []),
      soft(fetchEvaluations(classId, "devoir"), []),
      soft(fetchCahier(classId), []),
    ]);
    home.annual = annual;
    const inWindow = (r: EvaluationRow) => {
      const d = r.eval_date ? r.eval_date.slice(0, 10) : null;
      return d && d >= today && d <= weekEnd ? d : null;
    };
    home.weekHomework = [...devoirs, ...exams]
      .filter((r) => inWindow(r) != null)
      .sort((a, b) => (a.eval_date ?? "").localeCompare(b.eval_date ?? ""))
      .slice(0, 8);
    const tomorrow = dayOffsetIso(1);
    home.cahierHomework = cahier
      .filter((e) => (e.homework ?? "").trim() !== "" && !!e.homework_due && e.homework_due.slice(0, 10) >= tomorrow)
      .sort((a, b) => (a.homework_due ?? "").localeCompare(b.homework_due ?? ""));
    const items: UpcomingItem[] = [
      ...quizzes.flatMap((r) => (inWindow(r) ? [{ id: `iq-${r.id}`, kind: "quiz" as const, title: nonEmpty(r.title) ?? r.matieres?.name ?? "Interrogation", subject: r.matieres?.name ?? null, day: inWindow(r) }] : [])),
      ...exams.flatMap((r) => (inWindow(r) ? [{ id: `dv-${r.id}`, kind: "exam" as const, title: nonEmpty(r.title) ?? r.matieres?.name ?? "Examen", subject: r.matieres?.name ?? null, day: inWindow(r) }] : [])),
      ...compositions.flatMap((s) => {
        const starts = s.starts_on?.slice(0, 10) ?? null;
        const ends = s.ends_on?.slice(0, 10) ?? starts;
        if (!starts || !ends || ends < today || starts > weekEnd) return [];
        return [{ id: `co-${s.id}`, kind: "composition" as const, title: nonEmpty(s.title) ?? "Composition", subject: s.period_label ?? null, day: starts > today ? starts : today }];
      }),
    ];
    home.upcoming = items.sort((a, b) => (a.day ?? "9999").localeCompare(b.day ?? "9999"));
  }
  home.failed = failed;
  return home;
}

export const ratePercent = (t: Totals | null) => (t && t.total > 0 ? Math.round(((t.total - t.absent) / t.total) * 100) : null);
