import { SectionTabs } from "@/components/admin/SectionTabs";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { logAudit } from "@/lib/audit";
import type { PlatformSettings } from "@/lib/types";
import { Button, Input, Label } from "@/components/ui";
import { PageBanner } from "@/components/PageBanner";
import { Modal } from "@/components/Modal";

type SettingsForm = {
  invite_site_url: string;
  app_name: string;
  support_email: string;
  default_year_label: string;
};

function toForm(settings: PlatformSettings): SettingsForm {
  return {
    invite_site_url: settings.invite_site_url ?? "",
    app_name: settings.app_name ?? "",
    support_email: settings.support_email ?? "",
    default_year_label: settings.default_year_label ?? "",
  };
}

export default function AdminSettings() {
  const qc = useQueryClient();
  const [form, setForm] = useState<SettingsForm>({
    invite_site_url: "",
    app_name: "",
    support_email: "",
    default_year_label: "",
  });
  const [saving, setSaving] = useState(false);

  const { data: settings, isLoading } = useQuery({
    queryKey: ["platform-settings"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("platform_settings")
        .select("*")
        .eq("id", 1)
        .single();
      if (error) throw error;
      return data as PlatformSettings;
    },
  });

  const baseline = useMemo(
    () => (settings ? toForm(settings) : null),
    [settings],
  );

  useEffect(() => {
    if (baseline) setForm(baseline);
  }, [baseline]);

  const setField = (key: keyof SettingsForm, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  // is the database function that shares these values with everyone in place?
  const { data: live } = useQuery({
    queryKey: ["public-settings-live"],
    retry: false,
    queryFn: async () => {
      const { error } = await supabase.rpc("ef_public_settings");
      return !error;
    },
  });

  const [review, setReview] = useState(false);
  const changes = baseline
    ? (
        [
          ["Nom de l’application", baseline.app_name, form.app_name.trim()],
          ["E-mail de support", baseline.support_email, form.support_email.trim()],
          ["Année scolaire par défaut", baseline.default_year_label, form.default_year_label.trim()],
        ] as [string, string, string][]
      ).filter(([, a, b]) => a !== b)
    : [];

  const handleSave = async () => {
    if (!form.app_name.trim()) {
      toast.error("Le nom de l’application est obligatoire");
      return;
    }
    if (form.support_email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.support_email.trim())) {
      toast.error("E-mail de support : adresse invalide");
      return;
    }
    if (form.default_year_label.trim() && !/^\d{4}-\d{4}$/.test(form.default_year_label.trim())) {
      toast.error("Année scolaire : au format 2026-2027");
      return;
    }
    setSaving(true);
    const payload = {
      app_name: form.app_name.trim(),
      support_email: form.support_email.trim() || null,
      default_year_label: form.default_year_label.trim() || null,
      updated_at: new Date().toISOString(),
    };
    const { error } = await supabase.from("platform_settings").update(payload).eq("id", 1);
    setSaving(false);
    if (error) {
      toast.error("Impossible d'enregistrer les paramètres");
      return;
    }
    await logAudit("update_settings", "platform_settings", "1", payload);
    toast.success("Paramètres enregistrés");
    setReview(false);
    void qc.invalidateQueries({ queryKey: ["platform-settings"] });
    void qc.invalidateQueries({ queryKey: ["public-settings"] });
  };

  if (isLoading) return <p className="text-slate-500">Chargement…</p>;

  const field = (
    key: keyof SettingsForm,
    label: string,
    where: string,
    props: { placeholder?: string; type?: string },
  ) => (
    <div className="grid gap-2 border-b border-slate-100 px-5 py-4 last:border-b-0 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] sm:gap-6 dark:border-[var(--border)]">
      <div>
        <Label htmlFor={key} className="text-sm font-semibold">
          {label}
        </Label>
        <p className="mt-0.5 text-xs text-slate-500">{where}</p>
      </div>
      <Input id={key} value={form[key]} onChange={(e) => setField(key, e.target.value)} {...props} />
    </div>
  );

  return (
    <div>
      <PageBanner eyebrow="Plateforme" title="Paramètres" subtitle="Ce qui vaut pour toutes les écoles de la plateforme" />
      <SectionTabs group="plateforme" />

      {live === false ? (
        <div className="mb-4 max-w-3xl rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          <p className="font-semibold">Pas encore visible par les utilisateurs</p>
          <p className="mt-0.5">Vos réglages sont enregistrés, mais la mise à jour de la base de données qui les partage avec les écoles et la page de connexion n’est pas encore appliquée.</p>
        </div>
      ) : null}

      <div className="max-w-3xl overflow-hidden rounded-md border border-slate-200 bg-white dark:border-[var(--border)] dark:bg-[var(--surface)]">
        {field("app_name", "Nom de l’application", "Le titre de l’onglet du navigateur, pour tout le monde.", {})}
        {field("support_email", "E-mail de support", "Proposé sur la page de connexion (« Un souci pour vous connecter ? ») et dans l’aide, à côté de « Signaler un problème ». Vide : rien n’est affiché.", {
          type: "email",
          placeholder: "support@edufaso.bf",
        })}
        {field("default_year_label", "Année scolaire par défaut", "Pré-remplie quand une école crée une nouvelle année scolaire (si elle ne l’a pas déjà).", { placeholder: "2026-2027" })}
        <div className="grid gap-2 bg-slate-50 px-5 py-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] sm:gap-6 dark:bg-slate-900/40">
          <div>
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-50">Site des invitations</p>
            <p className="mt-0.5 text-xs text-slate-500">Les liens d’invitation sont construits par le serveur, qui a son propre réglage ; il ne se change pas ici.</p>
          </div>
          <p className="self-center break-all text-sm text-slate-600 dark:text-slate-300">{settings?.invite_site_url || "—"}</p>
        </div>
      </div>

      <div className="mt-4 flex max-w-3xl flex-wrap items-center gap-3">
        <Button type="button" disabled={changes.length === 0 || saving} onClick={() => setReview(true)}>
          Enregistrer…
        </Button>
        {changes.length > 0 ? (
          <>
            <Button type="button" variant="outline" onClick={() => baseline && setForm(baseline)}>
              Annuler les modifications
            </Button>
            <span className="text-sm text-amber-700">
              {changes.length} modification{changes.length > 1 ? "s" : ""} non enregistrée{changes.length > 1 ? "s" : ""}
            </span>
          </>
        ) : (
          <span className="text-sm text-slate-500">Aucune modification</span>
        )}
      </div>

      {review ? (
        <Modal open title="Enregistrer ces paramètres ?" onClose={() => (saving ? undefined : setReview(false))}>
          <p className="mb-3 text-sm text-slate-600 dark:text-slate-300">Ils s’appliquent à toutes les écoles :</p>
          <ul className="space-y-1.5 rounded-md bg-slate-50 p-3 text-sm dark:bg-slate-900/40">
            {changes.map(([k, a, b]) => (
              <li key={k}>
                <span className="font-semibold">{k} :</span> <span className="text-slate-500 line-through">{a || "vide"}</span> →{" "}
                <span className="font-semibold text-brand-800 dark:text-brand-100">{b || "vide"}</span>
              </li>
            ))}
          </ul>
          <div className="mt-5 flex justify-end gap-2">
            <Button type="button" variant="outline" disabled={saving} onClick={() => setReview(false)}>
              Retour
            </Button>
            <Button type="button" disabled={saving} onClick={() => void handleSave()}>
              {saving ? "Enregistrement…" : "Enregistrer"}
            </Button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
