import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTheme } from "next-themes";
import { AtSign, CheckCircle2, ChartColumn, GraduationCap, HelpCircle, IdCard, Lock, LogOut, Moon, PenSquare, School, SquareUser, Sun } from "lucide-react";
import { isNativeApp } from "@/lib/platform";
import { EduSwitch, TourHelpButton, coachTarget, useTabTour, tuVous, type CoachMarkStep } from "@/native/common";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import {
  GENDER_OPTIONS,
  PROFILE_FIELDS_BY_ROLE,
  getProfileFieldValue,
  type ProfileFieldKey,
} from "@/lib/profileCompletion";
import { ProfileAvatar } from "@/components/ProfileAvatar";
import { SaveButton } from "@/components/SaveButton";
import { isFormDirty } from "@/lib/formDirty";
import {
  Card,
  DateInputFr,
  Input,
  Label,
  PageHeader,
  Select,
} from "@/components/ui";
import { cn, fromAuthEmail, fullName } from "@/lib/utils";

// 2012-05-03 → 3 mai 2012
function formatFrDate(iso: string) {
  const d = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!d) return iso;
  const months = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
  return `${Number(d[3])} ${months[Number(d[2]) - 1]} ${d[1]}`;
}

export default function Profil() {
  const { t } = useTranslation();
  const { resolvedTheme, setTheme } = useTheme();
  const isDarkTheme = resolvedTheme === "dark";
  const { user, profile, role, realRole, refreshProfile, schools, schoolId, signOut } = useAuth();
  const effectiveRole = role ?? realRole;
  const fieldDefs = useMemo(() => {
    if (effectiveRole && PROFILE_FIELDS_BY_ROLE[effectiveRole]) {
      return PROFILE_FIELDS_BY_ROLE[effectiveRole]!;
    }
    return [
      {
        key: "first_name" as const,
        label: "Prénom",
        required: true,
        type: "text" as const,
      },
      {
        key: "last_name" as const,
        label: "Nom",
        required: true,
        type: "text" as const,
      },
      {
        key: "phone" as const,
        label: "Téléphone",
        required: false,
        type: "tel" as const,
      },
    ];
  }, [effectiveRole]);

  const [values, setValues] = useState<Partial<Record<ProfileFieldKey, string>>>(
    {},
  );
  const [saving, setSaving] = useState(false);

  const baseline = useMemo(() => {
    if (!profile) return {} as Partial<Record<ProfileFieldKey, string>>;
    const next: Partial<Record<ProfileFieldKey, string>> = {};
    for (const f of fieldDefs) {
      next[f.key] = getProfileFieldValue(profile, f.key);
    }
    return next;
  }, [profile, fieldDefs]);

  useEffect(() => {
    setValues(baseline);
  }, [baseline]);

  const dirty = isFormDirty(values, baseline);

  // filled details are changed by the school, not here (sex stays editable)
  const isLocked = (f: (typeof fieldDefs)[number]) =>
    f.type !== "gender" && !!baseline[f.key]?.trim() && effectiveRole !== "super_admin";

  const setField = (key: ProfileFieldKey, value: string) => {
    setValues((prev) => ({ ...prev, [key]: value }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !dirty) return;

    for (const f of fieldDefs) {
      if (f.required && !values[f.key]?.trim()) {
        toast.error(`Le champ « ${f.label} » est obligatoire`);
        return;
      }
    }

    setSaving(true);
    const payload: Record<string, string | null> = {};
    for (const f of fieldDefs) {
      if (isLocked(f)) continue;
      const raw = values[f.key]?.trim() ?? "";
      payload[f.key] = raw || null;
    }

    const { error } = await supabase
      .from("profils")
      .update(payload)
      .eq("id", profile.id);
    setSaving(false);
    if (error) {
      toast.error(t("errors.generic"));
      return;
    }
    await refreshProfile();
    toast.success("Profil enregistré");
  };

  // same key and shape as the bulletin page, so the class comes from cache
  const isStudent = effectiveRole === "student";
  const isParent = effectiveRole === "parent";
  const isTeacher = effectiveRole === "teacher";
  const isAdmin = effectiveRole === "school_admin";
  const { data: enrollment } = useQuery({
    queryKey: ["mon-inscription-bulletin", user?.id],
    enabled: isStudent && !!user?.id,
    queryFn: async () => {
      const { data } = await supabase
        .from("inscriptions")
        .select("class_section_id, classes(name)")
        .eq("student_id", user!.id)
        .eq("status", "active")
        .maybeSingle();
      return data as { class_section_id: string; classes: { name: string } | null } | null;
    },
  });

  const native = isNativeApp();
  const t2 = tuVous(effectiveRole !== "student");
  const tourSteps: CoachMarkStep[] = [
    { id: "prof.hero", icon: <SquareUser />, title: t2("Votre profil", "Ton profil"), message: t2("Votre nom, votre école et votre identifiant de connexion. Touchez la photo pour la changer.", "Ton nom, ta classe, ton école et ton identifiant de connexion. Touche la photo pour la changer.") },
    { id: "prof.progress", icon: <ChartColumn />, title: "Profil complété", message: t2("Ce qu’il manque encore à votre profil. Un profil complet permet à l’école de vous joindre facilement.", "Ce qu’il manque encore à ton profil. Ces informations apparaissent sur ton bulletin.") },
    { id: "prof.form", icon: <PenSquare />, title: t2("Vos informations", "Tes informations"), message: t2("Votre sexe se modifie ici, puis « Enregistrer ». Pour corriger votre nom ou votre téléphone, contactez l’administration de l’école.", "Ton sexe se modifie ici, puis « Enregistrer ». Pour corriger ton nom, ta date de naissance ou ton téléphone, demande à l’administration de l’école.") },
    { id: "prof.account", icon: <IdCard />, title: "Mon compte", message: t2("Votre identifiant pour vous connecter et votre école.", "Ton identifiant pour te connecter, ta classe et ton école.") },
    { id: "prof.help", icon: <HelpCircle />, title: "Revoir ce guide", message: t2("Touchez ce bouton à tout moment pour relancer la visite.", "Touche ce bouton à tout moment pour relancer la visite.") },
  ];
  const tour = useTabTour("profil", tourSteps);
  useEffect(() => {
    if (native && profile) tour.autoStartOnce();
  }, [native, profile, tour]);

  const renderField = (f: (typeof fieldDefs)[number]) => (
    <div key={f.key}>
      <Label htmlFor={`profil-${f.key}`}>
        {f.label}
        {f.required ? <span className="text-red-600"> *</span> : null}
      </Label>
      {isLocked(f) && native ? (
        // iOS lockedValue: read-only value with a padlock (changed by the school)
        (() => {
          const displayVal = f.type === "date" ? formatFrDate(values[f.key] ?? "") : values[f.key] ?? "";
          return (
            <div
              id={`profil-${f.key}`}
              className="mt-1 flex min-h-[42px] items-center gap-2 rounded-[6px] border border-[#e2e8f0] bg-[#f1f5f9] px-3 text-[15px] text-[#0f172a]/80 dark:border-[var(--border)] dark:bg-[var(--surface-2)] dark:text-slate-100"
              aria-description="Modifiable par l’administration de l’école"
            >
              <span className={cn("min-w-0 flex-1 truncate", !displayVal && "italic text-[#94a3b8] dark:text-slate-400")}>
                {displayVal || "Non renseigné"}
              </span>
              <Lock className="h-3.5 w-3.5 shrink-0 text-[#94a3b8] dark:text-slate-400" aria-hidden />
            </div>
          );
        })()
      ) : isLocked(f) ? (
        <Input
          id={`profil-${f.key}`}
          value={f.type === "date" ? formatFrDate(values[f.key] ?? "") : values[f.key] ?? ""}
          disabled
          className="bg-slate-50 text-slate-700 dark:bg-[var(--surface-2)] dark:text-slate-200"
        />
      ) : f.type === "date" ? (
        <DateInputFr
          id={`profil-${f.key}`}
          value={values[f.key] ?? ""}
          onChange={(iso) => setField(f.key, iso)}
          required={f.required}
          minYear={new Date().getFullYear() - 100}
          maxYear={new Date().getFullYear()}
        />
      ) : f.type === "gender" ? (
        <Select
          id={`profil-${f.key}`}
          value={values[f.key] ?? ""}
          onChange={(e) => setField(f.key, e.target.value)}
          required={f.required}
        >
          <option value="">Choisir…</option>
          {GENDER_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
      ) : (
        <Input
          id={`profil-${f.key}`}
          type={f.type === "tel" ? "tel" : "text"}
          value={values[f.key] ?? ""}
          onChange={(e) => setField(f.key, e.target.value)}
          required={f.required}
        />
      )}
    </div>
  );

  if (isStudent || isParent || isTeacher || isAdmin) {
    const formal = !isStudent;
    const name = profile ? fullName(profile.first_name, profile.last_name) : "";
    const schoolName = schools.find((sc) => sc.id === schoolId)?.name ?? schools[0]?.name;
    const className = enrollment?.classes?.name;
    const filled = fieldDefs.filter((f) => !!baseline[f.key]?.trim()).length + (profile?.avatar_url ? 1 : 0);
    const total = fieldDefs.length + 1;
    const pct = Math.round((filled / total) * 100);
    const missing = [
      ...fieldDefs.filter((f) => !baseline[f.key]?.trim()).map((f) => f.label),
      ...(profile?.avatar_url ? [] : ["Photo"]),
    ];

    if (native) {
      // iOS ProfileView: parents get the teal banner, the others a plain white header
      const heroOnDark = isParent;
      const sq = "rounded-[6px] border border-[#cbd5e1]/70 bg-white shadow-[0_1px_2px_rgba(0,0,0,0.05)] dark:border-[var(--border)] dark:bg-[var(--surface)]";
      const ink = "text-[#0f172a] dark:text-slate-100";
      const muted = "text-[#64748b] dark:text-slate-300";
      const progress = (
        <div className={cn("rounded-[6px] bg-white p-[14px] dark:bg-[var(--surface)]", !heroOnDark && sq)} {...coachTarget("prof.progress")}>
          <div className="flex items-center justify-between">
            <span className={cn("text-[11px] font-bold uppercase tracking-[0.6px]", muted)}>Profil complété</span>
            <span className={cn("text-[22px] font-bold tabular-nums", pct === 100 ? "text-[#059669] dark:text-emerald-400" : ink)}>{pct} %</span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-[2px] bg-[#e2e8f0] dark:bg-white/10">
            <div className={cn("h-full", pct === 100 ? "bg-[#059669] dark:bg-emerald-400" : "bg-[#0f766e] dark:bg-teal-400")} style={{ width: `${pct}%` }} />
          </div>
          <p className={cn("mt-2 text-[15px]", muted)}>
            {missing.length === 0 ? (
              <span className="inline-flex items-center gap-1.5 font-medium text-[#059669] dark:text-emerald-400">
                <CheckCircle2 className="h-4 w-4" /> Tout est à jour.
              </span>
            ) : (
              <>À compléter : {missing.join(", ")}</>
            )}
          </p>
        </div>
      );
      return (
        <div className="space-y-4 pb-2">
          <section
            className={cn("overflow-hidden rounded-[6px]", heroOnDark ? "text-white" : sq)}
            style={heroOnDark ? { backgroundImage: "linear-gradient(135deg,#115e59,#0f766e 50%,#0d9488)" } : undefined}
          >
            <div className="space-y-4 p-[18px] pb-[22px]">
              <div className="flex items-start gap-[14px]" {...coachTarget("prof.hero")}>
                {profile ? (
                  <ProfileAvatar
                    userId={profile.id}
                    avatarUrl={profile.avatar_url}
                    name={name}
                    editable
                    layout="badge"
                    circleClassName={cn("h-[84px] w-[84px] rounded-[6px] text-2xl", heroOnDark ? "border-2 border-white/40 bg-white/15" : "bg-[#0f766e]")}
                    onChanged={() => void refreshProfile()}
                  />
                ) : null}
                <div className="min-w-0 flex-1 space-y-1">
                  <p className={cn("text-[11px] font-bold uppercase tracking-[1.2px]", heroOnDark ? "text-white/70" : muted)}>Mon profil</p>
                  <h1 className={cn("line-clamp-2 text-[24px] font-bold leading-tight tracking-[-0.3px]", heroOnDark ? "text-white" : ink)}>
                    {isAdmin ? "Administration" : name || "—"}
                  </h1>
                  <p className={cn("truncate text-[15px] font-medium", heroOnDark ? "text-white/85" : muted)}>
                    {(isStudent
                      ? ["Élève", className ? `Classe ${className}` : null, schoolName]
                      : [isAdmin ? "Administrateur" : isTeacher ? "Enseignant" : "Parent", schoolName]
                    )
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  <span
                    className={cn(
                      "mt-1 inline-flex items-center gap-1 rounded-[4px] px-2 py-1 text-[12px] font-semibold",
                      heroOnDark ? "bg-white/[0.12] text-white" : "bg-[#f0fdfa] text-[#0f766e] dark:bg-teal-950/40 dark:text-teal-300",
                    )}
                  >
                    <AtSign className="h-3 w-3" />
                    {fromAuthEmail(profile?.email)}
                  </span>
                </div>
                <TourHelpButton onDark={heroOnDark} onClick={tour.start} {...coachTarget("prof.help")} />
              </div>
              {heroOnDark ? progress : null}
            </div>
            {heroOnDark ? (
              <div className="flex h-[3px]" aria-hidden>
                <span className="flex-1 bg-[#d4372e]" />
                <span className="flex-1 bg-[#efac42]" />
                <span className="flex-1 bg-[#4b8f4a]" />
              </div>
            ) : null}
          </section>
          {heroOnDark ? null : progress}

          <form onSubmit={(e) => void handleSave(e)} className={cn(sq, "space-y-[14px] p-4")} {...coachTarget("prof.form")}>
            <div>
              <h2 className={cn("text-[17px] font-semibold", ink)}>Informations personnelles</h2>
              <p className={cn("text-[15px]", muted)}>
                {formal ? "Elles permettent à l’école de vous joindre." : "Elles apparaissent sur ton bulletin et pour l’école."}
              </p>
            </div>
            <div className="space-y-[14px]">{fieldDefs.map(renderField)}</div>
            {fieldDefs.some(isLocked) ? (
              <p className={cn("flex items-start gap-2 text-[13px]", muted)}>
                <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                {formal
                  ? "Pour corriger votre nom, votre téléphone ou votre date de naissance, contactez l’administration de l’école."
                  : "Pour corriger ton nom, ton téléphone ou ta date de naissance, demande à l’administration de l’école."}
              </p>
            ) : null}
            <button
              type="submit"
              disabled={!dirty || saving}
              className="flex min-h-[46px] w-full items-center justify-center rounded-[6px] bg-[#0f766e] text-[15px] font-semibold text-white disabled:opacity-50 dark:disabled:bg-teal-900/60 dark:disabled:text-slate-200/80 dark:disabled:opacity-100"
            >
              {saving ? "Enregistrement…" : "Enregistrer"}
            </button>
          </form>

          <section className={cn(sq, "space-y-3 p-4")}>
            <div>
              <h2 className={cn("text-[17px] font-semibold", ink)}>Photo de profil</h2>
              <p className={cn("text-[15px]", muted)}>
                {isTeacher ? "Visible par vos élèves, leurs parents et l’école." : isStudent ? "Visible par tes professeurs et l’école." : "Visible par l’école et les professeurs."}
              </p>
            </div>
            {profile ? (
              <ProfileAvatar userId={profile.id} avatarUrl={profile.avatar_url} name={name} editable size="md" circleClassName="rounded-[6px]" onChanged={() => void refreshProfile()} />
            ) : null}
          </section>

          <section className={cn(sq, "p-4")} {...coachTarget("prof.account")}>
            <h2 className={cn("pb-1.5 text-[17px] font-semibold", ink)}>Mon compte</h2>
            <dl className="divide-y divide-[#e2e8f0] text-[15px] dark:divide-[var(--border)]">
              {[
                { icon: AtSign, label: "Identifiant", value: fromAuthEmail(profile?.email) },
                ...(!isStudent ? [] : [{ icon: GraduationCap, label: "Classe", value: className ?? "—" }]),
                { icon: School, label: "École", value: schoolName ?? "—" },
              ].map((row) => (
                <div key={row.label} className="flex items-center gap-3 py-2">
                  <row.icon className="h-4 w-4 shrink-0 text-[#94a3b8] dark:text-slate-400" />
                  <dt className={cn("w-[90px] shrink-0", muted)}>{row.label}</dt>
                  <dd className={cn("min-w-0 truncate font-semibold", ink)}>{row.value}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section className={cn(sq, "p-4")}>
            <h2 className={cn("pb-1.5 text-[17px] font-semibold", ink)}>Apparence</h2>
            <div className="flex items-center gap-3 py-1">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] bg-[#f0fdfa] text-[#0f766e] dark:bg-teal-500/15 dark:text-teal-300" aria-hidden>
                {isDarkTheme ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className={cn("block text-[15px] font-semibold", ink)}>Mode sombre</span>
                <span className={cn("block text-[12px]", muted)}>
                  {isDarkTheme ? "Thème sombre activé" : "Thème clair activé"}
                </span>
              </span>
              <EduSwitch
                checked={isDarkTheme}
                onChange={(next) => setTheme(next ? "dark" : "light")}
                label="Activer le mode sombre"
              />
            </div>
          </section>

          {/* PushPrefsCard deferred: no notification consent / prefs UI until push is configured later. */}

          <button
            type="button"
            onClick={() => void signOut()}
            className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-[6px] border border-[#d4372e]/30 bg-white text-[15px] font-semibold text-[#d4372e] dark:border-rose-500/40 dark:bg-[var(--surface)] dark:text-rose-400"
          >
            <LogOut className="h-[18px] w-[18px]" />
            Se déconnecter
          </button>
          {tour.overlay}
        </div>
      );
    }
    return (
      // squarer corners on this page only
      <div className="space-y-6 [&_.rounded-2xl]:rounded-lg [&_.rounded-3xl]:rounded-lg [&_.rounded-xl]:rounded-md">
        <section className="relative overflow-hidden rounded-lg bg-gradient-to-br from-brand-800 via-brand-700 to-brand-600 text-white shadow-lg shadow-brand-900/25">
          <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-white/[0.06]" />
          <div className="pointer-events-none absolute -bottom-32 left-1/3 h-64 w-64 rounded-full bg-white/[0.04]" />
          <div className="relative grid gap-6 p-6 lg:grid-cols-12 lg:items-center lg:gap-8 lg:p-8">
            <div className="flex items-center gap-5 lg:col-span-7">
              {profile ? (
                <ProfileAvatar
                  userId={profile.id}
                  avatarUrl={profile.avatar_url}
                  name={name}
                  editable
                  layout="badge"
                  circleClassName="h-24 w-24 rounded-lg border-2 border-white/40 bg-white/15 text-3xl lg:h-28 lg:w-28"
                  onChanged={() => void refreshProfile()}
                />
              ) : null}
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-white/70">Mon profil</p>
                <h1 className="mt-1.5 truncate text-3xl font-bold tracking-tight lg:text-[2rem]">{isAdmin ? "Administration" : name || "—"}</h1>
                <p className="mt-1.5 truncate text-sm font-medium text-white/85">
                  {[isParent ? "Parent" : isTeacher ? "Enseignant" : isAdmin ? "Administrateur" : "Élève", className ? `Classe ${className}` : null, schoolName].filter(Boolean).join(" · ")}
                </p>
                <span className="mt-3 inline-flex items-center gap-1.5 rounded-md bg-white/10 px-2.5 py-1 text-xs font-semibold ring-1 ring-white/15">
                  <AtSign className="h-3 w-3" />
                  {fromAuthEmail(profile?.email)}
                </span>
              </div>
            </div>
            <div className="lg:col-span-5">
              <div className="rounded-md bg-white p-5 text-slate-900 shadow-xl shadow-brand-900/25">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Profil complété</span>
                  <span className={cn("text-2xl font-bold tabular-nums", pct === 100 ? "text-emerald-600" : "text-slate-900")}>
                    {pct} %
                  </span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-sm bg-slate-100">
                  <div
                    className={cn("h-full rounded-sm", pct === 100 ? "bg-emerald-500" : "bg-brand-600")}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <p className="mt-3 text-sm text-slate-500">
                  {missing.length === 0 ? (
                    <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
                      <CheckCircle2 className="h-4 w-4" />
                      Tout est à jour.
                    </span>
                  ) : (
                    <>À compléter : {missing.join(", ")}</>
                  )}
                </p>
              </div>
            </div>
          </div>
          <div className="flex h-1" aria-hidden>
            <span className="flex-1 bg-faso-red" />
            <span className="flex-1 bg-faso-yellow" />
            <span className="flex-1 bg-faso-green" />
          </div>
        </section>

        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-8">
            <form onSubmit={(e) => void handleSave(e)}>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-50">Informations personnelles</h2>
              <p className="mt-0.5 text-sm text-slate-500">
                {formal ? "Elles permettent à l’école de vous joindre." : "Elles apparaissent sur ton bulletin et pour l’école."}
              </p>
              <div className="mt-5 grid gap-4 sm:grid-cols-2">{fieldDefs.map(renderField)}</div>
              {fieldDefs.some(isLocked) ? (
                <p className="mt-4 text-sm text-slate-500">
                  {formal
                    ? "Pour corriger votre nom, votre téléphone ou votre date de naissance, contactez l’administration de l’école."
                    : "Pour corriger ton nom, ton téléphone ou ta date de naissance, demande à l’administration de l’école."}
                </p>
              ) : null}
              <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4 dark:border-[var(--border)]">
                <SaveButton saving={saving} dirty={dirty} />
                {dirty ? (
                  <span className="text-sm text-amber-700">Modifications non enregistrées</span>
                ) : (
                  <span className="text-sm text-slate-500">Aucune modification</span>
                )}
              </div>
            </form>
          </Card>

          <div className="space-y-6 lg:col-span-4">
            <Card>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-50">Photo de profil</h2>
              <p className="mb-4 mt-0.5 text-sm text-slate-500">
                {isParent || isAdmin ? "Visible par l’école et les professeurs." : isTeacher ? "Visible par vos élèves, leurs parents et l’école." : "Visible par tes professeurs et l’école."}
              </p>
              {profile ? (
                <ProfileAvatar
                  userId={profile.id}
                  avatarUrl={profile.avatar_url}
                  name={name}
                  editable
                  size="md"
                  circleClassName="rounded-md"
                  onChanged={() => void refreshProfile()}
                />
              ) : null}
            </Card>
            <Card>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-50">Mon compte</h2>
              <dl className="mt-3 divide-y divide-slate-100 text-sm dark:divide-[var(--border)]">
                {[
                  { icon: AtSign, label: "Identifiant", value: fromAuthEmail(profile?.email) },
                  ...(!isStudent ? [] : [{ icon: GraduationCap, label: "Classe", value: className ?? "—" }]),
                  { icon: School, label: "École", value: schoolName ?? "—" },
                ].map((row) => (
                  <div key={row.label} className="flex items-center gap-3 py-2.5">
                    <row.icon className="h-4 w-4 shrink-0 text-slate-400" />
                    <dt className="w-24 shrink-0 text-slate-500">{row.label}</dt>
                    <dd className="min-w-0 truncate font-semibold text-slate-900 dark:text-slate-100">{row.value}</dd>
                  </div>
                ))}
              </dl>
            </Card>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader title={t("profile")} subtitle="Informations personnelles" />

      <Card className="mb-6 max-w-lg">
        {profile ? (
          <ProfileAvatar
            userId={profile.id}
            avatarUrl={profile.avatar_url}
            name={fullName(profile.first_name, profile.last_name)}
            editable
            size="lg"
            onChanged={() => void refreshProfile()}
          />
        ) : null}
      </Card>

      <Card className="max-w-lg">
        <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
          <div>
            <Label>Identifiant</Label>
            <Input
              value={fromAuthEmail(profile?.email)}
              disabled
              className="bg-slate-50"
            />
          </div>
          {fieldDefs.map((f) => (
            <div key={f.key}>
              <Label htmlFor={`profil-${f.key}`}>
                {f.label}
                {f.required ? <span className="text-red-600"> *</span> : null}
              </Label>
              {f.type === "date" ? (
                <DateInputFr
                  id={`profil-${f.key}`}
                  value={values[f.key] ?? ""}
                  onChange={(iso) => setField(f.key, iso)}
                  required={f.required}
                  minYear={new Date().getFullYear() - 100}
                  maxYear={new Date().getFullYear()}
                />
              ) : f.type === "gender" ? (
                <Select
                  id={`profil-${f.key}`}
                  value={values[f.key] ?? ""}
                  onChange={(e) => setField(f.key, e.target.value)}
                  required={f.required}
                >
                  <option value="">Choisir…</option>
                  {GENDER_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </Select>
              ) : (
                <Input
                  id={`profil-${f.key}`}
                  type={f.type === "tel" ? "tel" : "text"}
                  value={values[f.key] ?? ""}
                  onChange={(e) => setField(f.key, e.target.value)}
                  required={f.required}
                />
              )}
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-3">
            <SaveButton saving={saving} dirty={dirty} />
            {dirty ? (
              <span className="text-sm text-amber-700 dark:text-amber-300">
                Modifications non enregistrées
              </span>
            ) : (
              <span className="text-sm text-slate-500">Aucune modification</span>
            )}
          </div>
        </form>
      </Card>

      {native ? (
        <Card className="mt-6 max-w-lg">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700 dark:bg-teal-500/15 dark:text-teal-300" aria-hidden>
              {isDarkTheme ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">Mode sombre</p>
              <p className="text-xs text-slate-500">
                {isDarkTheme ? "Thème sombre activé" : "Thème clair activé"}
              </p>
            </div>
            <EduSwitch
              checked={isDarkTheme}
              onChange={(next) => setTheme(next ? "dark" : "light")}
              label="Activer le mode sombre"
            />
          </div>
        </Card>
      ) : null}
    </div>
  );
}
