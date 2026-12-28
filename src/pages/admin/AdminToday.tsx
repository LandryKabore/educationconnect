import { useState } from "react";
import { Link } from "react-router-dom";
import { useIsFetching, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { fr } from "date-fns/locale";
import { toast } from "sonner";
import {
  Building2,
  CheckCircle2,
  ChevronRight,
  CreditCard,
  Loader2,
  Mail,
  MessageSquareWarning,
  Plus,
  RefreshCw,
  UserX,
  type LucideIcon,
} from "lucide-react";
import { PageBanner } from "@/components/PageBanner";
import { Modal } from "@/components/Modal";
import { supabase } from "@/lib/supabase";
import { getTimeGreeting } from "@/lib/greeting";
import { relativeFr } from "@/lib/portalHomeFormat";
import { formatDateSafe } from "@/lib/dateFr";
import { schoolTypeLabel } from "@/lib/schoolForm";
import { ROLE_LABELS, type AppRole } from "@/lib/types";
import { cn, fullName } from "@/lib/utils";
import { useAuth } from "@/contexts/AuthContext";
import { useAdminTodo, type PendingInvite } from "@/hooks/useAdminTodo";
import { Button } from "@/components/ui";

type Row = {
  id: string;
  title: string;
  detail?: string;
  to?: string;
  action: string;
  invite?: PendingInvite;
};
type Group = {
  key: string;
  icon: LucideIcon;
  tone: "danger" | "warning" | "info";
  title: string;
  hint: string;
  more?: { to: string; label: string };
  rows: Row[];
};

const TONE = {
  danger: { icon: "bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-200", count: "bg-rose-100 text-rose-800" },
  warning: { icon: "bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-200", count: "bg-amber-100 text-amber-900" },
  info: { icon: "bg-sky-50 text-sky-800 dark:bg-sky-950/40 dark:text-sky-200", count: "bg-sky-100 text-sky-800" },
};

const BILLING: Record<string, { label: string; cls: string }> = {
  active: { label: "Abonnée", cls: "bg-brand-50 text-brand-800 dark:bg-emerald-950/40 dark:text-brand-100" },
  trial: { label: "Essai", cls: "bg-sky-50 text-sky-800 dark:bg-sky-950/40 dark:text-sky-200" },
  past_due: { label: "Impayé", cls: "bg-rose-50 text-rose-800 dark:bg-rose-950/40 dark:text-rose-200" },
  cancelled: { label: "Résiliée", cls: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300" },
};

const SHOWN = 5;

export default function AdminToday() {
  const qc = useQueryClient();
  const { profile } = useAuth();
  const refreshing = useIsFetching() > 0;
  const todo = useAdminTodo();
  const [resend, setResend] = useState<PendingInvite | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});

  const dateShort = (d: string | null) => formatDateSafe(d, "d MMMM", { locale: fr });
  const inviteWhere = (i: PendingInvite) =>
    i.role === "super_admin" ? "Super administrateur" : [ROLE_LABELS[i.role as AppRole] ?? i.role, i.ecoles?.name].filter(Boolean).join(" · ");

  const groups: Group[] = [
    {
      key: "due",
      icon: CreditCard,
      tone: "danger" as const,
      title: "Abonnements impayés",
      hint: "Contactez l’école ou mettez à jour son abonnement.",
      more: { to: "/admin/abonnements", label: "Tous les abonnements" },
      rows: todo.pastDue.map((x) => ({ id: x.id, title: x.name, detail: x.city ?? undefined, to: `/admin/ecoles/${x.id}?tab=abonnement`, action: "Voir l’abonnement" })),
    },
    {
      key: "reports",
      icon: MessageSquareWarning,
      tone: "info" as const,
      title: "Nouveaux signalements",
      hint: "Des personnes ont signalé un problème depuis l’application.",
      more: { to: "/signalements", label: "Tous les signalements" },
      rows: todo.reports.map((r) => ({
        id: r.id,
        title: r.message?.trim() ? (r.message.trim().length > 90 ? `${r.message.trim().slice(0, 90)}…` : r.message.trim()) : "Signalement sans message",
        detail: [r.role ? (ROLE_LABELS[r.role as AppRole] ?? r.role) : null, relativeFr(r.created_at)].filter(Boolean).join(" · "),
        to: "/signalements",
        action: "Lire",
      })),
    },
    {
      key: "invites",
      icon: Mail,
      tone: "warning" as const,
      title: "Invitations qui expirent sous 48 h",
      hint: "Renvoyez-les pour donner 7 jours de plus.",
      more: { to: "/admin/invitations", label: "Toutes les invitations" },
      rows: todo.expiring.map((i) => ({
        id: i.id,
        title: fullName(i.first_name, i.last_name) || i.email,
        detail: `${inviteWhere(i)} · expire ${relativeFr(i.expires_at)}`,
        action: "Renvoyer",
        invite: i,
      })),
    },
    {
      key: "noadmin",
      icon: UserX,
      tone: "warning" as const,
      title: "Écoles sans administration",
      hint: "Personne ne peut gérer ces écoles : invitez leur administration.",
      rows: todo.withoutAdmin.map((x) => ({ id: x.id, title: x.name, detail: x.city ?? undefined, to: `/admin/ecoles/${x.id}?tab=administration`, action: "Inviter" })),
    },
    {
      key: "ending",
      icon: CreditCard,
      tone: "warning" as const,
      title: "Abonnements qui se terminent sous 30 jours",
      hint: "Prévenez l’école avant la fin.",
      more: { to: "/admin/abonnements", label: "Tous les abonnements" },
      rows: todo.endingSoon.map((x) => ({ id: x.id, title: x.name, detail: `Fin le ${dateShort(x.subscription_ends_at)}`, to: `/admin/ecoles/${x.id}?tab=abonnement`, action: "Voir l’abonnement" })),
    },
  ].filter((g) => g.rows.length > 0);

  const doResend = async (inv: PendingInvite) => {
    setBusyId(inv.id);
    try {
      const body: Record<string, string> = {
        email: inv.email,
        firstName: inv.first_name ?? "",
        lastName: inv.last_name ?? "",
        role: inv.role,
      };
      if (inv.school_id) body.schoolId = inv.school_id;
      const { data, error } = await supabase.functions.invoke("inviter-admin", { body });
      if (error) throw error;
      const res = data as { error?: string; emailSent?: boolean };
      if (res.error) throw new Error(res.error);
      toast.success(res.emailSent ? "Invitation renvoyée par e-mail" : "Invitation recréée — copiez le message depuis Invitations");
      void qc.invalidateQueries({ queryKey: ["admin-dashboard-pending-invites"] });
      void qc.invalidateQueries({ queryKey: ["admin-invites-all"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Renvoi impossible");
    } finally {
      setBusyId(null);
    }
  };

  const firstName = profile?.first_name?.trim();
  const today = format(new Date(), "EEEE d MMMM yyyy", { locale: fr });
  const recent = [...todo.schools].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 5);
  const trial = todo.schools.filter((x) => (x.billing_status ?? "trial") === "trial").length;
  const paying = todo.schools.filter((x) => x.billing_status === "active").length;

  return (
    <div>
      <PageBanner
        eyebrow="Super administration"
        title="Aujourd’hui"
        subtitle={
          <>
            {getTimeGreeting()}
            {firstName ? `, ${firstName}` : ""} · <span className="capitalize">{today}</span>
          </>
        }
        stats={[
          { label: "À traiter", value: todo.loading ? "…" : String(todo.count) },
          { label: "Écoles actives", value: String(todo.active.length), to: "/admin/ecoles" },
          { label: "Invitations en attente", value: String(todo.invites.length), to: "/admin/invitations" },
          { label: "Nouveaux signalements", value: String(todo.reports.length), to: "/signalements" },
        ]}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => void qc.invalidateQueries()} disabled={refreshing}>
              <RefreshCw className={cn("h-4 w-4", refreshing && "animate-spin")} />
              Actualiser
            </Button>
            <Link to="/admin/ecoles?nouvelle=1">
              <Button size="sm">
                <Plus className="h-4 w-4" />
                Nouvelle école
              </Button>
            </Link>
          </>
        }
      />

      {todo.testCount > 0 ? (
        <label className="mb-4 flex w-fit cursor-pointer items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
          <input
            type="checkbox"
            checked={todo.hideTests}
            onChange={(e) => todo.setHideTests(e.target.checked)}
            className="h-4 w-4 accent-[var(--brand-700,#0f766e)]"
          />
          Masquer les écoles de test ({todo.testCount})
        </label>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-12">
        <section className="space-y-3 lg:col-span-8" aria-label="À traiter">
          <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">À traiter</h2>
          {todo.loading ? (
            <div className="flex items-center gap-2 rounded-md border border-slate-200 bg-white px-4 py-6 text-sm text-slate-500 dark:border-[var(--border)] dark:bg-[var(--surface)]">
              <Loader2 className="h-4 w-4 animate-spin" />
              Chargement…
            </div>
          ) : groups.length === 0 ? (
            <div className="flex flex-col items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-10 text-center dark:border-emerald-900/60 dark:bg-emerald-950/30">
              <CheckCircle2 className="h-8 w-8 text-emerald-600" />
              <p className="text-base font-semibold text-emerald-950 dark:text-emerald-100">Tout est à jour</p>
              <p className="text-sm text-emerald-900/80 dark:text-emerald-200/80">Aucun impayé, aucune invitation qui expire, aucun nouveau signalement.</p>
            </div>
          ) : (
            groups.map((g) => {
              const expanded = !!openGroups[g.key];
              const shown = expanded ? g.rows : g.rows.slice(0, SHOWN);
              return (
                <div key={g.key} className="overflow-hidden rounded-md border border-slate-200 bg-white dark:border-[var(--border)] dark:bg-[var(--surface)]">
                  <div className="flex items-start gap-3 border-b border-slate-100 px-4 py-3 dark:border-[var(--border)]">
                    <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-md", TONE[g.tone].icon)}>
                      <g.icon className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900 dark:text-slate-50">{g.title}</span>
                        <span className={cn("rounded px-1.5 py-0.5 text-xs font-semibold", TONE[g.tone].count)}>{g.rows.length}</span>
                      </span>
                      <span className="block text-xs text-slate-500">{g.hint}</span>
                    </span>
                    {g.more ? (
                      <Link to={g.more.to} className="hidden shrink-0 text-sm font-semibold text-brand-700 hover:underline sm:inline">
                        {g.more.label}
                      </Link>
                    ) : null}
                  </div>
                  <ul className="divide-y divide-slate-100 dark:divide-[var(--border)]">
                    {shown.map((r) => (
                      <li key={r.id} className="flex items-center gap-3 px-4 py-2.5">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-slate-900 dark:text-slate-100">{r.title}</span>
                          {r.detail ? <span className="block truncate text-xs text-slate-500">{r.detail}</span> : null}
                        </span>
                        {r.invite ? (
                          <Button type="button" variant="outline" size="sm" disabled={busyId === r.id} onClick={() => setResend(r.invite!)}>
                            {busyId === r.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                            {r.action}
                          </Button>
                        ) : r.to ? (
                          <Link to={r.to}>
                            <Button type="button" variant="outline" size="sm">
                              {r.action}
                              <ChevronRight className="h-4 w-4" />
                            </Button>
                          </Link>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                  {g.rows.length > SHOWN ? (
                    <button
                      type="button"
                      onClick={() => setOpenGroups((o) => ({ ...o, [g.key]: !expanded }))}
                      className="w-full border-t border-slate-100 px-4 py-2 text-left text-sm font-semibold text-brand-700 hover:bg-slate-50 dark:border-[var(--border)] dark:hover:bg-slate-900/40"
                    >
                      {expanded ? "Afficher moins" : `Afficher les ${g.rows.length - SHOWN} autres`}
                    </button>
                  ) : null}
                </div>
              );
            })
          )}
        </section>

        <aside className="space-y-4 lg:col-span-4">
          <div className="rounded-md border border-slate-200 bg-white dark:border-[var(--border)] dark:bg-[var(--surface)]">
            <h2 className="border-b border-slate-100 px-4 py-3 text-sm font-semibold text-slate-900 dark:border-[var(--border)] dark:text-slate-50">En bref</h2>
            <dl className="divide-y divide-slate-100 text-sm dark:divide-[var(--border)]">
              {[
                ["Écoles", todo.schools.length, "/admin/ecoles"],
                ["En essai", trial, "/admin/abonnements"],
                ["Abonnées", paying, "/admin/abonnements"],
                ["Impayées", todo.pastDue.length, "/admin/abonnements"],
                ["Avec une administration", todo.active.filter((x) => todo.withAdmin.has(x.id)).length, "/admin/ecoles"],
              ].map(([label, value, to]) => (
                <Link key={label as string} to={to as string} className="flex items-center justify-between px-4 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-900/40">
                  <dt className="text-slate-600 dark:text-slate-300">{label}</dt>
                  <dd className="font-semibold tabular-nums text-slate-900 dark:text-slate-50">{value as number}</dd>
                </Link>
              ))}
            </dl>
          </div>

          <div className="rounded-md border border-slate-200 bg-white dark:border-[var(--border)] dark:bg-[var(--surface)]">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 dark:border-[var(--border)]">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-50">Nouvelles écoles</h2>
              <Link to="/admin/ecoles" className="text-sm font-semibold text-brand-700 hover:underline">
                Toutes
              </Link>
            </div>
            {recent.length === 0 ? (
              <p className="px-4 py-3 text-sm text-slate-500">Aucune école pour le moment.</p>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-[var(--border)]">
                {recent.map((x) => {
                  const bill = BILLING[x.billing_status ?? "trial"] ?? BILLING.trial;
                  return (
                    <li key={x.id}>
                      <Link to={`/admin/ecoles/${x.id}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-900/40">
                        <Building2 className="h-4 w-4 shrink-0 text-slate-400" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-slate-900 dark:text-slate-50">{x.name}</span>
                          <span className="block truncate text-xs text-slate-500">
                            {[schoolTypeLabel(x.school_type), `créée ${relativeFr(x.created_at)}`].filter((v) => v && v !== "—").join(" · ")}
                          </span>
                        </span>
                        <span className={cn("shrink-0 rounded px-2 py-0.5 text-xs font-semibold", bill.cls)}>{bill.label}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </aside>
      </div>

      {resend ? (
        <Modal open title={`Renvoyer l’invitation à ${fullName(resend.first_name, resend.last_name) || resend.email} ?`} onClose={() => setResend(null)}>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Un nouveau lien, valable 7 jours, est envoyé à {resend.email}. L’ancien lien ne marchera plus.
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setResend(null)}>
              Annuler
            </Button>
            <Button
              type="button"
              onClick={() => {
                const inv = resend;
                setResend(null);
                void doResend(inv);
              }}
            >
              Renvoyer
            </Button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
