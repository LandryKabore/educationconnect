import { format } from "date-fns";
import { supabase } from "@/lib/supabase";
import { fetchTeacherClassStats } from "@/lib/scaleApi";
import { fetchCompositionSessions, currentComposition, sessionOn, type CompositionSession } from "@/native/eleve/data";
import { frDate, isoWeekday, minutesOf, nowMinutes, subjectBorder } from "@/native/eleve/kit";

/**
 * Data of the iOS teacher portal (TeacherLessons.swift + the EduAPI teacher calls).
 * A teacher's day is made of LESSONS (one timetable slot on one date); each lesson has two jobs:
 * the roll call (presences for class + subject + date) and the cahier de textes entry.
 */
export const LATE_DAYS = 7;
export const GRADING_DAYS = 45;

export type Job = "done" | "partial" | "todo";
export type Timing = "upcoming" | "live" | "over";

export type TeacherSlot = {
  id: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  room: string | null;
  class_section_id: string | null;
  subject_id: string | null;
  matieres: { id?: string; name: string } | null;
  classes: { id?: string; name: string; grade_level?: string | null } | null;
};

export type TeacherEval = {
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
  class_section_id: string | null;
  teacher_id: string | null;
  description: string | null;
  created_at?: string | null;
  matieres: { name: string } | null;
  classes: { name: string } | null;
};

export type Lesson = {
  id: string;
  slotId: string;
  date: string;
  classId: string;
  className: string;
  subjectId: string;
  subjectName: string;
  start: string;
  end: string;
  room: string | null;
  timing: Timing;
  studentCount: number;
  appel: Job;
  cahier: Job;
  appelDue: boolean;
  cahierDue: boolean;
  isLate: boolean;
};

export type Ungraded = { evaluation: TeacherEval; missing: number; studentCount: number };

export type Snapshot = {
  slots: TeacherSlot[];
  students: Record<string, number>;
  presences: { class_section_id: string; subject_id: string | null; date: string }[];
  entries: { id: string; creneau_id: string | null; class_section_id: string | null; subject_id: string | null; entry_date: string }[];
  ungraded: Ungraded[];
  pendingExams: TeacherEval[];
  compositions: Record<string, CompositionSession[]>;
};

export const emptySnapshot = (): Snapshot => ({ slots: [], students: {}, presences: [], entries: [], ungraded: [], pendingExams: [], compositions: {} });

const iso = (d: Date) => format(d, "yyyy-MM-dd");
const addDays = (d: Date, n: number) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};

export const TYPE_LABEL: Record<string, string> = {
  interrogation: "Interrogation",
  devoir: "Exercice de maison",
  examen: "Examen",
  composition: "Composition",
};
export const typeLabel = (t: string | null | undefined) => TYPE_LABEL[t ?? ""] ?? "Évaluation";

/** The composition session of a class on a date (CompositionSchedule.session(of:on:in:)). */
export function compositionOf(classId: string | null | undefined, date: string, byClass: Record<string, CompositionSession[]>) {
  if (!classId) return undefined;
  return sessionOn(date, byClass[classId] ?? []);
}

