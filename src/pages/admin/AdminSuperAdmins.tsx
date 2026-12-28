import { usePersonPanel } from "@/components/admin/PersonPanel";
import { SectionTabs } from "@/components/admin/SectionTabs";
import { ExistingAccountConfirm, ExistingAccountNote, lookupAccount, type Lookup } from "@/components/admin/ExistingAccountNote";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Copy, Loader2, Mail, RefreshCw, ShieldCheck, ShieldOff, UserPlus, X } from "lucide-react";
import { PageBanner } from "@/components/PageBanner";
import { Modal } from "@/components/Modal";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import { ROLE_LABELS, type AppRole } from "@/lib/types";
import { cn, fromAuthEmail, fullName } from "@/lib/utils";
import { Button, EmptyState, Input, Label } from "@/components/ui";

type Person = {
  id: string;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  active: boolean | null;
};
type RoleRow = {
  id: string;
  user_id: string;
  role: string;
  school_id: string | null;
  active: boolean;
  created_at: string | null;
  ecoles: { name: string } | null;
};
type SuperRow = { roleId: string; userId: string; active: boolean; since: string | null; person: Person | null; others: RoleRow[] };
type Invite = {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  role: string;
  school_id: string | null;
  created_at: string;
  expires_at: string;
  accepted_at: string | null;
  cancelled_at: string | null;
};

type Tab = "active" | "pending" | "removed";
const TABS: [Tab, string][] = [
  ["active", "Actifs"],
  ["pending", "Invitations en attente"],
  ["removed", "Accès retirés"],
];

type Confirm =
  | { kind: "remove"; row: SuperRow; name: string }
  | { kind: "restore"; row: SuperRow; name: string }
  | { kind: "resend"; inv: Invite }
  | { kind: "cancel"; inv: Invite };

const dateFr = (v: string | null) =>
  v ? new Date(v).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }) : "—";

