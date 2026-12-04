import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Building2, CheckCircle2, CircleHelp, CreditCard, MapPin, Phone } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { FamilyAccountsCard } from "@/components/FamilyAccountsCard";
import { SCHOOL_TYPES, emptySchoolForm, formToSchoolPayload, schoolToForm, type SchoolFormFields } from "@/lib/schoolForm";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { coachTarget, useTabTour, type CoachMarkStep } from "@/native/common/CoachMarks";
import { HOME_CARD, INK, MUTED, SchoolBanner } from "./ui";

/** Android « Paramètres école » = iOS SchoolSettingsView (Identité / Localisation / Contact, compteur « à remplir », abonnement). */
const STEPS: CoachMarkStep[] = [
  { id: "pr.identity", icon: <Building2 />, title: "Identité", message: "Le nom, le code et le type d’établissement figurent sur chaque bulletin." },
  { id: "pr.save", icon: <CheckCircle2 />, title: "Enregistrer", message: "Tous les champs marqués * sont nécessaires pour que l’étape « Profil de l’école » soit faite." },
  { id: "pr.help", icon: <CircleHelp />, title: "Revoir ce guide", message: "Touchez ce bouton à tout moment pour relancer la visite." },
];
const BILLING: Record<string, string> = { trial: "Période d’essai", trialing: "Période d’essai", active: "Actif", past_due: "Paiement en retard", canceled: "Annulé", cancelled: "Annulé" };
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export default function SchoolSettingsNative() {
  const { schoolId, schools, refreshProfile } = useAuth();
  const qc = useQueryClient();
  const school = schools.find((s) => s.id === schoolId);
  const [form, setForm] = useState<SchoolFormFields>(emptySchoolForm);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (school) setForm({ ...schoolToForm(school), schoolType: school.school_type || "primaire" });
  }, [school]);
  const tour = useTabTour("parametres-ecole", STEPS);
  useEffect(() => {
    if (school) tour.autoStartOnce();
  }, [school, tour]);
  const miss = (keys: (keyof SchoolFormFields)[]) => keys.filter((k) => !form[k].trim()).length;
  const typeLabel = useMemo(() => SCHOOL_TYPES.find((t) => t.value === school?.school_type)?.label ?? "—", [school]);
  if (!schoolId || !school) return <p className={cn("py-10 text-center text-[15px]", MUTED)}>Aucune école associée à votre compte.</p>;
  const set = (k: keyof SchoolFormFields) => (v: string) => setForm((f) => ({ ...f, [k]: v }));
  const save = async () => {
    setSaving(true);
    setMessage(null);
    setError(null);
    const p = formToSchoolPayload(form);
    const { error: e } = await supabase.from("ecoles").update({ ...p, email: p.email?.toLowerCase() }).eq("id", schoolId);
    setSaving(false);
    if (e) return setError(e.message || "Impossible d’enregistrer");
    setMessage("Profil de l’école mis à jour.");
    await refreshProfile();
    void qc.invalidateQueries({ queryKey: ["school-setup", schoolId] });
  };
  const stat = (label: string, value: string, hint?: string | null) => (
    <div className="min-w-0 flex-1 rounded-[6px] bg-white/10 p-2.5">
      <p className="text-[10px] font-semibold uppercase tracking-[0.6px] text-white/70">{label}</p>
      <p className="line-clamp-2 text-[15px] font-bold text-white">{value}</p>
      {hint ? <p className="truncate text-[11px] text-white/80">{hint}</p> : null}
    </div>
  );
  return (
    <div className="space-y-3.5 pb-8">
      <SchoolBanner title="Paramètres de l’école" subtitle="Ces informations apparaissent sur les bulletins et les documents de l’établissement." onHelp={tour.start} helpCoach="pr.help">
        <div className="flex gap-2">
          {stat("Code école", school.code || "—")}
          {stat("Type", typeLabel)}
          {stat("Localité", school.city || "—", school.region)}
        </div>
      </SchoolBanner>
      <Section title="Identité" icon={<Building2 />} hint="Le nom et le code figurent sur chaque bulletin." missing={miss(["name", "code"])} coach="pr.identity">
        <Field label="Nom de l’établissement" placeholder="ex. Lycée Privé Saint-Joseph" value={form.name} onChange={set("name")} />
        <Field label="Code école" placeholder="ex. LP-SJ-OUA" value={form.code} onChange={set("code")} />
        <label className="flex items-center justify-between gap-2">
          <span className={cn("shrink-0 text-[15px] font-semibold", INK)}>
            Type d’établissement<span className="text-[#d4372e]"> *</span>
          </span>
          <select value={form.schoolType} onChange={(e) => set("schoolType")(e.target.value)} className="min-h-10 min-w-0 rounded-[6px] bg-transparent text-right text-[15px] font-semibold text-[#0f766e] dark:text-teal-300">
            {SCHOOL_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
      </Section>
      <Section title="Localisation" icon={<MapPin />} hint="Où se trouve l’établissement." missing={miss(["region", "city", "address"])}>
        <Field label="Région / province" placeholder="ex. Centre" value={form.region} onChange={set("region")} />
        <Field label="Ville / commune" placeholder="ex. Ouagadougou" value={form.city} onChange={set("city")} />
        <Field label="Adresse complète" placeholder="Quartier, rue, repère…" value={form.address} onChange={set("address")} />
      </Section>
      <Section title="Contact" icon={<Phone />} hint="Pour que les familles puissent joindre l’école." missing={miss(["phone", "email"])}>
        <Field label="Téléphone" placeholder="ex. +226 70 00 00 00" type="tel" value={form.phone} onChange={set("phone")} />
        <Field label="E-mail de contact" placeholder="ex. contact@ecole.bf" type="email" value={form.email} onChange={set("email")} />
      </Section>
      {error ? <p className="text-[15px] text-[#d4372e]">{error}</p> : null}
      {message ? <p className="text-[15px] text-[#047857] dark:text-emerald-300">{message}</p> : null}
      <button type="button" {...coachTarget("pr.save")} disabled={saving || !form.name.trim()} onClick={() => void save()} className="min-h-12 w-full rounded-[6px] bg-[#0f766e] text-[17px] font-semibold text-white disabled:opacity-50">
        {saving ? "Enregistrement…" : "Enregistrer"}
      </button>
      <FamilyAccountsCard schoolId={schoolId} />
      {school.plan || school.billing_status ? (
        <section className={cn(HOME_CARD, "space-y-2.5 p-4")}>
          <p className={cn("flex items-center gap-2 text-[17px] font-semibold", INK)}>
            <CreditCard className="h-4 w-4" /> Abonnement
          </p>
          <div className="flex justify-between text-[15px]">
            <span className={MUTED}>Plan</span>
            <span className={cn("font-semibold", INK)}>{cap(school.plan ?? "—")}</span>
          </div>
          <div className="flex justify-between text-[15px]">
            <span className={MUTED}>Statut</span>
            <span className={cn("font-semibold", INK)}>{BILLING[school.billing_status ?? ""] ?? cap(school.billing_status ?? "—")}</span>
          </div>
          <p className={cn("text-[12px]", MUTED)}>L’abonnement est géré par EduFaso. Contactez le support pour toute modification.</p>
        </section>
      ) : null}
      {tour.overlay}
    </div>
  );
}