/** Lessons from LATE_DAYS days ago to today (Sunday has none). */
export function buildLessons(s: Snapshot, now = new Date()): Lesson[] {
  const roll = new Map<string, number>();
  for (const p of s.presences) {
    const k = `${p.class_section_id}|${p.subject_id ?? ""}|${p.date.slice(0, 10)}`;
    roll.set(k, (roll.get(k) ?? 0) + 1);
  }
  const today = iso(now);
  const nowMin = nowMinutes(now);
  const out: Lesson[] = [];
  for (let back = LATE_DAYS; back >= 0; back--) {
    const d = addDays(now, -back);
    const dow = isoWeekday(d);
    if (dow === 7) continue;
    const date = iso(d);
    for (const slot of s.slots) {
      if (slot.day_of_week !== dow || !slot.class_section_id) continue;
      const classId = slot.class_section_id;
      if (compositionOf(classId, date, s.compositions)) continue;
      const subjectId = slot.subject_id ?? "";
      const timing: Timing =
        date < today || nowMin >= minutesOf(slot.end_time) ? "over" : nowMin >= minutesOf(slot.start_time) ? "live" : "upcoming";
      const recorded = roll.get(`${classId}|${subjectId}|${date}`) ?? 0;
      const count = s.students[classId] ?? 0;
      const appel: Job = count > 0 && recorded >= count ? "done" : recorded > 0 ? "partial" : "todo";
      const entry =
        s.entries.find((e) => e.creneau_id === slot.id && e.entry_date.slice(0, 10) === date) ??
        s.entries.find((e) => !e.creneau_id && e.class_section_id === classId && e.subject_id === subjectId && e.entry_date.slice(0, 10) === date);
      const cahier: Job = entry ? "done" : "todo";
      const appelDue = timing !== "upcoming" && count > 0;
      const cahierDue = timing === "over";
      out.push({
        id: `${slot.id}|${date}`,
        slotId: slot.id,
        date,
        classId,
        className: slot.classes?.name ?? "Classe",
        subjectId,
        subjectName: slot.matieres?.name ?? "Cours",
        start: slot.start_time,
        end: slot.end_time,
        room: slot.room,
        timing,
        studentCount: count,
        appel,
        cahier,
        appelDue,
        cahierDue,
        isLate: (appelDue && appel !== "done") || (cahierDue && cahier !== "done"),
      });
    }
  }
  return out;
}

export const todayLessons = (lessons: Lesson[], now = new Date()) =>
  lessons.filter((l) => l.date === iso(now)).sort((a, b) => a.start.localeCompare(b.start));

/** Late lessons, newest day first. */
export function lateLessons(lessons: Lesson[], now = new Date()) {
  const today = iso(now);
  return lessons
    .filter((l) => l.isLate && (l.date < today || l.timing === "over"))
    .sort((a, b) => (a.date !== b.date ? b.date.localeCompare(a.date) : a.start.localeCompare(b.start)));
}

/** Next day after today with lessons (« no class today » days). */
export function nextLessonDay(slots: TeacherSlot[], compositions: Record<string, CompositionSession[]>, now = new Date()) {
  for (let i = 1; i <= 7; i++) {
    const d = addDays(now, i);
    const dow = isoWeekday(d);
    if (dow === 7) continue;
    const date = iso(d);
    const day = slots
      .filter((s) => s.day_of_week === dow && !compositionOf(s.class_section_id, date, compositions))
      .sort((a, b) => a.start_time.localeCompare(b.start_time));
    if (day[0]) return { date, first: day[0], count: day.length };
  }
  return null;
}

/** Classes composing today or within a week (CompositionSchedule.teacherCurrent). */
export function teacherCurrentCompositions(byClass: Record<string, CompositionSession[]>) {
  const out: { classId: string; session: CompositionSession }[] = [];
  for (const [classId, sessions] of Object.entries(byClass)) {
    const s = currentComposition(sessions, 7);
    if (s) out.push({ classId, session: s });
  }
  return out.sort((a, b) => (a.session.starts_on ?? "").localeCompare(b.session.starts_on ?? ""));
}

// ------------------------------------------------------------------ fetchers

async function readAll<T>(page: (a: number, b: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  for (let start = 0; ; start += 1000) {
    const { data, error } = await page(start, start + 999);
    if (error) throw error;
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < 1000) break;
  }
  return out;
}

export async function fetchTeacherTimetable(teacherId: string, schoolId?: string | null): Promise<TeacherSlot[]> {
  let q = supabase
    .from("creneaux_edt")
    .select("id, day_of_week, start_time, end_time, room, class_section_id, subject_id, matieres(id, name), classes:class_section_id!inner(id, name, grade_level, school_id)")
    .eq("teacher_id", teacherId);
  if (schoolId) q = q.eq("classes.school_id", schoolId);
  const { data, error } = await q.order("day_of_week", { ascending: true }).order("start_time", { ascending: true });
  if (error) throw error;
  return (data ?? []) as unknown as TeacherSlot[];
}

export type Assignment = {
  id: string;
  class_section_id: string;
  subject_id: string | null;
  classes: { id: string; name: string; grade_level: string | null } | null;
  matieres: { id: string; name: string } | null;
};

