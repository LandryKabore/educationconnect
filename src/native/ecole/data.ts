import { format } from "date-fns";
import { supabase } from "@/lib/supabase";
import { fetchDeparturesSummary, fetchSchoolHomeStats, fetchStudentsWithoutClass, type SchoolHomeStats } from "@/lib/scaleApi";
import { joinProfile, personName } from "@/lib/utils";

/** Data of « Mon école » (iOS SchoolHomeView.load): same queries as the web EcoleOverview. */
export type PresenceAlert = { id: string; status: string; studentName: string; className: string; subjectName: string | null };
export type ExamLine = {
  id: string;
  title: string | null;
  date: string | null;
  start: string | null;
  end: string | null;
  className: string | null;
  subjectName: string | null;
};
export type InboxLine = { id: string; subject: string | null; body: string | null; createdAt: string; unread: boolean; sender: string | null };
export type SchoolHome = {
  classes: number;
  students: number;
  departed: number;
  teachers: number;
  subjects: number;
  yearLabel: string | null;
  stats: SchoolHomeStats | null;
  statsError: string | null;
  withoutClass: number;
  pendingExamCount: number;
  presenceAlerts: PresenceAlert[];
  pendingExams: ExamLine[];
  upcomingExams: ExamLine[];
  announcements: InboxLine[];
  messages: InboxLine[];
  unreadMessages: number;
};

const dbDow = (d = new Date()) => (d.getDay() === 0 ? 7 : d.getDay());
const count = (r: { count: number | null }) => r.count ?? 0;

type ExamRow = {
  id: string;
  title: string | null;
  eval_date: string | null;
  start_time: string | null;
  end_time: string | null;
  classes: { name: string | null } | null;
  matieres: { name: string | null } | null;
};
const toExam = (e: ExamRow): ExamLine => ({
  id: e.id,
  title: e.title,
  date: e.eval_date,
  start: e.start_time,
  end: e.end_time,
  className: e.classes?.name ?? null,
  subjectName: e.matieres?.name ?? null,
});

export async function loadSchoolHome(schoolId: string, userId: string): Promise<SchoolHome> {
  const today = format(new Date(), "yyyy-MM-dd");
  const examSelect = "id, title, eval_date, start_time, end_time, classes!inner(name, school_id), matieres(name)";
  const exams = (confirmed: boolean) => {
    let q = supabase.from("evaluations").select(examSelect).eq("type", "examen").eq("classes.school_id", schoolId).eq("admin_confirmed", confirmed);
    if (confirmed) q = q.or(`eval_date.is.null,eval_date.gte.${today}`);
    return q.order("eval_date", { ascending: true, nullsFirst: false }).limit(4);
  };
  const [classes, subjects, students, teachers, departed, year, stats, missing, alerts, pending, upcoming, pendingCount, inbox] = await Promise.all([
    supabase.from("classes").select("id", { count: "exact", head: true }).eq("school_id", schoolId),
    supabase.from("matieres").select("id", { count: "exact", head: true }).eq("school_id", schoolId),
    supabase.from("roles_utilisateurs").select("id", { count: "exact", head: true }).eq("school_id", schoolId).eq("role", "student"),
    supabase.from("roles_utilisateurs").select("id", { count: "exact", head: true }).eq("school_id", schoolId).eq("role", "teacher"),
    fetchDeparturesSummary(schoolId).then((d) => d?.total ?? 0).catch(() => 0),
    supabase.from("annees_scolaires").select("label").eq("school_id", schoolId).eq("is_current", true).maybeSingle(),
    fetchSchoolHomeStats(schoolId, today, dbDow()).then(
      (s) => ({ s, e: null as string | null }),
      (e: unknown) => ({ s: null, e: e instanceof Error ? e.message : "Chargement impossible" }),
    ),
    fetchStudentsWithoutClass(schoolId).then((r) => r?.count ?? 0).catch(() => 0),
    supabase
      .from("presences")
      .select(
        "id, status, class_section_id, matieres(name), profils:profils!presences_student_id_fkey(first_name, last_name), classes:classes!presences_class_section_id_fkey!inner(name, school_id)",
      )
      .eq("date", today)
      .eq("classes.school_id", schoolId)
      .in("status", ["absent", "late", "excused"])
      .order("status")
      .limit(6),
    exams(false),
    exams(true),
    supabase.from("evaluations").select("id, classes!inner(school_id)", { count: "exact", head: true }).eq("type", "examen").eq("admin_confirmed", false).eq("classes.school_id", schoolId),
    supabase
      .from("messages")
      .select("id, subject, body, created_at, read_at, is_announcement, sender:profils!messages_sender_id_fkey(first_name, last_name)")
      .eq("recipient_id", userId)
      .order("created_at", { ascending: false })
      .limit(30),
  ]);

  type PRow = { id: string; status: string; matieres: { name: string } | null; profils: unknown; classes: { name: string | null } | null };
  const presenceAlerts = ((alerts.data ?? []) as unknown as PRow[]).map((p) => {
    const pr = joinProfile(p.profils as never) as { first_name?: string; last_name?: string } | null;
    return {
      id: p.id,
      status: p.status,
      studentName: personName(pr?.first_name, pr?.last_name),
      className: p.classes?.name ?? "Classe",
      subjectName: p.matieres?.name ?? null,
    };
  });
  type MRow = { id: string; subject: string | null; body: string | null; created_at: string; read_at: string | null; is_announcement: boolean | null; sender: unknown };
  const rows = (inbox.data ?? []) as unknown as MRow[];
  const line = (m: MRow): InboxLine => {
    const s = joinProfile(m.sender as never) as { first_name?: string; last_name?: string } | null;
    return { id: m.id, subject: m.subject, body: m.body, createdAt: m.created_at, unread: !m.read_at, sender: s ? personName(s.first_name, s.last_name) : null };
  };
  return {
    classes: count(classes),
    subjects: count(subjects),
    students: count(students),
    teachers: count(teachers),
    departed,
    yearLabel: (year.data as { label?: string } | null)?.label ?? null,
    stats: stats.s,
    statsError: stats.e,
    withoutClass: missing,
    pendingExamCount: count(pendingCount),
    presenceAlerts,
    pendingExams: ((pending.data ?? []) as unknown as ExamRow[]).map(toExam),
    upcomingExams: ((upcoming.data ?? []) as unknown as ExamRow[]).map(toExam),
    announcements: rows.filter((m) => m.is_announcement).slice(0, 3).map(line),
    messages: rows.filter((m) => !m.is_announcement).slice(0, 3).map(line),
    unreadMessages: rows.filter((m) => !m.read_at && !m.is_announcement).length,
  };
}
