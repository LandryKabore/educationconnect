import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CircleCheck, CircleHelp, Check, Settings } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { useTabTour, coachTarget, type CoachMarkStep } from "@/native/common/CoachMarks";
import { Loading } from "@/native/ecole/ui";
import { BannerStat, INK, MUTED, Notices, PButton, PPanel, PlatformBanner, audit } from "./kit";

/** Android super admin « Paramètres » = iOS PlatformSettingsScreen (web AdminSettings). */
const STEPS: CoachMarkStep[] = [
  { id: "ap.form", icon: <Settings />, title: "La plateforme", message: "Le site utilisé dans les liens d’invitation, le nom de l’application, l’e-mail de support et l’année par défaut." },
  { id: "ap.save", icon: <CircleCheck />, title: "Enregistrer", message: "Le site d’invitation et le nom de l’application sont obligatoires." },
  { id: "ap.help", icon: <CircleHelp />, title: "Revoir ce guide", message: "Touchez ce bouton à tout moment pour relancer la visite." },
];
type Form = { site: string; appName: string; support: string; year: string };
const EMPTY: Form = { site: "", appName: "", support: "", year: "" };

export default function PlatformSettingsNative() {
  const [base, setBase] = useState<Form>(EMPTY);
  const [form, setForm] = useState<Form>(EMPTY);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ["platform-settings-ios"],
    queryFn: async () => {
      const { data, error: e } = await supabase.from("platform_settings").select("*").eq("id", 1).single();
      if (e) throw e;
      const r = data as { invite_site_url?: string | null; app_name?: string | null; support_email?: string | null; default_year_label?: string | null };
      return { site: r.invite_site_url ?? "", appName: r.app_name ?? "", support: r.support_email ?? "", year: r.default_year_label ?? "" } as Form;
    },
  });
  useEffect(() => {
    if (q.data) {
      setBase(q.data);
      setForm(q.data);
    }
  }, [q.data]);
  const tour = useTabTour("admin-parametres", STEPS);
  const ready = !q.isLoading;
  useEffect(() => {
    if (ready) tour.autoStartOnce();
  }, [ready, tour]);
  if (!ready) return <Loading />;
  const dirty = JSON.stringify(form) !== JSON.stringify(base);

  const save = async () => {
    if (!dirty) return;
    if (!form.site.trim() || !form.appName.trim()) return setError("URL d'invitation et nom de l'application sont obligatoires");
    setSaving(true);
    const p = {
      invite_site_url: form.site.trim(),
      app_name: form.appName.trim(),
      support_email: form.support.trim() || null,
      default_year_label: form.year.trim() || null,
      updated_at: new Date().toISOString(),
    };
    const { error: e } = await supabase.from("platform_settings").update(p).eq("id", 1);
    if (e) {
      setSaving(false);
      return setError("Impossible d'enregistrer les paramètres");
    }
    await audit("update_settings", "platform_settings", "1", { invite_site_url: p.invite_site_url, app_name: p.app_name, support_email: p.support_email, default_year_label: p.default_year_label });
    setSaving(false);
    setNotice("Paramètres enregistrés.");
    setError(null);
    void q.refetch();
  };
  const field = (label: string, placeholder: string, k: keyof Form, opts: { required?: boolean; type?: string } = {}) => (
    <label className="block space-y-1.5">
      <span className={cn("text-[15px] font-semibold", INK)}>
        {label}
        {opts.required ? <span className="text-[#d4372e]"> *</span> : null}
      </span>
      <input
        type={opts.type ?? "text"}
        value={form[k]}
        onChange={(e) => setForm({ ...form, [k]: e.target.value })}
        placeholder={placeholder}
        autoCapitalize={opts.type ? "none" : "sentences"}
        className={cn(
          "min-h-[44px] w-full rounded-[6px] border bg-white px-3 text-[15px] outline-none placeholder:text-[#94a3b8] dark:bg-[var(--surface)]",
          opts.required && !form[k].trim() ? "border-[#f59e0b]/60" : "border-[#e2e8f0] dark:border-[var(--border)]",
          INK,
        )}
      />
    </label>
  );
  return (
    <div className="space-y-3.5 pb-8">
      <PlatformBanner title="Paramètres" subtitle="Configuration globale de la plateforme EduFaso." onHelp={tour.start} helpId="ap.help">
        <div className="flex gap-2">
          <BannerStat label="Application" value={base.appName || "EduFaso"} />
          <BannerStat label="Année par défaut" value={base.year || "—"} />
        </div>
      </PlatformBanner>
      <PPanel icon={<Settings />} title="Configuration" subtitle="Utilisée par toutes les écoles." coach="ap.form">
        {field("URL du site d’invitation", "https://edufaso.example.com", "site", { required: true, type: "url" })}
        {field("Nom de l’application", "EduFaso", "appName", { required: true })}
        {field("E-mail de support", "support@edufaso.bf", "support", { type: "email" })}
        {field("Libellé d’année scolaire par défaut", "2025-2026", "year")}
      </PPanel>
      <Notices notice={notice} error={error ?? (q.error ? "Impossible de charger les paramètres." : null)} />
      <div className="space-y-1.5" {...coachTarget("ap.save")}>
        <PButton icon={<Check />} busy={saving} disabled={!dirty} onClick={() => void save()}>
          {saving ? "Enregistrement…" : "Enregistrer"}
        </PButton>
        <p className={cn("text-center text-[12px]", dirty ? "text-[#b45309] dark:text-amber-300" : MUTED)}>{dirty ? "Modifications non enregistrées" : "Aucune modification"}</p>
      </div>
      {tour.overlay}
    </div>
  );
}