export default function AdminSuperAdmins() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const myId = user?.id;
  const panel = usePersonPanel();
  const [tab, setTab] = useState<Tab>("active");
  const [search, setSearch] = useState("");
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [inviteOpen, setInviteOpen] = useState(false);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [inviting, setInviting] = useState(false);
  const [emailMessage, setEmailMessage] = useState<string | null>(null);
  const [existingInfo, setExistingInfo] = useState<Lookup | null>(null);

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["admin-super-admins"],
    queryFn: async () => {
      const { data: supers, error } = await supabase
        .from("roles_utilisateurs")
        .select("id, user_id, role, school_id, active, created_at")
        .eq("role", "super_admin");
      if (error) throw error;
      const list = (supers ?? []) as Omit<RoleRow, "ecoles">[];
      if (list.length === 0) return [] as SuperRow[];
      const ids = [...new Set(list.map((r) => r.user_id))];
      const [{ data: profs, error: pErr }, { data: roles }] = await Promise.all([
        supabase.from("profils").select("id, first_name, last_name, email, active").in("id", ids),
        supabase
          .from("roles_utilisateurs")
          .select("id, user_id, role, school_id, active, created_at, ecoles(name)")
          .in("user_id", ids)
          .neq("role", "super_admin")
          .eq("active", true),
      ]);
      if (pErr) throw pErr;
      const byId = new Map(((profs ?? []) as Person[]).map((p) => [p.id, p]));
      const others = (roles ?? []) as unknown as RoleRow[];
      // one line per person: an active super-admin row wins over an old inactive one
      const perUser = new Map<string, SuperRow>();
      for (const r of list) {
        const prev = perUser.get(r.user_id);
        if (prev && prev.active) continue;
        perUser.set(r.user_id, {
          roleId: r.id,
          userId: r.user_id,
          active: r.active,
          since: r.created_at,
          person: byId.get(r.user_id) ?? null,
          others: others.filter((o) => o.user_id === r.user_id),
        });
      }
      return [...perUser.values()].sort((a, b) =>
        fullName(a.person?.first_name, a.person?.last_name).localeCompare(fullName(b.person?.first_name, b.person?.last_name), "fr"),
      );
    },
  });

  const { data: invites = [], isLoading: invitesLoading } = useQuery({
    queryKey: ["admin-super-admin-invites"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("invitations")
        .select("id, email, first_name, last_name, role, school_id, created_at, expires_at, accepted_at, cancelled_at")
        .eq("role", "super_admin")
        .is("accepted_at", null)
        .is("cancelled_at", null)
        .gt("expires_at", new Date().toISOString())
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Invite[];
    },
  });

  const active = rows.filter((r) => r.active);
  const removed = rows.filter((r) => !r.active);
  const lockedCount = active.filter((r) => r.person && r.person.active === false).length;

  const q = search.trim().toLowerCase();
  const match = (...parts: (string | null | undefined)[]) => !q || parts.some((p) => (p ?? "").toLowerCase().includes(q));
  const shownRows = useMemo(
    () => (tab === "removed" ? removed : active).filter((r) => match(r.person?.first_name, r.person?.last_name, r.person?.email)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, tab, q],
  );
  const shownInvites = useMemo(
    () => invites.filter((i) => match(i.first_name, i.last_name, i.email)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [invites, q],
  );
  const counts: Record<Tab, number> = { active: active.length, pending: invites.length, removed: removed.length };

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["admin-super-admins"] });
    void qc.invalidateQueries({ queryKey: ["admin-super-admin-invites"] });
    void qc.invalidateQueries({ queryKey: ["admin-invites-all"] });
  };

  const setAccess = async (row: SuperRow, on: boolean) => {
    setBusyId(row.roleId);
    try {
      const { error } = await supabase.from("roles_utilisateurs").update({ active: on }).eq("id", row.roleId);
      if (error) throw error;
      await supabase.from("audit_logs").insert({
        actor_id: myId,
        action: on ? "restore_super_admin" : "remove_super_admin",
        entity_type: "user",
        entity_id: row.userId,
      });
      toast.success(on ? "Accès super administrateur rendu" : "Accès super administrateur retiré");
      refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Modification impossible");
    } finally {
      setBusyId(null);
    }
  };

  const cancelInvite = async (inv: Invite) => {
    setBusyId(inv.id);
    try {
      const { data, error } = await supabase.functions.invoke("support-user-action", {
        body: { action: "cancel_invite", inviteId: inv.id },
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

  const sendInvite = async (body: { firstName: string; lastName: string; email: string }, resend: boolean) => {
    const { data, error } = await supabase.functions.invoke("inviter-admin", { body: { role: "super_admin", ...body } });
    if (error) throw error;
    const res = data as { error?: string; emailMessage?: string; emailSent?: boolean; existingAccount?: unknown };
    if (res.error) throw new Error(res.error);
    setEmailMessage(res.emailSent ? null : (res.emailMessage ?? null));
    const verb = resend ? "renvoyée" : "envoyée";
    toast.success(
      res.existingAccount
        ? res.emailSent
          ? `Compte existant : invitation ${verb} par e-mail et dans son application`
          : "Compte existant : e-mail non envoyé, l’invitation est dans son application — copiez le message"
        : res.emailSent
          ? `Invitation ${verb} par e-mail`
          : "Invitation créée — copiez le message",
    );
    refresh();
  };

  const resendInvite = async (inv: Invite) => {
    setBusyId(inv.id);
    try {
      await sendInvite({ firstName: inv.first_name, lastName: inv.last_name, email: inv.email }, true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Renvoi impossible");
    } finally {
      setBusyId(null);
    }
  };

  const handleInvite = async (e?: React.FormEvent, confirmed = false) => {
    e?.preventDefault();
    if (!firstName.trim() || !lastName.trim() || !email.trim()) return;
    if (!confirmed) {
      setInviting(true);
      const found = await lookupAccount(email);
      setInviting(false);
      if (found && !found.locked && !(found.roles ?? []).some((r) => r.role === "super_admin")) {
        setInviteOpen(false);
        setExistingInfo(found);
        return;
      }
    }
    setExistingInfo(null);
    setInviting(true);
    try {
      await sendInvite(
        { firstName: firstName.trim(), lastName: lastName.trim(), email: email.trim().toLowerCase() },
        false,
      );
      setFirstName("");
      setLastName("");
      setEmail("");
      setInviteOpen(false);
      setTab("pending");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Invitation impossible");
    } finally {
      setInviting(false);
    }
  };

  const copyMessage = async () => {
    if (!emailMessage) return;
    await navigator.clipboard.writeText(emailMessage);
    toast.success("Message copié");
  };

  const loading = tab === "pending" ? invitesLoading : isLoading;

  return (
    <div>
      <PageBanner eyebrow="Personnes"
        title="Super administrateurs"
        subtitle="Les personnes qui gèrent toute la plateforme EduFaso : écoles, comptes, abonnements et paramètres"
        stats={[
          { label: "Actifs", value: String(active.length) },
          { label: "Invitations en attente", value: String(invites.length) },
          { label: "Comptes verrouillés", value: String(lockedCount) },
        ]}
        actions={
          <Button type="button" onClick={() => { setEmailMessage(null); setInviteOpen(true); }}>
            <UserPlus className="h-4 w-4" />
            Inviter un super administrateur
          </Button>
        }
      />
      <SectionTabs group="personnes" />

      <div className="mb-4 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
        Un super administrateur voit et modifie toutes les écoles. Donnez cet accès seulement aux personnes de l’équipe EduFaso.
      </div>

      {emailMessage ? (
        <div className="mb-4 space-y-2 rounded-md border border-emerald-200 bg-emerald-50 p-4 text-sm dark:border-emerald-800 dark:bg-emerald-950/40">
          <div className="flex items-center justify-between gap-2">
            <p className="font-semibold text-emerald-950 dark:text-emerald-200">Message d’invitation à transmettre</p>
            <button type="button" onClick={() => setEmailMessage(null)} aria-label="Fermer" className="text-emerald-900/70 hover:text-emerald-950">
              <X className="h-4 w-4" />
            </button>
          </div>
          <pre className="whitespace-pre-wrap rounded-md bg-white/70 p-3 text-xs text-slate-800 dark:bg-slate-950/60 dark:text-slate-100">{emailMessage}</pre>
          <Button type="button" variant="outline" size="sm" onClick={() => void copyMessage()}>
            <Copy className="h-4 w-4" />
            Copier le message
          </Button>
        </div>
      ) : null}

      <div className="mb-3 flex flex-wrap gap-2">
        {TABS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={cn(
              "rounded-md border px-3 py-1.5 text-sm font-medium",
              tab === key
                ? "border-brand-700 bg-brand-700 text-white"
                : "border-slate-200 bg-white text-slate-700 hover:border-brand-500 dark:border-[var(--border)] dark:bg-[var(--surface)] dark:text-slate-200",
            )}
          >
            {label} <span className={cn("ml-1 text-xs", tab === key ? "text-white/80" : "text-slate-500")}>{counts[key]}</span>
          </button>
        ))}
      </div>

      <Input className="mb-3" placeholder="Rechercher par nom ou e-mail…" value={search} onChange={(e) => setSearch(e.target.value)} />

      {loading ? (
        <p className="text-sm text-slate-500">Chargement…</p>
      ) : tab === "pending" ? (
        shownInvites.length === 0 ? (
          <EmptyState message={q ? "Aucune invitation ne correspond." : "Aucune invitation en attente."} />
        ) : (
          <ul className="divide-y divide-slate-100 rounded-md border border-slate-200 bg-white dark:divide-[var(--border)] dark:border-[var(--border)] dark:bg-[var(--surface)]">
            {shownInvites.map((inv) => {
              const days = Math.max(0, Math.ceil((new Date(inv.expires_at).getTime() - Date.now()) / 86400000));
              const busy = busyId === inv.id;
              return (
                <li key={inv.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-amber-50 text-amber-800">
                    <Mail className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1 basis-56">
                    <span className="block truncate text-sm font-semibold text-slate-900 dark:text-slate-50">{fullName(inv.first_name, inv.last_name)}</span>
                    <span className="block truncate text-xs text-slate-500">{inv.email}</span>
                  </span>
                  <span className="text-xs text-slate-500">
                    Envoyée le {dateFr(inv.created_at)} · expire dans {days} jour{days > 1 ? "s" : ""}
                  </span>
                  <span className="ml-auto flex shrink-0 gap-1.5">
                    <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => setConfirm({ kind: "resend", inv })}>
                      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                      Renvoyer
                    </Button>
                    <Button type="button" variant="ghost" size="sm" className="text-rose-700 hover:bg-rose-50" disabled={busy} onClick={() => setConfirm({ kind: "cancel", inv })}>
                      Annuler
                    </Button>
                  </span>
                </li>
              );
            })}
          </ul>
        )
      ) : shownRows.length === 0 ? (
        <EmptyState
          message={q ? "Personne ne correspond." : tab === "removed" ? "Aucun accès retiré." : "Aucun super administrateur actif."}
        />
      ) : (
        <ul className="divide-y divide-slate-100 rounded-md border border-slate-200 bg-white dark:divide-[var(--border)] dark:border-[var(--border)] dark:bg-[var(--surface)]">
          {shownRows.map((row) => {
            const p = row.person;
            const name = p ? fullName(p.first_name, p.last_name) : "Compte introuvable";
            const initials = `${p?.first_name?.[0] ?? ""}${p?.last_name?.[0] ?? ""}`.toUpperCase() || "?";
            const isMe = row.userId === myId;
            const locked = p?.active === false;
            const busy = busyId === row.roleId;
            const lastOne = row.active && active.length <= 1;
            return (
              <li key={row.roleId} className={cn("flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3", locked && "bg-rose-50/40 dark:bg-rose-950/20")}>
                <span
                  className={cn(
                    "flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-xs font-bold",
                    row.active && !locked ? "bg-brand-50 text-brand-800 dark:bg-emerald-950/40 dark:text-brand-100" : "bg-slate-200 text-slate-500",
                  )}
                >
                  {initials}
                </span>
                <span className="min-w-0 flex-1 basis-56">
                  <span className="flex flex-wrap items-center gap-1.5">
                    <button type="button" onClick={() => panel.open(row.userId)} className="truncate text-left text-sm font-semibold text-slate-900 hover:text-brand-700 hover:underline dark:text-slate-50">{name}</button>
                    {isMe ? <span className="rounded bg-brand-700 px-1.5 py-0.5 text-[11px] font-semibold text-white">Vous</span> : null}
                    {locked ? <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[11px] font-semibold text-rose-800">Compte verrouillé</span> : null}
                    {row.others.map((o) => (
                      <span key={o.id} className="rounded bg-sky-50 px-1.5 py-0.5 text-[11px] font-medium text-sky-800">
                        aussi {(ROLE_LABELS[o.role as AppRole] ?? o.role).toLowerCase()}
                        {o.ecoles?.name ? ` · ${o.ecoles.name}` : ""}
                      </span>
                    ))}
                  </span>
                  <span className="block truncate text-xs text-slate-500">{p?.email ? fromAuthEmail(p.email) : "—"}</span>
                </span>
                <span className="text-xs text-slate-500">
                  {row.active ? `Super admin depuis le ${dateFr(row.since)}` : "Accès retiré"}
                </span>
                <span className="ml-auto flex shrink-0 gap-1.5">
                  {row.active ? (
                    isMe ? (
                      <span className="text-xs text-slate-500">Votre propre accès ne peut pas être retiré</span>
                    ) : lastOne ? (
                      <span className="text-xs text-slate-500">Dernier super administrateur</span>
                    ) : (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="text-rose-700 hover:bg-rose-50"
                        disabled={busy}
                        onClick={() => setConfirm({ kind: "remove", row, name })}
                      >
                        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldOff className="h-4 w-4" />}
                        Retirer l’accès
                      </Button>
                    )
                  ) : locked ? (
                    <span className="text-xs text-slate-500">Déverrouillez d’abord le compte dans Utilisateurs</span>
                  ) : (
                    <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => setConfirm({ kind: "restore", row, name })}>
                      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                      Rendre l’accès
                    </Button>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      {inviteOpen ? (
        <Modal open title="Inviter un super administrateur" onClose={() => setInviteOpen(false)}>
          <p className="mb-4 text-sm text-slate-600 dark:text-slate-300">
            La personne reçoit un lien par e-mail. Avec un compte existant, l’invitation apparaît aussi dans son application.
          </p>
          <form onSubmit={(e) => void handleInvite(e)} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="saFirst">Prénom</Label>
                <Input id="saFirst" value={firstName} onChange={(e) => setFirstName(e.target.value)} required />
              </div>
              <div>
                <Label htmlFor="saLast">Nom</Label>
                <Input id="saLast" value={lastName} onChange={(e) => setLastName(e.target.value)} required />
              </div>
            </div>
            <div>
              <Label htmlFor="saEmail">E-mail</Label>
              <Input id="saEmail" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
              <ExistingAccountNote email={email} role="super_admin" schoolId={null} />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="outline" onClick={() => setInviteOpen(false)}>
                Annuler
              </Button>
              <Button type="submit" disabled={inviting}>
                {inviting ? "Envoi…" : "Envoyer l’invitation"}
              </Button>
            </div>
          </form>
        </Modal>
      ) : null}

      {existingInfo ? (
        <ExistingAccountConfirm
          info={existingInfo}
          email={email.trim().toLowerCase()}
          inviting="Super administrateur"
          busy={inviting}
          onCancel={() => { setExistingInfo(null); setInviteOpen(true); }}
          onConfirm={() => void handleInvite(undefined, true)}
        />
      ) : null}

      {confirm ? (
        <Modal open title={confirmTitle(confirm)} onClose={() => setConfirm(null)}>
          <p className="text-sm text-slate-600 dark:text-slate-300">{confirmText(confirm)}</p>
          <div className="mt-5 flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setConfirm(null)}>
              Annuler
            </Button>
            <Button
              type="button"
              className={confirm.kind === "remove" || confirm.kind === "cancel" ? "bg-rose-700 hover:bg-rose-800" : undefined}
              onClick={() => {
                const c = confirm;
                setConfirm(null);
                if (c.kind === "remove") void setAccess(c.row, false);
                else if (c.kind === "restore") void setAccess(c.row, true);
                else if (c.kind === "resend") void resendInvite(c.inv);
                else void cancelInvite(c.inv);
              }}
            >
              {confirm.kind === "remove"
                ? "Retirer l’accès"
                : confirm.kind === "restore"
                  ? "Rendre l’accès"
                  : confirm.kind === "resend"
                    ? "Renvoyer"
                    : "Annuler l’invitation"}
            </Button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}

function confirmTitle(c: Confirm) {
  switch (c.kind) {
    case "remove":
      return `Retirer l’accès super administrateur de ${c.name} ?`;
    case "restore":
      return `Rendre l’accès super administrateur à ${c.name} ?`;
    case "resend":
      return `Renvoyer l’invitation à ${fullName(c.inv.first_name, c.inv.last_name)} ?`;
    case "cancel":
      return `Annuler l’invitation de ${fullName(c.inv.first_name, c.inv.last_name)} ?`;
  }
}

function confirmText(c: Confirm) {
  switch (c.kind) {
    case "remove":
      return `Cette personne ne pourra plus gérer la plateforme. ${
        c.row.others.length ? "Son compte et ses autres rôles restent actifs." : "Son compte reste ouvert, sans autre rôle."
      } Vous pourrez lui rendre l’accès depuis « Accès retirés ».`;
    case "restore":
      return "Cette personne pourra de nouveau voir et modifier toutes les écoles de la plateforme.";
    case "resend":
      return `Un nouveau lien est envoyé à ${c.inv.email}. L’ancien lien ne marchera plus.`;
    case "cancel":
      return `Le lien envoyé à ${c.inv.email} ne marchera plus.`;
  }
}