export async function fetchAssignments(teacherId: string, schoolId?: string | null): Promise<Assignment[]> {
  let q = supabase
    .from("affectations_enseignement")
    .select("id, class_section_id, subject_id, classes:class_section_id!inner(id, name, grade_level, school_id), matieres(id, name)")
    .eq("teacher_id", teacherId);
  if (schoolId) q = q.eq("classes.school_id", schoolId);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as unknown as Assignment[];
}

export async function fetchClassStats(classIds: string[]) {
  if (classIds.length === 0) return { counts: {} as Record<string, number>, averages: [] as { classId: string; subjectId: string; avg: number; n: number }[] };
  const r = await fetchTeacherClassStats(classIds);
  return { counts: r?.counts ?? {}, averages: r?.averages ?? [] };
}

/** Number of grades entered per evaluation. */
export async function fetchGradeCounts(evaluationIds: string[]): Promise<Record<string, number>> {
  if (evaluationIds.length === 0) return {};
  const rows = await readAll<{ evaluation_id: string }>((a, b) =>
    supabase.from("notes").select("evaluation_id").in("evaluation_id", evaluationIds).range(a, b),
  );
  const out: Record<string, number> = {};
  for (const r of rows) out[r.evaluation_id] = (out[r.evaluation_id] ?? 0) + 1;
  return out;
}

const EVAL_COLS =
  "id, title, eval_date, start_time, end_time, type, period_label, max_score, admin_confirmed, subject_id, class_section_id, teacher_id, description, created_at, matieres(name), classes(name)";

export async function fetchTeacherEvaluations(teacherId: string, classIds: string[], type?: string): Promise<TeacherEval[]> {
  if (classIds.length === 0) return [];
  let q = supabase.from("evaluations").select(EVAL_COLS).eq("teacher_id", teacherId).in("class_section_id", classIds);
  if (type) q = q.eq("type", type);
  const { data, error } = await q.order("eval_date", { ascending: false, nullsFirst: true });
  if (error) throw error;
  return (data ?? []) as unknown as TeacherEval[];
}

/** TeacherLessons.load */
export async function loadSnapshot(teacherId: string, schoolId?: string | null, now = new Date()): Promise<Snapshot> {
  const snap = emptySnapshot();
  snap.slots = await fetchTeacherTimetable(teacherId, schoolId);
  const classIds = [...new Set(snap.slots.map((s) => s.class_section_id).filter(Boolean) as string[])].sort();
  const today = iso(now);
  const from = iso(addDays(now, -LATE_DAYS));
  const since = iso(addDays(now, -GRADING_DAYS));
  const [presences, entries, evalsRes, compos] = await Promise.all([
    classIds.length === 0
      ? Promise.resolve([])
      : readAll<Snapshot["presences"][number]>((a, b) =>
          supabase.from("presences").select("class_section_id, subject_id, date").in("class_section_id", classIds).gte("date", from).lte("date", today).range(a, b),
        ),
    readAll<Snapshot["entries"][number]>((a, b) =>
      supabase.from("cahier_entrees").select("id, creneau_id, class_section_id, subject_id, entry_date").eq("teacher_id", teacherId).gte("entry_date", from).lte("entry_date", today).range(a, b),
    ),
    supabase
      .from("evaluations")
      .select(EVAL_COLS)
      .eq("teacher_id", teacherId)
      .in("type", ["interrogation", "examen"])
      .or(`eval_date.gte.${since},eval_date.is.null`)
      .order("eval_date", { ascending: false }),
    Promise.all(classIds.map(async (c) => [c, await fetchCompositionSessions(c).catch(() => [])] as const)),
  ]);
  if (evalsRes.error) throw evalsRes.error;
  snap.presences = presences;
  snap.entries = entries;
  snap.compositions = Object.fromEntries(compos.filter(([, v]) => v.length > 0));
  const rows = (evalsRes.data ?? []) as unknown as TeacherEval[];
  snap.pendingExams = rows.filter((r) => r.type === "examen" && r.admin_confirmed !== true && (r.eval_date ? r.eval_date.slice(0, 10) >= today : true));
  const past = rows.filter((r) => r.eval_date && r.eval_date.slice(0, 10) <= today && (r.type === "interrogation" || r.admin_confirmed === true));
  const allClassIds = [...new Set([...classIds, ...(past.map((p) => p.class_section_id).filter(Boolean) as string[])])];
  snap.students = (await fetchClassStats(allClassIds)).counts;
  if (past.length > 0) {
    const graded = await fetchGradeCounts(past.map((p) => p.id));
    snap.ungraded = past
      .map((r) => {
        const count = snap.students[r.class_section_id ?? ""] ?? 0;
        const missing = Math.max(0, count - (graded[r.id] ?? 0));
        return missing > 0 && count > 0 ? { evaluation: r, missing, studentCount: count } : null;
      })
      .filter((x): x is Ungraded => !!x)
      .sort((a, b) => (b.evaluation.eval_date ?? "").localeCompare(a.evaluation.eval_date ?? ""));
  }
  return snap;
}

