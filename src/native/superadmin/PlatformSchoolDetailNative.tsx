import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, CircleHelp, Copy, Headphones, KeyRound, LayoutGrid, Link2, Pencil, RotateCw, ShieldCheck, UserPlus } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { copyToClipboard } from "@/lib/clipboard";
import {
  ACCESS_LABELS,
  MODULES,
  MODULE_CATEGORY_LABELS,
  MODULE_CATEGORY_ORDER,
  ROLE_ACCESS,
  SCHOOL_ROLES,
  SCHOOL_ROLE_LABELS,
  dependentsOf,
  isMissingTableError,
  levelsUpTo,
  moduleDef,
  resolveLevel,
  resolveModuleStates,
  type AccessLevel,
  type ModuleDef,
  type RolePermissionRow,
  type SchoolModuleRow,
  type SchoolRole,
} from "@/lib/modules";
import { formToSchoolPayload, isSchoolFormComplete, schoolToForm, type SchoolFormFields, emptySchoolForm } from "@/lib/schoolForm";
import { useTabTour, type CoachMarkStep } from "@/native/common/CoachMarks";
import { EduFormSheet, EduSheetSection, eduConfirm } from "@/native/common/EduFormSheet";
import { Loading } from "@/native/ecole/ui";
import { BannerStat, Caption, PSwitch, INK, MUTED, Notices, PButton, PChip, PEmpty, PPanel, PRow, PlatformBanner, RED, audit, errText, inviteSite, invoke, nameOf, relative, sheetField, typeLabel } from "./kit";
import { inviteName, isActive, placeOf, type PSchool } from "./data";
import { SchoolFieldsSection } from "./SchoolFields";
import { useOpenSupport } from "./support";
import { AVAILABLE_MODULES } from "./PlatformSchoolsNative";

/** Android super admin school page = iOS PlatformSchoolDetailView (web EcoleDetail + modules + permissions). */
const STEPS: CoachMarkStep[] = [
  { id: "sd.info", icon: <Building2 />, title: "Informations", message: "Les coordonnées de l’école. « Modifier » pour les corriger, « Désactiver » pour couper l’accès." },
  { id: "sd.admins", icon: <KeyRound />, title: "Administrateurs", message: "Invitez le directeur par e-mail, renvoyez une invitation ou copiez son lien." },
  { id: "sd.modules", icon: <LayoutGrid />, title: "Modules", message: "Activez ou désactivez chaque fonction pour cette école." },
  { id: "sd.perms", icon: <ShieldCheck />, title: "Permissions", message: "Ce que chaque rôle peut faire dans chaque module." },
  { id: "sd.help", icon: <CircleHelp />, title: "Revoir ce guide", message: "Touchez ce bouton à tout moment pour relancer la visite." },
];
type AdminRow = { id: string; user_id: string; profils: { first_name: string | null; last_name: string | null; email: string | null } | null };
type InviteRow = { id: string; email: string; first_name: string | null; last_name: string | null; token: string; expires_at: string };
type InviteRes = { error?: string; inviteUrl?: string; emailMessage?: string; emailSent?: boolean };
const RANK: Record<AccessLevel, number> = { aucun: 0, consulter: 1, modifier: 2 };
const PEOPLE: Record<SchoolRole, string> = { school_admin: "Les membres de l’administration", teacher: "Les enseignants", student: "Les élèves", parent: "Les parents" };

