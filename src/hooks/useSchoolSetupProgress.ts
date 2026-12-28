import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import { isSchoolFormComplete, schoolToForm } from "@/lib/schoolForm";
import { fetchClassStudentCounts, fetchStudentsWithoutClass } from "@/lib/scaleApi";
import {
  type SetupCounts,
  setupProgress,
  SCHOOL_SETUP_STEPS,
  evaluateSetupStep,
  setupStepDetail,
} from "@/lib/schoolSetup";

/** Every row of a large query, 1,000 at a time (the API's page size). */
async function fetchAll<T>(build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>) {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build(from, from + 999);
    if (error) throw error;
    out.push(...(data ?? []));
    if (!data || data.length < 1000) return out;
  }
}

export function useSchoolSetupProgress() {
  const { schoolId } = useAuth();

  const query = useQuery({
    queryKey: ["school-setup", schoolId, "v5"],
    enabled: !!schoolId,
    queryFn: async (): Promise<SetupCounts> => {
      const sid = schoolId!;
      const role = (r: string) =>
        supabase.from("roles_utilisateurs").select("id", { count: "exact", head: true }).eq("school_id", sid).eq("role", r).eq("active", true);

      const [schoolRes, yearsRes, teachersRes, studentsRes, parentsRes, withoutClass, perClass] = await Promise.all([
        supabase.from("ecoles").select("name, code, school_type, region, city, address, phone, email").eq("id", sid).maybeSingle(),
        supabase.from("annees_scolaires").select("id, is_current").eq("school_id", sid),
        role("teacher"),
        role("student"),
        role("parent"),
        fetchStudentsWithoutClass(sid).catch(() => ({ count: 0, sample: [] })),
        fetchClassStudentCounts(sid).catch(() => ({}) as Record<string, number>),
      ]);

      const years = (yearsRes.data ?? []) as { id: string; is_current: boolean }[];
      const current = years.find((y) => y.is_current);
      // everything below is about the current year's classes
      const { data: cls } = current
        ? await supabase.from("classes").select("id, name, creneaux_edt(count)").eq("school_id", sid).eq("academic_year_id", current.id)
        : { data: [] };
      // timetable slots per class are counted by the database, not downloaded
      const classRows = (cls ?? []) as unknown as { id: string; name: string; creneaux_edt: { count: number }[] | null }[];
      const classIds = classRows.map((c) => c.id);

      const [prog, assign] = classIds.length
        ? await Promise.all([
            fetchAll<{ class_section_id: string; subject_id: string }>((f, t) =>
              supabase.from("programme_classe").select("class_section_id, subject_id").in("class_section_id", classIds).order("id").range(f, t),
            ),
            fetchAll<{ class_section_id: string; subject_id: string }>((f, t) =>
              supabase.from("affectations_enseignement").select("class_section_id, subject_id").in("class_section_id", classIds).order("id").range(f, t),
            ),
          ])
        : [[], []];

      const withProg = new Set(prog.map((p) => p.class_section_id));
      const taught = new Set(assign.map((a) => `${a.class_section_id}|${a.subject_id}`));
      const withSlots = new Set(classRows.filter((c) => (c.creneaux_edt?.[0]?.count ?? 0) > 0).map((c) => c.id));
      const counts = perClass as Record<string, number>;

      return {
        profileComplete: schoolRes.data ? isSchoolFormComplete(schoolToForm(schoolRes.data)) : false,
        years: years.length,
        currentYear: !!current,
        classes: classIds.length,
        classesWithoutProgramme: classIds.filter((id) => !withProg.has(id)).length,
        programmePairs: prog.length,
        pairsWithoutTeacher: prog.filter((p) => !taught.has(`${p.class_section_id}|${p.subject_id}`)).length,
        teachers: teachersRes.count ?? 0,
        students: studentsRes.count ?? 0,
        classesWithoutStudents: classIds.filter((id) => !(counts[id] > 0)).length,
        emptyClasses: classRows
          .filter((c) => !(counts[c.id] > 0))
          .map((c) => ({ id: c.id, name: c.name }))
          .sort((a, b) => a.name.localeCompare(b.name, "fr", { numeric: true })),
        studentsWithoutClass: withoutClass.count ?? 0,
        parents: parentsRes.count ?? 0,
        classesWithoutTimetable: classIds.filter((id) => !withSlots.has(id)).length,
      };
    },
  });

  const counts = query.data;
  const progress = counts ? setupProgress(counts) : null;
  const steps = counts
    ? SCHOOL_SETUP_STEPS.map((step) => ({
        ...step,
        status: evaluateSetupStep(step.id, counts),
        detail: setupStepDetail(step.id, counts),
      }))
    : [];

  const nextStep = steps.find((s) => s.status === "todo");

  return {
    ...query,
    counts,
    progress,
    steps,
    nextStep,
  };
}
