import { SectionTabs } from "@/components/admin/SectionTabs";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CheckCircle2, Copy, Mail, RefreshCw, XCircle } from "lucide-react";
import { Modal } from "@/components/Modal";
import { PageBanner } from "@/components/PageBanner";
import { SearchField } from "@/components/SearchField";
import { supabase } from "@/lib/supabase";
import { ROLE_LABELS, type AppRole, type InvitationRow } from "@/lib/types";
import { cn, fullName } from "@/lib/utils";
import {
  Button,
  Card,
  EmptyState,
} from "@/components/ui";

type InviteWithSchool = InvitationRow & {
  ecoles?: { name?: string } | null;
};

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function filterInvites(list: InviteWithSchool[], search: string) {
  const q = search.trim().toLowerCase();
  if (!q) return list;
  return list.filter((inv) => {
    const name = fullName(inv.first_name, inv.last_name).toLowerCase();
    const school = inv.ecoles?.name?.toLowerCase() ?? "";
    return (
      name.includes(q) ||
      inv.email.toLowerCase().includes(q) ||
      school.includes(q)
    );
  });
}

type Tab = "pending" | "accepted" | "expired" | "cancelled";
const TABS: [Tab, string][] = [
  ["pending", "En attente"],
  ["accepted", "Acceptées"],
  ["expired", "Expirées"],
  ["cancelled", "Annulées"],
];
const EMPTY: Record<Tab, string> = {
  pending: "Aucune invitation en attente.",
  accepted: "Aucune invitation acceptée.",
  expired: "Aucune invitation expirée.",
  cancelled: "Aucune invitation annulée.",
};

