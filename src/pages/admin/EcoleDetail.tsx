import { ExistingAccountConfirm, ExistingAccountNote, lookupAccount, type Lookup } from "@/components/admin/ExistingAccountNote";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowLeft,
  Building2,
  ChevronRight,
  Copy,
  CreditCard,
  Headphones,
  Loader2,
  Pencil,
  RefreshCw,
  UserCog,
  XCircle,
} from "lucide-react";
import { AdminCardHeader } from "@/components/admin/AdminKit";
import { usePersonPanel } from "@/components/admin/PersonPanel";
import { PageBanner } from "@/components/PageBanner";
import { Modal } from "@/components/Modal";
import { WEBSITE_URL } from "@/lib/config";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import type { AuditLogRow, Profile, School, UserRoleRow } from "@/lib/types";
import { cn, fromAuthEmail, fullName } from "@/lib/utils";
import { fetchAdminUsersFacets } from "@/lib/scaleApi";
import { ACTIONS, UNKNOWN } from "@/lib/auditActions";
import {
  formToSchoolPayload,
  isSchoolFormComplete,
  schoolToForm,
  schoolTypeLabel,
  type SchoolFormFields,
} from "@/lib/schoolForm";
import { SchoolFieldsForm } from "@/components/SchoolFieldsForm";
import { SaveButton } from "@/components/SaveButton";
import { SchoolModulesCard } from "@/components/admin/SchoolModulesCard";
import { SchoolPermissionsCard } from "@/components/admin/SchoolPermissionsCard";
import {
  BillingEditModal,
  BILLING_STATUS_CLS,
  billingLabel,
  daysLeft,
  frDate,
  planLabel,
  toDateInputValue,
} from "@/components/admin/BillingEditModal";
import { isFormDirty } from "@/lib/formDirty";
import { Button, Card, EmptyState, Input, Label } from "@/components/ui";

type PendingInvite = {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  token: string;
  expires_at: string;
  created_at: string;
};

type Tab = "apercu" | "administration" | "abonnement" | "modules" | "activite";
const TABS: [Tab, string][] = [
  ["apercu", "Vue d’ensemble"],
  ["administration", "Administration"],
  ["abonnement", "Abonnement"],
  ["modules", "Modules et permissions"],
  ["activite", "Activité"],
];

type Confirm =
  | { kind: "toggle" }
  | { kind: "support" }
  | { kind: "revoke"; roleId: string; name: string }
  | { kind: "cancel"; inv: PendingInvite }
  | { kind: "resend"; inv: PendingInvite };

