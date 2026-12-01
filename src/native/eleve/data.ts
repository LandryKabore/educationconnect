import { supabase } from "@/lib/supabase";
import { TRIMESTER_PERIODS } from "@/lib/averages";
import { trimesterRanges, type CustomPeriod, type SchoolYearDates } from "@/lib/attendancePeriods";
import { isoWeekday, minutesOf, todayIso } from "./kit";
import { format } from "date-fns";

/** Data helpers of the iOS student screens (EduAPI / CatalogAPI / CompositionSchedule). */

export type Enrollment = { classId: string; className: string | null; gradeLevel: string | null };

export async function fetchEnrollment(studentId: string): Promise<Enrollment | null> {
  const { data, error } = await supabase
    .from("inscriptions")
    .select("class_section_id, classes(name, grade_level)")
    .eq("student_id", studentId)
    .eq("status", "active")
    .limit(1);
  if (error) throw error;
  const row = (data ?? [])[0] as { class_section_id: string; classes: { name: string; grade_level: string | null } | { name: string; grade_level: string | null }[] | null } | undefined;
  if (!row) return null;
  const cls = Array.isArray(row.classes) ? row.classes[0] : row.classes;
  return { classId: row.class_section_id, className: cls?.name ?? null, gradeLevel: cls?.grade_level ?? null };
}

export type EvaluationRow = {
  id: string;
  title: string | null;
  eval_date: string | null;
  start_time: string | null;
  end_time: string | null;
  type: string;
  period_label: string | null;
  max_score: number | null;
  admin_confirmed: boolean | null;
  subject_id: string | null;
  description: string | null;
  matieres: { name: string } | null;
};

export async function fetchEvaluations(classId: string, type: string, confirmedOnly = false): Promise<EvaluationRow[]> {
  let q = supabase
    .from("evaluations")
    .select("id, title, eval_date, start_time, end_time, type, period_label, max_score, admin_confirmed, subject_id, description, matieres(name)")
    .eq("class_section_id", classId)
    .eq("type", type);
  if (confirmedOnly) q = q.eq("admin_confirmed", true);
  const { data, error } = await q.order("eval_date", { ascending: true }).limit(200);
  if (error) throw error;
  return (data ?? []) as unknown as EvaluationRow[];
}

export type EvaluationScore = { score: number | null; max: number | null; absent: boolean };

/** The student's grade on each évaluation (graded ones only). */
export async function fetchEvaluationScores(studentId: string, ids: string[]): Promise<Record<string, EvaluationScore>> {
  if (ids.length === 0) return {};
  const { data } = await supabase
    .from("notes")
    .select("evaluation_id, score, max_score, is_absent")
    .eq("student_id", studentId)
    .in("evaluation_id", ids);
  const out: Record<string, EvaluationScore> = {};
  for (const n of (data ?? []) as { evaluation_id: string | null; score: number | null; max_score: number | null; is_absent: boolean | null }[]) {
    if (n.evaluation_id) out[n.evaluation_id] = { score: n.score, max: n.max_score, absent: n.is_absent === true };
  }
  return out;
}

export type CahierEntry = {
  id: string;
  entry_date: string;
  content: string | null;
  homework: string | null;
  homework_due: string | null;
  matieres: { name: string } | null;
};