function Section({ title, icon, hint, missing, coach, children }: { title: string; icon: ReactNode; hint: string; missing: number; coach?: string; children: ReactNode }) {
  return (
    <section className={cn(HOME_CARD, "space-y-3 p-4")} {...(coach ? coachTarget(coach) : {})}>
      <div className="flex items-center gap-3">
        <span className="text-[#0f766e] dark:text-teal-300 [&_svg]:h-4 [&_svg]:w-4">{icon}</span>
        <div className="min-w-0 flex-1">
          <p className={cn("text-[17px] font-semibold", INK)}>{title}</p>
          <p className={cn("text-[12px]", MUTED)}>{hint}</p>
        </div>
        <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", missing ? "bg-[#fffbeb] text-[#b45309] dark:bg-amber-500/15 dark:text-amber-300" : "bg-[#ecfdf5] text-[#047857] dark:bg-emerald-500/15 dark:text-emerald-300")}>
          {missing ? `${missing} à remplir` : "Complet"}
        </span>
      </div>
      {children}
    </section>
  );
}

function Field({ label, placeholder, value, onChange, type = "text" }: { label: string; placeholder: string; value: string; onChange: (v: string) => void; type?: string }) {
  return (
    <label className="block space-y-1.5">
      <span className={cn("text-[15px] font-semibold", INK)}>
        {label}
        <span className="text-[#d4372e]"> *</span>
      </span>
      <input
        type={type}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className={cn("min-h-11 w-full rounded-[6px] border bg-white px-3 text-[15px] text-[#0f172a] outline-none dark:bg-transparent dark:text-slate-100", value.trim() ? "border-[#e2e8f0] dark:border-[var(--border)]" : "border-[#f59e0b]/60")}
      />
    </label>
  );
}