export default function AdminInvites() {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [emailMessage, setEmailMessage] = useState<string | null>(null);

  const [tab, setTab] = useState<Tab>("pending");
  const [hideTests, setHideTestsState] = useState(() => localStorage.getItem("edufaso.admin.hideTests") !== "0");
  const setHideTests = (v: boolean) => {
    localStorage.setItem("edufaso.admin.hideTests", v ? "1" : "0");
    setHideTestsState(v);
  };
  const [confirm, setConfirm] = useState<{ inv: InviteWithSchool; action: "resend" | "cancel" } | null>(null);

  // One list (latest 300) sorted into tabs on the page, so every tab shows its count.
  const { data: all = [], isLoading } = useQuery({
    queryKey: ["admin-invites-all"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("invitations")
        .select("*, ecoles(name)")
        .order("created_at", { ascending: false })
        .limit(300);
      if (error) throw error;
      return (data ?? []) as InviteWithSchool[];
    },
  });

  const isTest = (inv: InviteWithSchool) =>
    /^test\b/i.test(inv.ecoles?.name ?? "") || /^test\b/i.test(inv.first_name ?? "") || /example\.invalid$/i.test(inv.email);
  const testCount = useMemo(() => all.filter(isTest).length, [all]);

  const byTab = useMemo(() => {
    const now = Date.now();
    const out: Record<Tab, InviteWithSchool[]> = { pending: [], accepted: [], expired: [], cancelled: [] };
    // only the latest invitation per e-mail + role + school counts as expired / cancelled
    const seen = new Set<string>();
    for (const inv of all) {
      if (hideTests && isTest(inv)) continue;
      if (inv.accepted_at) {
        out.accepted.push(inv);
        continue;
      }
      const key = `${inv.email.toLowerCase()}|${inv.role}|${inv.school_id ?? ""}`;
      const latest = !seen.has(key);
      seen.add(key);
      if (inv.cancelled_at) {
        if (latest) out.cancelled.push(inv);
      } else if (new Date(inv.expires_at).getTime() <= now) {
        if (latest) out.expired.push(inv);
      } else out.pending.push(inv);
    }
    out.accepted.sort((x, y) => (y.accepted_at ?? "").localeCompare(x.accepted_at ?? ""));
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, hideTests]);

  const pending = byTab.pending;
  const shown = useMemo(() => filterInvites(byTab[tab], search), [byTab, tab, search]);

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["admin-invites-all"] });
    void qc.invalidateQueries({ queryKey: ["admin-dashboard-pending-invites"] });
  };

  const cancelInvite = async (inviteId: string) => {
    setBusyId(inviteId);
    try {
      const { data, error } = await supabase.functions.invoke("support-user-action", {
        body: { action: "cancel_invite", inviteId },
      });
      if (error) throw error;
      const res = data as { error?: string };
      if (res.error) throw new Error(res.error);
      toast.success("Invitation annulée");
      refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Annulation impossible");
    } finally {
      setBusyId(null);
    }
  };

  const resendInvite = async (inv: InviteWithSchool) => {
    setBusyId(inv.id);
    setEmailMessage(null);
    try {
      const body: Record<string, string> = {
        email: inv.email,
        firstName: inv.first_name,
        lastName: inv.last_name,
        role: inv.role,
      };
      if (inv.school_id) body.schoolId = inv.school_id;

      const { data, error } = await supabase.functions.invoke("inviter-admin", { body });
      if (error) throw error;

      const res = data as {
        error?: string;
        emailMessage?: string;
        emailSent?: boolean;
        existingAccount?: unknown;
      };
      if (res.error) throw new Error(res.error);

      // the message to pass on by hand only matters when the e-mail could not be sent
      setEmailMessage(res.emailSent ? null : (res.emailMessage ?? null));
      toast.success(
        res.existingAccount
          ? (res.emailSent ? "Compte existant : invitation renvoyée par e-mail et dans son application" : "Compte existant : e-mail non envoyé, l’invitation est dans son application — copiez le message")
          : res.emailSent
            ? "Invitation renvoyée par e-mail"
          : "Invitation recréée — copiez le message",
      );
      refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Renvoi impossible");
    } finally {
      setBusyId(null);
    }
  };

  const copyMessage = async () => {
    if (!emailMessage) return;
    await navigator.clipboard.writeText(emailMessage);
    toast.success("Message copié");
  };

  const dateLine = (inv: InviteWithSchool) => {
    if (inv.accepted_at) return `Acceptée le ${formatDate(inv.accepted_at)}`;
    if (inv.cancelled_at) return `Annulée le ${formatDate(inv.cancelled_at)}`;
    const left = new Date(inv.expires_at).getTime() - Date.now();
    if (left <= 0) return `Expirée le ${formatDate(inv.expires_at)}`;
    const days = Math.floor(left / 86_400_000);
    return days >= 1 ? `Expire dans ${days} jour${days > 1 ? "s" : ""}` : `Expire dans ${Math.max(1, Math.round(left / 3_600_000))} h`;
  };

  const expiringSoon = pending.filter((i) => new Date(i.expires_at).getTime() - Date.now() < 48 * 3600 * 1000).length;

  return (
    <div>
      <PageBanner eyebrow="Personnes"
        title="Invitations"
        subtitle="Suivez chaque invitation : en attente, acceptée, expirée ou annulée"
        stats={[
          { label: "En attente", value: String(pending.length) },
          { label: "Expirent sous 48 h", value: String(expiringSoon) },
          { label: "Acceptées", value: String(byTab.accepted.length) },
          { label: "Expirées", value: String(byTab.expired.length), hint: "à renvoyer" },
        ]}
        actions={
          <Button type="button" variant="outline" size="sm" onClick={refresh}>
            <RefreshCw className="h-4 w-4" />
            Actualiser
          </Button>
        }
      />
      <SectionTabs group="personnes" />

      <div className="mb-3 flex flex-wrap items-center gap-3">
        <div className="inline-flex flex-wrap rounded-md border border-slate-200 bg-white p-1 dark:border-[var(--border)] dark:bg-[var(--surface)]">
          {TABS.map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={cn(
                "rounded px-3 py-1.5 text-sm font-medium transition",
                tab === key ? "bg-brand-700 text-white" : "text-slate-600 hover:text-brand-800 dark:text-slate-300",
              )}
            >
              {label}
              <span className={cn("ml-1.5 text-xs", tab === key ? "text-white/80" : "text-slate-400")}>{byTab[key].length}</span>
            </button>
          ))}
        </div>
        <SearchField id="invites-search" value={search} onChange={setSearch} placeholder="Nom, e-mail ou école…" className="min-w-56 flex-1 lg:max-w-sm" />
        {testCount > 0 ? (
          <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
            <input type="checkbox" checked={hideTests} onChange={(e) => setHideTests(e.target.checked)} className="h-4 w-4" />
            Masquer les tests ({testCount})
          </label>
        ) : null}
      </div>

      {emailMessage ? (
        <Card className="mb-4 border-emerald-200 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/40">
          <p className="mb-2 text-sm font-semibold text-emerald-950 dark:text-emerald-200">E-mail non envoyé : transmettez ce message vous-même</p>
          <pre className="whitespace-pre-wrap rounded-lg bg-white/70 p-3 text-xs text-slate-800 dark:bg-slate-950/60 dark:text-slate-100">{emailMessage}</pre>
          <Button type="button" variant="outline" size="sm" className="mt-2" onClick={() => void copyMessage()}>
            <Copy className="h-4 w-4" />
            Copier le message
          </Button>
        </Card>
      ) : null}

      {isLoading ? (
        <p className="text-sm text-slate-500">Chargement…</p>
      ) : shown.length === 0 ? (
        <EmptyState message={search.trim() ? `Aucune invitation ne correspond à « ${search.trim()} ».` : EMPTY[tab]} />
      ) : (
        <ul className="divide-y divide-slate-100 rounded-md border border-slate-200 bg-white dark:divide-[var(--border)] dark:border-[var(--border)] dark:bg-[var(--surface)]">
          {shown.map((inv) => {
            const busy = busyId === inv.id;
            const name = fullName(inv.first_name, inv.last_name);
            const urgent = tab === "pending" && new Date(inv.expires_at).getTime() - Date.now() < 48 * 3600 * 1000;
            return (
              <li key={inv.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                <span className="min-w-0 flex-1 basis-56">
                  <span className="block truncate text-sm font-semibold text-slate-900 dark:text-slate-50">{name}</span>
                  <span className="block truncate text-xs text-slate-500">{inv.email}</span>
                </span>
                <span className="min-w-0 basis-56 text-sm">
                  <span className="block text-slate-700 dark:text-slate-200">{ROLE_LABELS[inv.role as AppRole] ?? inv.role}</span>
                  {inv.school_id ? (
                    <Link to={`/admin/ecoles/${inv.school_id}`} className="block truncate text-xs text-brand-700 hover:underline">
                      {inv.ecoles?.name ?? "École"}
                    </Link>
                  ) : (
                    <span className="block text-xs text-slate-500">Plateforme</span>
                  )}
                </span>
                <span className={cn("w-40 shrink-0 text-xs", urgent ? "font-semibold text-amber-700" : "text-slate-500")}>{dateLine(inv)}</span>
                <span className="ml-auto flex shrink-0 gap-1.5">
                  {tab === "pending" || tab === "expired" || tab === "cancelled" ? (
                    <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => setConfirm({ inv, action: "resend" })}>
                      <Mail className="h-4 w-4" />
                      {tab === "pending" ? "Renvoyer" : "Réinviter"}
                    </Button>
                  ) : null}
                  {tab === "pending" ? (
                    <Button type="button" variant="ghost" size="sm" className="text-rose-700 hover:bg-rose-50" disabled={busy} onClick={() => setConfirm({ inv, action: "cancel" })}>
                      <XCircle className="h-4 w-4" />
                      Annuler
                    </Button>
                  ) : null}
                  {tab === "accepted" ? <CheckCircle2 className="h-4 w-4 text-brand-700" aria-label="Acceptée" /> : null}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      {confirm ? (
        <Modal
          open
          title={
            confirm.action === "cancel"
              ? `Annuler l’invitation de ${fullName(confirm.inv.first_name, confirm.inv.last_name)} ?`
              : `Envoyer une nouvelle invitation à ${fullName(confirm.inv.first_name, confirm.inv.last_name)} ?`
          }
          onClose={() => setConfirm(null)}
        >
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {confirm.action === "cancel"
              ? "Le lien déjà reçu ne marchera plus. Vous pourrez réinviter cette personne plus tard."
              : `Un nouvel e-mail part à ${confirm.inv.email}, valable 7 jours. Tout lien envoyé avant ne marchera plus.`}
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setConfirm(null)}>
              Retour
            </Button>
            <Button
              type="button"
              className={confirm.action === "cancel" ? "bg-rose-700 hover:bg-rose-800" : undefined}
              onClick={() => {
                const c = confirm;
                setConfirm(null);
                if (c.action === "cancel") void cancelInvite(c.inv.id);
                else void resendInvite(c.inv);
              }}
            >
              {confirm.action === "cancel" ? "Annuler l’invitation" : "Envoyer"}
            </Button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