export async function fetchCahier(classId: string, limit = 80): Promise<CahierEntry[]> {
  const { data, error } = await supabase
    .from("cahier_entrees")
    .select("id, entry_date, content, homework, homework_due, matieres(name)")
    .eq("class_section_id", classId)
    .order("entry_date", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as unknown as CahierEntry[];
}

// ------------------------------------------------------------------ compositions

export type CompositionPaper = {
  id: string;
  session_id: string;
  eval_date: string | null;
  start_time: string | null;
  end_time: string | null;
  matieres: { name: string } | null;
};

export type CompositionSession = {
  id: string;
  title: string | null;
  period_label: string | null;
  starts_on: string | null;
  ends_on: string | null;
  papers: CompositionPaper[];
};

/** Every composition session of a class with its papers (épreuves), newest first. */
export async function fetchCompositionSessions(classId: string): Promise<CompositionSession[]> {
  const { data, error } = await supabase
    .from("composition_sessions")
    .select("id, title, period_label, starts_on, ends_on")
    .eq("class_section_id", classId)
    .order("starts_on", { ascending: false });
  if (error) throw error;
  const sessions = (data ?? []) as Omit<CompositionSession, "papers">[];
  if (sessions.length === 0) return [];
  const { data: papers } = await supabase
    .from("evaluations")
    .select("id, session_id, eval_date, start_time, end_time, matieres(name)")
    .in("session_id", sessions.map((s) => s.id))
    .eq("type", "composition")
    .order("eval_date", { ascending: true });
  const bySession = new Map<string, CompositionPaper[]>();
  for (const p of (papers ?? []) as unknown as CompositionPaper[]) {
    const list = bySession.get(p.session_id) ?? [];
    list.push(p);
    bySession.set(p.session_id, list);
  }
  return sessions.map((s) => ({
    ...s,
    papers: (bySession.get(s.id) ?? []).sort((a, b) =>
      `${a.eval_date ?? ""}${a.start_time ?? ""}`.localeCompare(`${b.eval_date ?? ""}${b.start_time ?? ""}`),
    ),
  }));
}

const d10 = (s: string | null | undefined) => (s ?? "").slice(0, 10);

/** « À venir » / « En cours » / « Terminée » (StudentCompositionSession.statusLabel). */
export function sessionStatus(s: CompositionSession, today = todayIso()): "À venir" | "En cours" | "Terminée" {
  const start = d10(s.starts_on);
  const end = d10(s.ends_on) || start;
  if (start && today < start) return "À venir";
  if (end && today > end) return "Terminée";
  return "En cours";
}

/** CompositionSchedule.session(on:in:) */
export function sessionOn(iso: string, sessions: CompositionSession[]) {
  return sessions.find((s) => s.starts_on && s.ends_on && iso >= d10(s.starts_on) && iso <= d10(s.ends_on));
}

/** CompositionSchedule.current: running today, or starting within `withinDays`. */
export function currentComposition(sessions: CompositionSession[], withinDays = 7) {
  const today = todayIso();
  const running = sessionOn(today, sessions);
  if (running) return running;
  const lim = new Date();
  lim.setDate(lim.getDate() + withinDays);
  const limit = format(lim, "yyyy-MM-dd");
  return sessions
    .filter((s) => d10(s.starts_on) > today && d10(s.starts_on) <= limit)
    .sort((a, b) => d10(a.starts_on).localeCompare(d10(b.starts_on)))[0];
}

export type WeekSlot = {
  id: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  room: string | null;
  matieres: { name: string } | null;
  profils?: unknown;
};

export const COMPO_PREFIX = "compo-";
export const isCompositionSlot = (s: { id: string }) => s.id.startsWith(COMPO_PREFIX);

/** ISO date of a weekday (1 = Monday) in the week `weekOffset` weeks from now. */
export function isoDateOfWeekday(weekday: number, weekOffset = 0, now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
  d.setDate(d.getDate() - (isoWeekday(d) - 1) + weekOffset * 7 + weekday - 1);
  return format(d, "yyyy-MM-dd");
}

/** CompositionSchedule.week: composition days show their papers instead of the lessons. */
export function weekWithCompositions<T extends WeekSlot>(slots: T[], sessions: CompositionSession[], weekOffset = 0): (T | WeekSlot)[] {
  if (sessions.length === 0) return slots;
  const out: (T | WeekSlot)[] = [];
  for (let day = 1; day <= 7; day++) {
    const iso = isoDateOfWeekday(day, weekOffset);
    const s = sessionOn(iso, sessions);
    if (s) {
      out.push(
        ...s.papers
          .filter((p) => d10(p.eval_date) === iso && p.start_time && p.end_time)
          .map((p) => ({
            id: COMPO_PREFIX + p.id,
            day_of_week: day,
            start_time: p.start_time!,
            end_time: p.end_time!,
            room: null,
            matieres: p.matieres,
          }))
          .sort((a, b) => minutesOf(a.start_time) - minutesOf(b.start_time)),
      );
    } else {
      out.push(...slots.filter((x) => x.day_of_week === day));
    }
  }
  return out;
}

// ------------------------------------------------------------------ trimesters

/** « Trimestre 2 » for « T2 », « trimestre 2 »… (ExamsBoardView.normalize). */
export function normalizePeriod(raw: string | null | undefined) {
  const t = (raw ?? "").trim();
  if (!t) return "Sans Trimestre";
  const lower = t.toLowerCase();
  for (const name of TRIMESTER_PERIODS) {
    const n = name.slice(-1);
    if (lower.includes(`trimestre ${n}`) || lower === `t${n}` || lower.startsWith(`t${n} `)) return name;
  }
  return t;
}

/** The trimester running today (school periods, else the year cut in three). */
export async function fetchCurrentTrimester(): Promise<string | null> {
  const { data: year } = await supabase
    .from("annees_scolaires")
    .select("id, start_date, end_date")
    .eq("is_current", true)
    .order("start_date", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!year) return null;
  const { data: custom } = await supabase
    .from("periodes_scolaires")
    .select("label, start_date, end_date")
    .eq("academic_year_id", (year as { id: string }).id);
  const ranges = trimesterRanges(year as SchoolYearDates, (custom ?? []) as CustomPeriod[]);
  const t = todayIso();
  const cur = ranges.find((r) => t >= r.from && t <= r.to) ?? (t < ranges[0].from ? ranges[0] : ranges[2]);
  return cur.label;
}
