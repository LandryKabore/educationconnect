import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { sortClassesByProgression } from "@/lib/classCatalog";
import type { ClassSection } from "@/lib/types";

/** The school year marked current, if any. */
export async function currentYearId(schoolId: string): Promise<string | null> {
  const { data } = await supabase
    .from("annees_scolaires")
    .select("id")
    .eq("school_id", schoolId)
    .eq("is_current", true)
    .maybeSingle();
  return (data as { id: string } | null)?.id ?? null;
}

/**
 * The classes of the current school year, in school order. Last year's classes only hold history:
 * listing them too showed every class twice (CM2 A, CM2 A…) once a second year existed.
 */
export function useCurrentClasses(schoolId: string | null | undefined) {
  return useQuery({
    queryKey: ["classes", schoolId, "current"],
    enabled: !!schoolId,
    queryFn: async () => {
      const year = await currentYearId(schoolId!);
      let q = supabase.from("classes").select("*").eq("school_id", schoolId!);
      if (year) q = q.or(`academic_year_id.eq.${year},academic_year_id.is.null`);
      const { data, error } = await q.order("name");
      if (error) throw error;
      return sortClassesByProgression((data ?? []) as ClassSection[]);
    },
  });
}
