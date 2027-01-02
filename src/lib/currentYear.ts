import { supabase } from "@/lib/supabase";

/**
 * Ids of the school years marked current, in the schools the user can see.
 * Cached for the page's life: the current year only changes when an admin starts a new one.
 */
let cache: Promise<Set<string>> | null = null;

export function currentYearIds(): Promise<Set<string>> {
  if (!cache) {
    cache = (async () => {
      const { data, error } = await supabase.from("annees_scolaires").select("id").eq("is_current", true);
      if (error) {
        cache = null;
        return new Set<string>();
      }
      return new Set(((data ?? []) as { id: string }[]).map((r) => r.id));
    })();
  }
  return cache;
}

/** Forget the cached years (after an admin starts a new school year). */
export function resetCurrentYearCache() {
  cache = null;
}

type WithClass = { classes?: { academic_year_id?: string | null } | null };

/**
 * Keep only rows whose class belongs to a current school year. Last year's classes stay in the
 * database for history; listing them too showed every class and lesson twice (6ème A with
 * 51 élèves, then 6ème A with 0). The embed must select `classes(…, academic_year_id)`.
 * Rows with no year, or when no year is marked current, are kept.
 */
export async function onlyCurrentYear<T extends WithClass>(rows: T[]): Promise<T[]> {
  const years = await currentYearIds();
  if (years.size === 0) return rows;
  return rows.filter((r) => {
    const y = r.classes?.academic_year_id;
    return !y || years.has(y);
  });
}
