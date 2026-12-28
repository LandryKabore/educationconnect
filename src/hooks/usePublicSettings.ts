import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";

export type PublicSettings = {
  appName: string;
  supportEmail: string | null;
  defaultYearLabel: string | null;
};

const FALLBACK: PublicSettings = { appName: "EduFaso", supportEmail: null, defaultYearLabel: null };

/**
 * What the super admin sets in « Paramètres » that everyone may see (app name, support e-mail,
 * default school year).  Falls back to the built-in values if the database function isn't there.
 */
export function usePublicSettings(): PublicSettings {
  const { data } = useQuery({
    queryKey: ["public-settings"],
    staleTime: 10 * 60_000,
    retry: false,
    queryFn: async (): Promise<PublicSettings> => {
      const { data, error } = await supabase.rpc("ef_public_settings");
      if (error || !data) return FALLBACK;
      const d = data as { app_name?: string | null; support_email?: string | null; default_year_label?: string | null };
      return {
        appName: d.app_name?.trim() || FALLBACK.appName,
        supportEmail: d.support_email?.trim() || null,
        defaultYearLabel: d.default_year_label?.trim() || null,
      };
    },
  });
  return data ?? FALLBACK;
}

/** Keeps the browser tab's title on the app name chosen in « Paramètres ». */
export function useAppTitle() {
  const { appName } = usePublicSettings();
  useEffect(() => {
    document.title = appName;
  }, [appName]);
}