const INVITE_SITE = (WEBSITE_URL || "https://edufaso.lovable.app").replace(/\/$/, "");
const inviteLinkFor = (token: string) => `${INVITE_SITE}/invitation?token=${token}`;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function EcoleDetail() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const auth = useAuth();
  const panel = usePersonPanel();
  const [params, setParams] = useSearchParams();
  const tab = (TABS.find(([k]) => k === params.get("tab"))?.[0] ?? "apercu") as Tab;
  const setTab = (t: Tab) => {
    const next = new URLSearchParams(params);
    if (t === "apercu") next.delete("tab");
    else next.set("tab", t);
    setParams(next, { replace: true });
  };

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [emailMessage, setEmailMessage] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState<SchoolFormFields | null>(null);
  const [saving, setSaving] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [billingOpen, setBillingOpen] = useState(false);
  const [existingInfo, setExistingInfo] = useState<Lookup | null>(null);

  const { data: school, isLoading } = useQuery({
    queryKey: ["ecole", id],
    enabled: !!id,
    queryFn: async () => {
      const { data, error } = await supabase.from("ecoles").select("*").eq("id", id!).single();
      if (error) throw error;
      return data as School;
    },
  });

  useEffect(() => {
    if (!school) return;
    setEditForm(schoolToForm(school));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [school?.id, school?.updated_at ?? school?.created_at]);

  const { data: admins = [] } = useQuery({
    queryKey: ["ecole-admins", id],
    enabled: !!id,
    refetchInterval: 30_000,
    queryFn: async () => {
      const { data: roles, error } = await supabase
        .from("roles_utilisateurs")
        .select("id, user_id, role, school_id, active")
        .eq("school_id", id!)
        .eq("role", "school_admin")
        .eq("active", true);
      if (error) throw error;
      const rows = (roles ?? []) as UserRoleRow[];
      if (rows.length === 0) return [];
      const { data: profils, error: pErr } = await supabase.from("profils").select("*").in("id", rows.map((r) => r.user_id));
      if (pErr) throw pErr;
      const byId = new Map((profils as Profile[]).map((p) => [p.id, p]));
      return rows.map((r) => ({ ...r, profil: byId.get(r.user_id) ?? null }));
    },
  });

  const { data: pendingInvites = [] } = useQuery({
    queryKey: ["ecole-invites", id],
    enabled: !!id,
    refetchInterval: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("invitations")
        .select("id, email, first_name, last_name, token, expires_at, created_at")
        .eq("school_id", id!)
        .eq("role", "school_admin")
        .is("accepted_at", null)
        .is("cancelled_at", null)
        .gt("expires_at", new Date().toISOString())
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as PendingInvite[];
    },
  });

  const { data: facets } = useQuery({
    queryKey: ["admin-users", "facets", "student", id],
    enabled: !!id,
    queryFn: () => fetchAdminUsersFacets("student", id),
  });
  const counts = facets?.roleCounts ?? {};

  // what was done in or for this school: entries about the school itself, or carrying its id
  const { data: activity = [], isLoading: activityLoading } = useQuery({
    queryKey: ["ecole-activity", id],
    enabled: !!id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("audit_logs")
        .select("*")
        .or(`entity_id.eq.${id},details->>school_id.eq.${id}`)
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      const rows = (data ?? []) as AuditLogRow[];
      const ids = new Set<string>();
      for (const r of rows) {
        if (r.actor_id && UUID_RE.test(r.actor_id)) ids.add(r.actor_id);
        if (r.entity_type === "user" && r.entity_id && UUID_RE.test(r.entity_id)) ids.add(r.entity_id);
      }
      const { data: profs } = ids.size
        ? await supabase.from("profils").select("id, first_name, last_name").in("id", [...ids])
        : { data: [] };
      const names = new Map(((profs ?? []) as Pick<Profile, "id" | "first_name" | "last_name">[]).map((p) => [p.id, fullName(p.first_name, p.last_name)]));
      return rows.map((r) => ({
        ...r,
        actorName: r.actor_id ? (names.get(r.actor_id) ?? "Compte introuvable") : "EduFaso (automatique)",
        targetName:
          r.entity_type === "user"
            ? (names.get(r.entity_id ?? "") ?? "quelqu’un (compte introuvable)")
            : r.entity_type === "invitation"
              ? "une invitation"
              : "l’école",
      }));
    },
  });

  const refreshLists = () => {
    void qc.invalidateQueries({ queryKey: ["ecole-admins", id] });
    void qc.invalidateQueries({ queryKey: ["ecole-invites", id] });
    void qc.invalidateQueries({ queryKey: ["admin-dashboard-pending-invites"] });
    void qc.invalidateQueries({ queryKey: ["admin-dashboard-school-admins"] });
  };

  const handleSaveSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || !editForm || !isSchoolFormComplete(editForm)) {
      toast.error("Tous les champs sont obligatoires");
      return;
    }
    if (school && !isFormDirty(formToSchoolPayload(editForm), formToSchoolPayload(schoolToForm(school)))) {
      setEditing(false);
      return;
    }
    setSaving(true);
    const { error } = await supabase.from("ecoles").update(formToSchoolPayload(editForm)).eq("id", id);
    setSaving(false);
    if (error) {
      toast.error(error.code === "23505" ? "Ce code d'école existe déjà" : "Impossible d'enregistrer");
      return;
    }
    toast.success("Informations mises à jour");
    setEditing(false);
    void qc.invalidateQueries({ queryKey: ["ecole", id] });
    void qc.invalidateQueries({ queryKey: ["ecoles"] });
  };

  const handleToggleActive = async () => {
    if (!id || !school) return;
    setToggling(true);
    const { error } = await supabase.from("ecoles").update({ active: !school.active }).eq("id", id);
    setToggling(false);
    if (error) {
      toast.error("Impossible de changer le statut");
      return;
    }
    toast.success(school.active ? "École désactivée" : "École réactivée");
    void qc.invalidateQueries({ queryKey: ["ecole", id] });
    void qc.invalidateQueries({ queryKey: ["ecoles"] });
  };

  const showInviteResult = (res: { inviteUrl?: string; emailMessage?: string; emailSent?: boolean; existingAccount?: unknown }, resend: boolean) => {
    // the message to pass on by hand only matters when the e-mail could not be sent
    setInviteUrl(res.emailSent ? null : (res.inviteUrl ?? null));
    setEmailMessage(res.emailSent ? null : (res.emailMessage ?? null));
    const verb = resend ? "renvoyée" : "envoyée";
    toast.success(
      res.existingAccount
        ? res.emailSent
          ? `Compte existant : invitation ${verb} par e-mail et dans son application`
          : "Compte existant : e-mail non envoyé, l’invitation est dans son application — copiez le message"
        : res.emailSent
          ? `Invitation ${verb} par e-mail`
          : "Invitation créée — e-mail non envoyé, copiez le lien pour le partager",
    );
  };

  const handleInviteAdmin = async (e?: React.FormEvent, confirmed = false) => {
    e?.preventDefault();
    if (!id || !firstName.trim() || !lastName.trim() || !email.trim()) return;
    if (!confirmed) {
      setCreating(true);
      const found = await lookupAccount(email);
      setCreating(false);
      if (found && !found.locked && !(found.roles ?? []).some((r) => r.role === "school_admin" && r.schoolId === id)) {
        setExistingInfo(found);
        return;
      }
    }
    setExistingInfo(null);
    setCreating(true);
    try {
      const { data, error } = await supabase.functions.invoke("inviter-admin", {
        body: { role: "school_admin", schoolId: id, firstName: firstName.trim(), lastName: lastName.trim(), email: email.trim().toLowerCase() },
      });
      if (error) throw error;
      const res = data as { error?: string; inviteUrl?: string; emailMessage?: string; emailSent?: boolean; existingAccount?: unknown };
      if (res.error || !res.inviteUrl) throw new Error(res.error ?? "Invitation échouée");
      showInviteResult(res, false);
      setFirstName("");
      setLastName("");
      setEmail("");
      refreshLists();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Impossible d'envoyer l'invitation");
    } finally {
      setCreating(false);
    }
  };

  const resendPendingInvite = async (inv: PendingInvite) => {
    if (!id) return;
    setBusyId(inv.id);
    try {
      const { data, error } = await supabase.functions.invoke("inviter-admin", {
        body: { role: "school_admin", schoolId: id, firstName: inv.first_name, lastName: inv.last_name, email: inv.email },
      });
      if (error) throw error;
      const res = data as { error?: string; inviteUrl?: string; emailMessage?: string; emailSent?: boolean; existingAccount?: unknown };
      if (res.error) throw new Error(res.error);
      showInviteResult(res, true);
      refreshLists();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Renvoi impossible");
    } finally {
      setBusyId(null);
    }
  };

  // the link stops working at once: accepter-invitation refuses a cancelled invitation
  const cancelPendingInvite = async (inv: PendingInvite) => {
    setBusyId(inv.id);
    try {
      const { data, error } = await supabase.functions.invoke("support-user-action", { body: { action: "cancel_invite", inviteId: inv.id } });
      if (error) throw error;
      const res = data as { error?: string };
      if (res?.error) throw new Error(res.error);
      toast.success("Invitation annulée");
      refreshLists();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Annulation impossible");
    } finally {
      setBusyId(null);
    }
  };

  const handleRevoke = async (roleId: string) => {
    setBusyId(roleId);
    const { error } = await supabase.from("roles_utilisateurs").update({ active: false }).eq("id", roleId);
    setBusyId(null);
    if (error) {
      toast.error("Impossible de retirer cet accès");
      return;
    }
    toast.success("Accès à l’administration retiré");
    refreshLists();
  };

  const enterSupport = () => {
    if (!id) return;
    if (auth.enterSupportMode) auth.enterSupportMode(id);
    else sessionStorage.setItem("ef_support_school", id);
    navigate("/ecole");
  };

  const copy = async (text: string, what: string) => {
    await navigator.clipboard.writeText(text);
    toast.success(`${what} copié`);
  };

  const billingHistory = useMemo(() => activity.filter((a) => a.action === "update_billing"), [activity]);

  if (isLoading) return <p className="text-slate-500">Chargement…</p>;
  if (!school) return <EmptyState message="École introuvable." />;

  const st = school.billing_status ?? "trial";
  const left = daysLeft(school.subscription_ends_at);
  const endLine = school.subscription_ends_at
    ? `${frDate(toDateInputValue(school.subscription_ends_at))}${left === null ? "" : left < 0 ? ` · terminé depuis ${-left} j` : left === 0 ? " · se termine aujourd’hui" : ` · dans ${left} j`}`
    : "Pas de date de fin";
  const endingSoon = left !== null && left <= 30 && st !== "cancelled";
  const tabCount: Partial<Record<Tab, number>> = { administration: admins.length + pendingInvites.length };

  const infoRows: [string, string | null | undefined][] = [
    ["Code", school.code],
    ["Type", schoolTypeLabel(school.school_type)],
    ["Région", school.region],
    ["Ville", school.city],
    ["Adresse", school.address],
    ["Téléphone", school.phone],
    ["E-mail", school.email],
  ];

  const activityList = (rows: typeof activity, empty: string) =>
    rows.length === 0 ? (
      <p className="px-4 py-4 text-sm text-slate-500">{empty}</p>
    ) : (
      <ul className="divide-y divide-slate-100 dark:divide-[var(--border)]">
        {rows.map((e) => {
          const a = ACTIONS[e.action] ?? UNKNOWN;
          return (
            <li key={e.id} className="flex items-start gap-3 px-4 py-2.5">
              <span className={cn("mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md", a.tone)}>
                <a.icon className="h-3.5 w-3.5" />
              </span>
              <span className="min-w-0 flex-1 text-sm text-slate-700 dark:text-slate-200">
                <span className="font-semibold text-slate-900 dark:text-slate-50">{e.actorName}</span> {a.text(e.targetName)}
                <span className="block text-xs text-slate-500">
                  {new Date(e.created_at).toLocaleString("fr-FR", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" })}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
    );

  const box = "rounded-md border border-slate-200 bg-white dark:border-[var(--border)] dark:bg-[var(--surface)]";
  const boxHead = "border-b border-slate-100 px-4 py-3 text-sm font-semibold text-slate-900 dark:border-[var(--border)] dark:text-slate-50";

  return (
    <div>
      <Link to="/admin/ecoles" className="mb-4 inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:underline">
        <ArrowLeft className="h-4 w-4" />
        Écoles
      </Link>

      <PageBanner
        eyebrow="École"
        title={school.name}
        subtitle={[schoolTypeLabel(school.school_type), school.city, school.region].filter((x) => x && x !== "—").join(" · ") || undefined}
        stats={[
          { label: "Statut", value: school.active ? "Active" : "Inactive" },
          { label: "Élèves", value: String(counts.student ?? 0) },
          { label: "Enseignants", value: String(counts.teacher ?? 0) },
          { label: "Abonnement", value: billingLabel(st), hint: school.subscription_ends_at ? endLine : undefined },
        ]}
        actions={
          <>
            {school.active ? (
              <Button type="button" size="sm" onClick={() => setConfirm({ kind: "support" })}>
                <Headphones className="h-4 w-4" />
                Mode support
              </Button>
            ) : null}
            <Button type="button" variant="outline" size="sm" disabled={toggling} onClick={() => setConfirm({ kind: "toggle" })}>
              {toggling ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {school.active ? "Désactiver l’école" : "Réactiver l’école"}
            </Button>
          </>
        }
      />

      {!school.active ? (
        <div className="mb-4 rounded-md border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-200">
          Cette école est marquée inactive. Ses comptes et ses données sont gardés.
        </div>
      ) : null}

      <div className="mb-4 flex flex-wrap gap-2" role="tablist">
        {TABS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={cn(
              "rounded-md border px-3 py-1.5 text-sm font-medium",
              tab === key
                ? "border-brand-700 bg-brand-700 text-white"
                : "border-slate-200 bg-white text-slate-700 hover:border-brand-500 dark:border-[var(--border)] dark:bg-[var(--surface)] dark:text-slate-200",
            )}
          >
            {label}
            {tabCount[key] ? <span className={cn("ml-1.5 text-xs", tab === key ? "text-white/80" : "text-slate-500")}>{tabCount[key]}</span> : null}
          </button>
        ))}
      </div>

      {tab === "apercu" ? (
        <div className="grid gap-4 lg:grid-cols-12">
          <Card className="lg:col-span-7">
            <AdminCardHeader
              icon={Building2}
              title="Informations"
              subtitle="Identité et coordonnées de l’établissement."
              action={
                !editing ? (
                  <Button type="button" variant="outline" size="sm" onClick={() => { setEditForm(schoolToForm(school)); setEditing(true); }}>
                    <Pencil className="h-4 w-4" />
                    Modifier
                  </Button>
                ) : undefined
              }
            />
            {editing && editForm ? (
              <form onSubmit={(e) => void handleSaveSchool(e)} className="space-y-4">
                <SchoolFieldsForm form={editForm} onChange={(k, v) => setEditForm((p) => (p ? { ...p, [k]: v } : p))} idPrefix="edit" />
                <div className="flex flex-wrap items-center gap-2">
                  <SaveButton
                    size="sm"
                    saving={saving}
                    dirty={isFormDirty(formToSchoolPayload(editForm), formToSchoolPayload(schoolToForm(school)))}
                    disabled={!isSchoolFormComplete(editForm)}
                  />
                  <Button type="button" variant="ghost" size="sm" onClick={() => { setEditing(false); setEditForm(schoolToForm(school)); }}>
                    Annuler
                  </Button>
                </div>
              </form>
            ) : (
              <dl className="divide-y divide-slate-100 text-sm dark:divide-[var(--border)]">
                {infoRows.map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-4 py-2">
                    <dt className="text-slate-500">{k}</dt>
                    <dd className="text-right font-medium text-slate-900 dark:text-slate-100">{v && v !== "—" ? v : "—"}</dd>
                  </div>
                ))}
              </dl>
            )}
          </Card>

          <div className="space-y-4 lg:col-span-5">
            <div className={box}>
              <h2 className={boxHead}>État de l’école</h2>
              <ul className="divide-y divide-slate-100 text-sm dark:divide-[var(--border)]">
                <li>
                  <button type="button" onClick={() => setTab("administration")} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-900/40">
                    <UserCog className="h-4 w-4 shrink-0 text-slate-400" />
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium text-slate-900 dark:text-slate-100">Administration</span>
                      <span className={cn("block text-xs", admins.length ? "text-slate-500" : "font-semibold text-amber-700")}>
                        {admins.length
                          ? `${admins.length} personne${admins.length > 1 ? "s" : ""}${pendingInvites.length ? ` · ${pendingInvites.length} invitation${pendingInvites.length > 1 ? "s" : ""} en attente` : ""}`
                          : pendingInvites.length
                            ? `Personne encore · ${pendingInvites.length} invitation${pendingInvites.length > 1 ? "s" : ""} en attente`
                            : "Personne : invitez son administration"}
                      </span>
                    </span>
                    <ChevronRight className="h-4 w-4 text-slate-300" />
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => setTab("abonnement")} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-900/40">
                    <CreditCard className="h-4 w-4 shrink-0 text-slate-400" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2 font-medium text-slate-900 dark:text-slate-100">
                        Abonnement
                        <span className={cn("rounded px-1.5 py-0.5 text-xs font-semibold", BILLING_STATUS_CLS[st] ?? BILLING_STATUS_CLS.trial)}>{billingLabel(st)}</span>
                      </span>
                      <span className={cn("block text-xs", endingSoon ? "font-semibold text-amber-700" : "text-slate-500")}>
                        {planLabel(school.plan)} · {endLine}
                      </span>
                    </span>
                    <ChevronRight className="h-4 w-4 text-slate-300" />
                  </button>
                </li>
                <li className="grid grid-cols-3 gap-2 px-4 py-3 text-center">
                  {([["student", "Élèves"], ["teacher", "Enseignants"], ["parent", "Parents"]] as const).map(([k, label]) => (
                    <span key={k}>
                      <span className="block text-lg font-bold tabular-nums text-slate-900 dark:text-slate-50">{counts[k] ?? 0}</span>
                      <span className="block text-xs text-slate-500">{label}</span>
                    </span>
                  ))}
                </li>
              </ul>
            </div>

            <div className={box}>
              <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 dark:border-[var(--border)]">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-50">Dernières actions</h2>
                <button type="button" onClick={() => setTab("activite")} className="text-sm font-semibold text-brand-700 hover:underline">
                  Tout voir
                </button>
              </div>
              {activityLoading ? <p className="px-4 py-4 text-sm text-slate-500">Chargement…</p> : activityList(activity.slice(0, 4), "Rien d’enregistré pour cette école.")}
            </div>
          </div>
        </div>
      ) : null}

      {tab === "administration" ? (
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            <div className={box}>
              <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 dark:border-[var(--border)]">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-50">Personnes de l’administration · {admins.length}</h2>
                <button type="button" onClick={refreshLists} className="text-slate-400 hover:text-brand-700" aria-label="Actualiser">
                  <RefreshCw className="h-4 w-4" />
                </button>
              </div>
              {admins.length === 0 ? (
                <p className="px-4 py-4 text-sm text-slate-500">Personne pour le moment. Invitez l’administration de l’école avec le formulaire.</p>
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-[var(--border)]">
                  {admins.map((a) => {
                    const name = fullName(a.profil?.first_name, a.profil?.last_name) || "Compte introuvable";
                    const initials = `${a.profil?.first_name?.[0] ?? ""}${a.profil?.last_name?.[0] ?? ""}`.toUpperCase() || "?";
                    return (
                      <li key={a.id} className="flex items-center gap-3 px-4 py-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-brand-50 text-xs font-bold text-brand-800 dark:bg-emerald-950/40 dark:text-brand-100">{initials}</span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-1.5">
                            <button type="button" onClick={() => panel.open(a.user_id)} className="truncate text-left text-sm font-semibold text-slate-900 hover:text-brand-700 hover:underline dark:text-slate-50">{name}</button>
                            {a.profil && !a.profil.active ? <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[11px] font-semibold text-rose-800">Verrouillé</span> : null}
                          </span>
                          <span className="block truncate text-xs text-slate-500">{a.profil?.email ? fromAuthEmail(a.profil.email) : "—"}</span>
                        </span>
                        <Button type="button" variant="ghost" size="sm" className="text-rose-700 hover:bg-rose-50" disabled={busyId === a.id} onClick={() => setConfirm({ kind: "revoke", roleId: a.id, name })}>
                          {busyId === a.id ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                          Retirer l’accès
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div className={box}>
              <h2 className={boxHead}>Invitations en attente · {pendingInvites.length}</h2>
              {pendingInvites.length === 0 ? (
                <p className="px-4 py-4 text-sm text-slate-500">Aucune invitation en attente.</p>
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-[var(--border)]">
                  {pendingInvites.map((inv) => {
                    const days = Math.max(0, Math.ceil((new Date(inv.expires_at).getTime() - Date.now()) / 86_400_000));
                    const busy = busyId === inv.id;
                    return (
                      <li key={inv.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
                        <span className="min-w-0 flex-1 basis-48">
                          <span className="block truncate text-sm font-semibold text-slate-900 dark:text-slate-50">{fullName(inv.first_name, inv.last_name)}</span>
                          <span className="block truncate text-xs text-slate-500">
                            {inv.email} · expire dans {days} jour{days > 1 ? "s" : ""}
                          </span>
                        </span>
                        <span className="flex shrink-0 flex-wrap gap-1.5">
                          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => setConfirm({ kind: "resend", inv })}>
                            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                            Renvoyer
                          </Button>
                          <Button type="button" variant="outline" size="sm" onClick={() => void copy(inviteLinkFor(inv.token), "Lien d’invitation")}>
                            <Copy className="h-4 w-4" />
                            Copier le lien
                          </Button>
                          <Button type="button" variant="ghost" size="sm" className="text-rose-700 hover:bg-rose-50" disabled={busy} onClick={() => setConfirm({ kind: "cancel", inv })}>
                            <XCircle className="h-4 w-4" />
                            Annuler
                          </Button>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>

          <Card className="lg:col-span-5">
            <AdminCardHeader icon={UserCog} title="Inviter l’administration" subtitle="La personne reçoit un lien par e-mail. Vous pouvez aussi le copier pour WhatsApp." />
            <form onSubmit={(e) => void handleInviteAdmin(e)} className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label htmlFor="adminFirst">Prénom</Label>
                  <Input id="adminFirst" value={firstName} onChange={(e) => setFirstName(e.target.value)} required />
                </div>
                <div>
                  <Label htmlFor="adminLast">Nom</Label>
                  <Input id="adminLast" value={lastName} onChange={(e) => setLastName(e.target.value)} required />
                </div>
              </div>
              <div>
                <Label htmlFor="adminEmail">E-mail</Label>
                <Input id="adminEmail" type="email" placeholder="ex. direction@ecole.bf" value={email} onChange={(e) => setEmail(e.target.value)} required />
                <ExistingAccountNote email={email} role="school_admin" schoolId={id ?? null} />
              </div>
              <Button type="submit" disabled={creating}>
                {creating ? "Envoi…" : "Envoyer l’invitation"}
              </Button>
            </form>

            {inviteUrl || emailMessage ? (
              <div className="mt-4 space-y-3 rounded-md border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-100">
                <p className="font-semibold">E-mail non envoyé : transmettez ce message</p>
                {emailMessage ? (
                  <pre className="whitespace-pre-wrap rounded-md bg-white/70 p-3 text-xs text-slate-800 dark:bg-slate-950/60 dark:text-slate-100">{emailMessage}</pre>
                ) : (
                  <p className="break-all text-xs">{inviteUrl}</p>
                )}
                <div className="flex flex-wrap gap-2">
                  {emailMessage ? (
                    <Button type="button" variant="outline" size="sm" onClick={() => void copy(emailMessage, "Message")}>
                      <Copy className="h-4 w-4" />
                      Copier le message
                    </Button>
                  ) : null}
                  {inviteUrl ? (
                    <Button type="button" variant="outline" size="sm" onClick={() => void copy(inviteUrl, "Lien")}>
                      <Copy className="h-4 w-4" />
                      Copier le lien seul
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : null}
          </Card>
        </div>
      ) : null}

      {tab === "abonnement" ? (
        <div className="grid gap-4 lg:grid-cols-12">
          <Card className="lg:col-span-5">
            <AdminCardHeader
              icon={CreditCard}
              title="Abonnement"
              action={
                <Button type="button" size="sm" onClick={() => setBillingOpen(true)}>
                  <Pencil className="h-4 w-4" />
                  Modifier
                </Button>
              }
            />
            <dl className="divide-y divide-slate-100 text-sm dark:divide-[var(--border)]">
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-slate-500">Plan</dt>
                <dd className="font-medium text-slate-900 dark:text-slate-100">{planLabel(school.plan)}</dd>
              </div>
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-slate-500">Statut</dt>
                <dd>
                  <span className={cn("rounded px-2 py-0.5 text-xs font-semibold", BILLING_STATUS_CLS[st] ?? BILLING_STATUS_CLS.trial)}>{billingLabel(st)}</span>
                </dd>
              </div>
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-slate-500">Fin</dt>
                <dd className={cn("text-right font-medium", endingSoon ? "text-amber-700" : "text-slate-900 dark:text-slate-100")}>{endLine}</dd>
              </div>
            </dl>
          </Card>
          <div className={cn(box, "lg:col-span-7")}>
            <h2 className={boxHead}>Historique des changements</h2>
            {activityLoading ? (
              <p className="px-4 py-4 text-sm text-slate-500">Chargement…</p>
            ) : billingHistory.length === 0 ? (
              <p className="px-4 py-4 text-sm text-slate-500">Aucun changement d’abonnement enregistré.</p>
            ) : (
              <ul className="divide-y divide-slate-100 text-sm dark:divide-[var(--border)]">
                {billingHistory.map((e) => {
                  const d = (e.details ?? {}) as { plan?: string; billing_status?: string; subscription_ends_at?: string | null };
                  return (
                    <li key={e.id} className="px-4 py-2.5">
                      <span className="block text-slate-900 dark:text-slate-100">
                        {planLabel(d.plan)} · {billingLabel(d.billing_status)} · fin {d.subscription_ends_at ? frDate(d.subscription_ends_at.slice(0, 10)) : "aucune"}
                      </span>
                      <span className="block text-xs text-slate-500">
                        {e.actorName} · {new Date(e.created_at).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      ) : null}

      {tab === "modules" ? (
        <div className="space-y-4">
          <SchoolModulesCard schoolId={school.id} schoolName={school.name} />
          <SchoolPermissionsCard schoolId={school.id} schoolName={school.name} />
        </div>
      ) : null}

      {tab === "activite" ? (
        <div className={box}>
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 dark:border-[var(--border)]">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-50">Activité de l’école · 100 dernières actions</h2>
            <Link to="/admin/audit" className="text-sm font-semibold text-brand-700 hover:underline">
              Journal d’audit
            </Link>
          </div>
          {activityLoading ? <p className="px-4 py-4 text-sm text-slate-500">Chargement…</p> : activityList(activity, "Rien d’enregistré pour cette école.")}
        </div>
      ) : null}

      {billingOpen ? <BillingEditModal school={school} onClose={() => setBillingOpen(false)} /> : null}

      {existingInfo ? (
        <ExistingAccountConfirm
          info={existingInfo}
          email={email.trim().toLowerCase()}
          inviting={`Administration · ${school.name}`}
          busy={creating}
          onCancel={() => setExistingInfo(null)}
          onConfirm={() => void handleInviteAdmin(undefined, true)}
        />
      ) : null}

      {confirm ? (
        <Modal open title={confirmTitle(confirm, school)} onClose={() => setConfirm(null)}>
          <p className="text-sm text-slate-600 dark:text-slate-300">{confirmText(confirm, school)}</p>
          <div className="mt-5 flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setConfirm(null)}>
              Annuler
            </Button>
            <Button
              type="button"
              className={confirm.kind === "revoke" || confirm.kind === "cancel" || (confirm.kind === "toggle" && school.active) ? "bg-rose-700 hover:bg-rose-800" : undefined}
              onClick={() => {
                const c = confirm;
                setConfirm(null);
                if (c.kind === "toggle") void handleToggleActive();
                else if (c.kind === "support") enterSupport();
                else if (c.kind === "revoke") void handleRevoke(c.roleId);
                else if (c.kind === "cancel") void cancelPendingInvite(c.inv);
                else void resendPendingInvite(c.inv);
              }}
            >
              {confirmButton(confirm, school)}
            </Button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}

function confirmTitle(c: Confirm, school: School) {
  switch (c.kind) {
    case "toggle":
      return school.active ? `Désactiver ${school.name} ?` : `Réactiver ${school.name} ?`;
    case "support":
      return `Ouvrir ${school.name} en mode support ?`;
    case "revoke":
      return `Retirer l’accès de ${c.name} à l’administration ?`;
    case "cancel":
      return `Annuler l’invitation de ${fullName(c.inv.first_name, c.inv.last_name) || c.inv.email} ?`;
    case "resend":
      return `Renvoyer l’invitation à ${fullName(c.inv.first_name, c.inv.last_name) || c.inv.email} ?`;
  }
}

function confirmText(c: Confirm, school: School) {
  switch (c.kind) {
    case "toggle":
      return school.active
        ? "L’école sera marquée inactive sur la plateforme. Ses comptes et ses données ne sont pas supprimés, et vous pourrez la réactiver."
        : "L’école sera de nouveau marquée active sur la plateforme.";
    case "support":
      return `Vous verrez ${school.name} comme son administration. Ce que vous y modifiez est réel, pour toute l’école.`;
    case "revoke":
      return "Cette personne ne pourra plus gérer l’école. Son compte et ses autres rôles restent actifs.";
    case "cancel":
      return `Le lien envoyé à ${c.inv.email} ne marchera plus.`;
    case "resend":
      return `Un nouveau lien, valable 7 jours, est envoyé à ${c.inv.email}. L’ancien lien ne marchera plus.`;
  }
}

function confirmButton(c: Confirm, school: School) {
  switch (c.kind) {
    case "toggle":
      return school.active ? "Désactiver" : "Réactiver";
    case "support":
      return "Ouvrir";
    case "revoke":
      return "Retirer l’accès";
    case "cancel":
      return "Annuler l’invitation";
    case "resend":
      return "Renvoyer";
  }
}