export default function PlatformSchoolDetailNative() {
  const { id: schoolId = "" } = useParams();
  const qc = useQueryClient();
  const openSupport = useOpenSupport();
  const [notice, setNotice] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<SchoolFormFields>(emptySchoolForm);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [inviting, setInviting] = useState(false);
  const [inv, setInv] = useState({ first: "", last: "", email: "" });
  const [sendingInvite, setSendingInvite] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviteResult, setInviteResult] = useState<{ url: string; message: string | null; emailSent: boolean } | null>(null);
  const [resendingId, setResendingId] = useState<string | null>(null);
  const [busyModule, setBusyModule] = useState<string | null>(null);
  const [busyPerm, setBusyPerm] = useState<string | null>(null);

  const q = useQuery({
    queryKey: ["admin-ecole-ios", schoolId],
    enabled: !!schoolId,
    queryFn: async () => {
      const [s, a, i, m, p] = await Promise.all([
        supabase.from("ecoles").select("*").eq("id", schoolId).maybeSingle(),
        supabase.from("roles_utilisateurs").select("id, user_id, profils(first_name, last_name, email)").eq("school_id", schoolId).eq("role", "school_admin").eq("active", true),
        supabase.from("invitations").select("id, email, first_name, last_name, token, expires_at").eq("school_id", schoolId).eq("role", "school_admin").is("accepted_at", null).is("cancelled_at", null).gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false }),
        supabase.from("ecole_modules").select("school_id, module_key, enabled, settings").eq("school_id", schoolId),
        supabase.from("ecole_role_permissions").select("school_id, module_key, role, level").eq("school_id", schoolId),
      ]);
      if (s.error) throw s.error;
      return {
        school: (s.data ?? null) as PSchool | null,
        admins: (a.data ?? []) as unknown as AdminRow[],
        invites: (i.data ?? []) as InviteRow[],
        moduleRows: (m.error ? [] : m.data ?? []) as SchoolModuleRow[],
        modulesMissing: isMissingTableError(m.error),
        permRows: (p.error ? [] : p.data ?? []) as RolePermissionRow[],
        permsMissing: isMissingTableError(p.error),
      };
    },
  });
  const tour = useTabTour("admin-ecole-detail", STEPS);
  const ready = !q.isLoading;
  useEffect(() => {
    if (ready) tour.autoStartOnce();
  }, [ready, tour]);
  const reload = () => {
    void q.refetch();
    for (const k of ["admin-ecoles-ios", "admin-dashboard-ios", "admin-invites-ios"]) void qc.invalidateQueries({ queryKey: [k] });
  };

  if (!ready) return <Loading />;
  const d = q.data;
  const s = d?.school;
  if (!d || !s) return <div className="pb-8"><PEmpty text="École introuvable." /></div>;
  const states = resolveModuleStates(d.moduleRows);
  const onCount = Object.values(states).filter(Boolean).length;
  const active = isActive(s);

  const saveSchool = async () => {
    if (!isSchoolFormComplete(form)) return setFormError("Tous les champs sont obligatoires");
    setSaving(true);
    const { error } = await supabase.from("ecoles").update(formToSchoolPayload(form)).eq("id", schoolId);
    setSaving(false);
    if (error) return setFormError(error.code === "23505" ? "Ce code d'école existe déjà" : "Impossible d'enregistrer");
    setEditing(false);
    setNotice("Informations mises à jour.");
    reload();
  };
  const toggleActive = async () => {
    const ok = await eduConfirm({
      title: active ? "Désactiver l’école ?" : "Réactiver l’école ?",
      message: `${s.name}\n\n${active ? "Les membres de l’école ne pourront plus se connecter. Les données sont conservées." : "Les membres de l’école pourront de nouveau se connecter."}`,
      confirm: active ? "Désactiver" : "Réactiver",
      destructive: active,
    });
    if (!ok) return;
    const { error } = await supabase.from("ecoles").update({ active: !active }).eq("id", schoolId);
    setNotice(error ? null : active ? "École désactivée." : "École réactivée.");
    reload();
  };
  const revoke = async (a: AdminRow) => {
    const n = nameOf(a.profils);
    const ok = await eduConfirm({ title: "Retirer cet administrateur ?", message: `${n || "Cette personne"} n’aura plus accès à l’administration de l’école.`, confirm: "Retirer", destructive: true });
    if (!ok) return;
    await supabase.from("roles_utilisateurs").update({ active: false }).eq("id", a.id);
    setNotice("Administrateur retiré.");
    reload();
  };
  const invite = async (first: string, last: string, email: string, fromSheet: boolean) => {
    setSendingInvite(true);
    setInviteError(null);
    try {
      const res = await invoke<InviteRes>("inviter-admin", { role: "school_admin", schoolId, firstName: first.trim(), lastName: last.trim(), email: email.trim().toLowerCase() });
      if (!res.inviteUrl) throw new Error("Invitation échouée");
      setInviting(false);
      setInviteResult({ url: res.inviteUrl, message: res.emailMessage ?? null, emailSent: res.emailSent === true });
      reload();
    } catch (e) {
      if (fromSheet) setInviteError(errText(e, "Invitation échouée"));
      else {
        setNotice(null);
        setInviteError(errText(e, "Renvoi impossible"));
      }
    } finally {
      setSendingInvite(false);
    }
  };
  const toggleModule = async (m: ModuleDef) => {
    const next = !states[m.key];
    const also = next ? m.requires.filter((r) => !states[r]).map((r) => moduleDef(r)?.name ?? r) : dependentsOf(m.key).filter((x) => states[x.key]).map((x) => x.name);
    const who = `« ${s.name} »`;
    const ok = await eduConfirm({
      title: `${next ? "Activer" : "Désactiver"} ${m.name} ?`,
      message:
        (next ? `${m.name} apparaîtra dans les menus de ${who}, pour les rôles qui y ont accès.` : `${m.name} disparaîtra des menus de ${who}, pour tous les rôles. Les données déjà saisies sont conservées.`) +
        (also.length ? `\n\n${next ? "Sera aussi activé" : "Sera aussi désactivé"} : ${also.join(", ")}.` : ""),
      confirm: next ? "Activer" : "Désactiver",
      destructive: !next,
    });
    if (!ok) return;
    setBusyModule(m.key);
    const save = async (key: string, on: boolean) => {
      const { error } = await supabase.from("ecole_modules").upsert({ school_id: schoolId, module_key: key, enabled: on }, { onConflict: "school_id,module_key" });
      if (error) throw error;
    };
    const done: string[] = [];
    try {
      if (next) {
        for (const r of m.requires) if (!states[r]) { await save(r, true); done.push(moduleDef(r)?.name ?? r); }
        await save(m.key, true);
      } else {
        for (const x of dependentsOf(m.key)) if (states[x.key]) { await save(x.key, false); done.push(x.name); }
        await save(m.key, false);
      }
      await audit(next ? "module_active" : "module_desactive", "ecole", schoolId, { module: m.key, aussi: done });
      setNotice(`${m.name} ${next ? "activé" : "désactivé"}${done.length ? ` (et ${done.join(", ")})` : ""}.`);
    } catch {
      setNotice(null);
    }
    setBusyModule(null);
    void qc.invalidateQueries({ queryKey: ["ecole-modules"] });
    reload();
  };
  const changePerm = async (m: ModuleDef, role: SchoolRole, from: AccessLevel, to: AccessLevel) => {
    const who = PEOPLE[role];
    const effect = to === "aucun" ? `${who} ne verront plus ${m.name} : le module disparaît de leurs menus.` : to === "consulter" ? `${who} pourront voir ${m.name}, mais plus rien y ajouter, modifier ou supprimer.` : `${who} pourront voir ${m.name} et y saisir des données.`;
    const ok = await eduConfirm({
      title: "Modifier cette permission ?",
      message: `${SCHOOL_ROLE_LABELS[role]} · ${m.name}\n\n${ACCESS_LABELS[from]} → ${ACCESS_LABELS[to]} à « ${s.name} ».\n${effect}`,
      confirm: "Confirmer",
      destructive: RANK[to] < RANK[from],
    });
    if (!ok) return;
    const id = `${m.key}:${role}`;
    setBusyPerm(id);
    const { error } = await supabase.from("ecole_role_permissions").upsert({ school_id: schoolId, module_key: m.key, role, level: to }, { onConflict: "school_id,module_key,role" });
    if (!error) {
      await audit("permission_modifiee", "ecole", schoolId, { module: m.key, role, niveau: to });
      setNotice(`${SCHOOL_ROLE_LABELS[role]} · ${m.name} : ${ACCESS_LABELS[to]}.`);
    } else setNotice(null);
    setBusyPerm(null);
    void qc.invalidateQueries({ queryKey: ["ecole-modules"] });
    reload();
  };

  const info: [string, string | null | undefined][] = [["Code", s.code], ["Type", typeLabel(s.school_type)], ["Région", s.region], ["Ville", s.city], ["Adresse", s.address], ["Téléphone", s.phone], ["E-mail", s.email]];
  return (
    <div className="space-y-3.5 pb-8">
      <PlatformBanner title={s.name} subtitle={placeOf(s) || "École"} onHelp={tour.start} helpId="sd.help">
        <div className="flex gap-2">
          <BannerStat label="Statut" value={active ? "Active" : "Inactive"} />
          <BannerStat label="Admins" value={d.admins.length} hint={d.invites.length ? `${d.invites.length} en attente` : null} />
          <BannerStat label="Modules" value={`${onCount} / ${AVAILABLE_MODULES}`} />
        </div>
      </PlatformBanner>
      <Notices notice={notice} error={!inviting ? inviteError : null} />

      <PPanel icon={<Building2 />} title="Informations" subtitle={s.code} coach="sd.info">
        <dl className="divide-y divide-[#e2e8f0] dark:divide-[var(--border)]">
          {info.map(([k, v]) => (
            <div key={k} className="flex items-start justify-between gap-3 py-2 text-[15px]">
              <dt className={MUTED}>{k}</dt>
              <dd className={cn("text-right", INK)}>{v ? v : "—"}</dd>
            </div>
          ))}
        </dl>
        <div className="flex gap-2">
          <PButton outline icon={<Pencil />} onClick={() => { setForm(schoolToForm(s as Parameters<typeof schoolToForm>[0])); setFormError(null); setEditing(true); }}>
            Modifier
          </PButton>
          <PButton outline={active} danger={active} onClick={() => void toggleActive()}>
            {active ? "Désactiver" : "Réactiver"}
          </PButton>
        </div>
        {active ? (
          <PButton outline icon={<Headphones />} onClick={() => void openSupport(schoolId)}>
            Mode support
          </PButton>
        ) : null}
      </PPanel>

      <PPanel icon={<KeyRound />} title="Administrateurs d’école" subtitle="Ils gèrent l’école au quotidien." count={d.admins.length} coach="sd.admins">
        {d.admins.length === 0 ? (
          <PEmpty text="Aucun administrateur actif pour le moment." />
        ) : (
          <div className="space-y-2">
            {d.admins.map((a) => (
              <PRow
                key={a.id}
                chevron={false}
                title={nameOf(a.profils) || "Sans nom"}
                subtitle={a.profils?.email}
                trailing={
                  <button type="button" onClick={() => void revoke(a)} className="min-h-[44px] shrink-0 px-2 text-[12px] font-semibold text-[#d4372e] dark:text-red-400">
                    Retirer
                  </button>
                }
              />
            ))}
          </div>
        )}
        {d.invites.length ? (
          <>
            <Caption>Invitations en attente</Caption>
            <div className="space-y-2">
              {d.invites.map((i) => (
                <div key={i.id} className="space-y-2 rounded-[6px] bg-[#fffbeb]/60 p-2.5 dark:bg-amber-500/10">
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <p className={cn("text-[15px] font-semibold", INK)}>{inviteName(i) || i.email}</p>
                      <p className={cn("text-[12px]", MUTED)}>{`${i.email} · expire ${relative(i.expires_at)}`}</p>
                    </div>
                    <PChip tone="amber">En attente</PChip>
                  </div>
                  <div className="flex gap-2">
                    <PButton
                      outline
                      icon={<RotateCw />}
                      busy={resendingId === i.id}
                      onClick={async () => {
                        setResendingId(i.id);
                        await invite(i.first_name ?? "", i.last_name ?? "", i.email, false);
                        setResendingId(null);
                      }}
                    >
                      {resendingId === i.id ? "Envoi…" : "Renvoyer"}
                    </PButton>
                    <PButton
                      outline
                      icon={<Copy />}
                      onClick={async () => {
                        await copyToClipboard(`${await inviteSite()}/invitation?token=${i.token}`);
                        setNotice("Lien d’invitation copié : envoyez-le à la personne.");
                      }}
                    >
                      Copier le lien
                    </PButton>
                  </div>
                </div>
              ))}
            </div>
          </>
        ) : null}
        <PButton icon={<UserPlus />} onClick={() => { setInv({ first: "", last: "", email: "" }); setInviteError(null); setInviting(true); }}>
          Inviter un administrateur
        </PButton>
      </PPanel>

      <PPanel icon={<LayoutGrid />} title="Modules" subtitle={`${onCount} sur ${AVAILABLE_MODULES} activés · un module désactivé disparaît des menus de l’école, pour tous les rôles.`} coach="sd.modules">
        {d.modulesMissing ? <p className="text-[12px] text-[#b45309] dark:text-amber-300">La base de données n’a pas encore les tables des modules : l’école utilise tous les modules par défaut.</p> : null}
        {MODULE_CATEGORY_ORDER.map((cat) => {
          const mods = MODULES.filter((m) => m.category === cat);
          if (!mods.length) return null;
          return (
            <div key={cat}>
              <Caption className="pb-1 pt-1">{MODULE_CATEGORY_LABELS[cat]}</Caption>
              <div className="divide-y divide-[#e2e8f0] dark:divide-[var(--border)]">
                {mods.map((m) => {
                  const needs = m.requires.map((r) => moduleDef(r)?.name).filter(Boolean);
                  return (
                    <div key={m.key} className="flex items-start gap-2.5 py-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className={cn("text-[15px] font-semibold", m.available ? INK : MUTED)}>{m.name}</span>
                          {!m.available ? <PChip tone="slate">Bientôt</PChip> : null}
                        </div>
                        <p className={cn("text-[12px]", MUTED)}>{m.description + (needs.length ? ` Nécessite : ${needs.join(", ")}.` : "")}</p>
                      </div>
                      {m.available ? (
                        <PSwitch label={m.name} checked={states[m.key]} disabled={d.modulesMissing || busyModule !== null} onChange={() => void toggleModule(m)} />
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </PPanel>

      <PPanel icon={<ShieldCheck />} title="Permissions par rôle" subtitle="Consulter : voir seulement. Modifier : voir et saisir. Aucun accès : le module disparaît pour ce rôle." coach="sd.perms">
        {d.permsMissing ? <p className="text-[12px] text-[#b45309] dark:text-amber-300">La base de données n’a pas encore la table des permissions : chaque rôle garde ses accès par défaut.</p> : null}
        <div className="space-y-2">
          {MODULES.filter((m) => m.available && ROLE_ACCESS[m.key]).map((m) => {
            const on = states[m.key];
            return (
              <div key={m.key} className={cn("space-y-1.5 rounded-[6px] p-2.5", on ? "bg-[#f1f5f9]/70 dark:bg-white/[0.05]" : "bg-[#f1f5f9]/40 dark:bg-white/[0.03]")}>
                <div className="flex items-center justify-between">
                  <span className={cn("text-[15px] font-semibold", on ? INK : MUTED)}>{m.name}</span>
                  {!on ? <span className={cn("text-[12px]", MUTED)}>Module désactivé</span> : null}
                </div>
                {SCHOOL_ROLES.map((role) => {
                  const acc = ROLE_ACCESS[m.key]![role];
                  const level = resolveLevel(m.key, role, on, d.permRows);
                  const options = levelsUpTo(acc.max);
                  const fixed = !on || options.length < 2;
                  return (
                    <div key={role} className="flex min-h-[36px] items-center justify-between gap-2">
                      <span className={cn("text-[12px]", MUTED)}>{SCHOOL_ROLE_LABELS[role]}</span>
                      {fixed ? (
                        <span className={cn("text-[12px] font-semibold", !on ? MUTED : level === "modifier" ? "text-[#0f766e] dark:text-teal-300" : INK)}>{acc.max === "aucun" ? "—" : ACCESS_LABELS[level]}</span>
                      ) : (
                        <select
                          aria-label={`${SCHOOL_ROLE_LABELS[role]} · ${m.name}`}
                          value={level}
                          disabled={d.permsMissing || busyPerm !== null}
                          onChange={(e) => {
                            const to = e.target.value as AccessLevel;
                            if (to !== level) void changePerm(m, role, level, to);
                          }}
                          className={cn(
                            "min-h-[36px] rounded-[6px] border bg-white px-2.5 text-[12px] font-semibold outline-none dark:bg-[var(--surface)]",
                            level === acc.default ? "border-[#e2e8f0] dark:border-[var(--border)]" : "border-[#f59e0b]",
                            level === "modifier" ? "text-[#0f766e] dark:text-teal-300" : level === "aucun" ? MUTED : INK,
                          )}
                        >
                          {options.map((l) => (
                            <option key={l} value={l}>
                              {ACCESS_LABELS[l] + (l === acc.default ? " (défaut)" : "")}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </PPanel>

      <EduFormSheet open={editing} title="Modifier l’école" subtitle="Tous les champs sont obligatoires." primary={saving ? "Enregistrement…" : "Enregistrer"} primaryDisabled={!isSchoolFormComplete(form)} busy={saving} onPrimary={() => void saveSchool()} onClose={() => setEditing(false)} size="large">
        <SchoolFieldsSection form={form} onChange={setForm} />
        {formError ? <p className={cn("mt-3 px-1 text-[13px] font-semibold", RED)}>{formError}</p> : null}
      </EduFormSheet>
      <EduFormSheet
        open={inviting}
        title="Inviter un administrateur"
        subtitle="Un e-mail d’invitation est envoyé. Vous pouvez aussi copier le lien (WhatsApp, etc.)."
        primary={sendingInvite ? "Envoi…" : "Inviter"}
        primaryDisabled={!inv.first.trim() || !inv.last.trim() || !inv.email.trim()}
        busy={sendingInvite}
        onPrimary={() => void invite(inv.first, inv.last, inv.email, true)}
        onClose={() => setInviting(false)}
      >
        <EduSheetSection title="Administrateur">
          <input className={sheetField} placeholder="Prénom" value={inv.first} onChange={(e) => setInv({ ...inv, first: e.target.value })} aria-label="Prénom" />
          <input className={sheetField} placeholder="Nom" value={inv.last} onChange={(e) => setInv({ ...inv, last: e.target.value })} aria-label="Nom" />
          <input className={sheetField} type="email" autoCapitalize="none" placeholder="E-mail (ex. directeur@ecole.bf)" value={inv.email} onChange={(e) => setInv({ ...inv, email: e.target.value })} aria-label="E-mail" />
        </EduSheetSection>
        {inviteError ? <p className={cn("mt-3 px-1 text-[13px] font-semibold", RED)}>{inviteError}</p> : null}
      </EduFormSheet>
      <EduFormSheet
        open={!!inviteResult}
        title={inviteResult?.emailSent ? "Invitation envoyée" : "Invitation créée"}
        subtitle={inviteResult?.emailSent ? "L’e-mail est parti. Vous pouvez aussi partager le message." : "E-mail non envoyé : copiez le message pour le partager."}
        primary="Copier le message"
        onPrimary={async () => {
          await copyToClipboard(inviteResult?.message ?? inviteResult?.url ?? "");
          setInviteResult(null);
          setNotice("Message d’invitation copié.");
        }}
        onClose={() => setInviteResult(null)}
      >
        <div className="space-y-4">
          <EduSheetSection title="Message d’invitation EduFaso">
            <p className={cn("select-text whitespace-pre-wrap text-[12px]", INK)}>{inviteResult?.message ?? inviteResult?.url}</p>
          </EduSheetSection>
          <button
            type="button"
            onClick={async () => {
              await copyToClipboard(inviteResult?.url ?? "");
              setInviteResult(null);
              setNotice("Lien copié.");
            }}
            className="flex min-h-[44px] items-center gap-2 px-1 text-[17px] text-[#0f766e] dark:text-teal-300"
          >
            <Link2 className="h-4 w-4" /> Copier le lien seul
          </button>
        </div>
      </EduFormSheet>
      {tour.overlay}
    </div>
  );
}