/** Unread discussions of the inbox (iOS fetchInbox filter readAt == nil && !isAnnouncement). */
export async function fetchUnreadMessages(userId: string): Promise<number> {
  const { count } = await supabase
    .from("messages")
    .select("id", { count: "exact", head: true })
    .eq("recipient_id", userId)
    .is("read_at", null)
    .eq("is_announcement", false);
  return count ?? 0;
}

// ------------------------------------------------------------------ class helpers

const PROGRESSION = ["cp1", "cp2", "ce1", "ce2", "cm1", "cm2", "6eme", "5eme", "4eme", "3eme", "seconde", "premiere", "terminale"];
const compactKey = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

/** TeacherClassesView.gradeRank: CP1 … Terminale. */
export function gradeRank(name: string, gradeLevel?: string | null) {
  for (const key of [gradeLevel, name].filter(Boolean).map((x) => compactKey(x!))) {
    const i = PROGRESSION.findIndex((p) => key === p || key.startsWith(p));
    if (i >= 0) return i;
  }
  return PROGRESSION.length + 1;
}

export const byGrade = <T extends { className: string; gradeLevel?: string | null }>(a: T, b: T) => {
  const ra = gradeRank(a.className, a.gradeLevel);
  const rb = gradeRank(b.className, b.gradeLevel);
  return ra !== rb ? ra - rb : a.className.localeCompare(b.className, "fr", { numeric: true });
};

/** « 6A », « 3A », « CM2 »… (TeacherClassesView.shortName). */
export function shortName(name: string) {
  const parts = name.split(/\s+/).filter(Boolean);
  const first = parts[0];
  if (!first) return "";
  if (parts.length === 1) return first.slice(0, 3);
  const head = /^\d/.test(first) ? (/^\d+/.exec(first)?.[0] ?? "") : first.slice(0, first.length <= 3 ? 3 : 1);
  return head + parts[parts.length - 1]!.slice(0, 2);
}

export const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

export type ClassGroup = { classId: string; className: string; gradeLevel: string | null; subjects: { id: string; name: string }[] };

/** Assignments grouped by class (with the teacher's subjects there), CP1 → Terminale. */
export function groupAssignments(rows: Assignment[]): ClassGroup[] {
  const map = new Map<string, ClassGroup>();
  for (const r of rows) {
    const c = map.get(r.class_section_id) ?? { classId: r.class_section_id, className: r.classes?.name ?? "Classe", gradeLevel: r.classes?.grade_level ?? null, subjects: [] };
    const sid = r.subject_id ?? r.matieres?.id ?? r.id;
    if (!c.subjects.some((s) => s.id === sid)) c.subjects.push({ id: sid, name: r.matieres?.name ?? "Matière" });
    map.set(r.class_section_id, c);
  }
  return [...map.values()].sort(byGrade);
}

export const isoDay = iso;
export const shiftDay = (isoDate: string, n: number) => iso(addDays(new Date(`${isoDate}T12:00:00`), n));

export const PERIODS = ["Trimestre 1", "Trimestre 2", "Trimestre 3"];
export const classColor = (name: string) => subjectBorder(name);
export const dayLabel = (isoDate: string) => frDate(isoDate.slice(0, 10), "EEE d MMM");
