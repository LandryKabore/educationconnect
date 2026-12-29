import { supabase } from "@/lib/supabase";

/** Public address of a school logo stored in « school-logos » (Paramètres de l’école). */
export function schoolLogoUrl(path: string | null | undefined): string | null {
  return path ? supabase.storage.from("school-logos").getPublicUrl(path).data.publicUrl : null;
}
