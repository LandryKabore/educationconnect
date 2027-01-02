import { useEffect, useState } from "react";
import { copyWithFeedback } from "@/lib/clipboard";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ExternalLink, Headphones, KeyRound, Loader2, Lock, RotateCcw, Unlock, X } from "lucide-react";
import { Modal } from "@/components/Modal";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import { ACTIONS, UNKNOWN } from "@/lib/auditActions";
import { ROLE_LABELS, type AppRole, type AuditLogRow, type Profile } from "@/lib/types";
import { cn, fromAuthEmail, fullName } from "@/lib/utils";
import { Button } from "@/components/ui";

const PARAM = "personne";

/** Open the person panel over the current page (it lives in the page address, so a link or the back button work). */
export function usePersonPanel() {
  const [params, setParams] = useSearchParams();
  return {
    personId: params.get(PARAM),
    open: (id: string) => {
      const next = new URLSearchParams(params);
      next.set(PARAM, id);
      setParams(next);
    },
    close: () => {
      const next = new URLSearchParams(params);
      next.delete(PARAM);
      setParams(next, { replace: true });
    },
  };
}

type RoleRow = { id: string; role: string; school_id: string | null; active: boolean; created_at: string | null; ecoles: { name: string } | null };
type InviteRow = { id: string; role: string; created_at: string; expires_at: string; accepted_at: string | null; cancelled_at: string | null; ecoles: { name: string } | null };
type Action = "lock" | "unlock" | "reset_password" | "force_password_change" | "support";

const CONFIRM: Record<Action, { title: (n: string) => string; text: string; button: string; danger?: boolean }> = {
  lock: { title: (n) => `Verrouiller le compte de ${n} ?`, text: "Cette personne ne pourra plus se connecter et ses rôles seront désactivés, jusqu’à ce que vous déverrouilliez son compte.", button: "Verrouiller", danger: true },
  unlock: { title: (n) => `Déverrouiller le compte de ${n} ?`, text: "Cette personne pourra de nouveau se connecter, avec ses rôles d’avant.", button: "Déverrouiller" },
  reset_password: { title: (n) => `Réinitialiser le mot de passe de ${n} ?`, text: "Son mot de passe actuel ne marchera plus. Un mot de passe temporaire s’affichera pour que vous le lui transmettiez ; il faudra le changer à la connexion.", button: "Réinitialiser" },
  force_password_change: { title: (n) => `Forcer ${n} à changer de mot de passe ?`, text: "Son mot de passe actuel marche encore, mais à la prochaine connexion on lui demandera d’en choisir un nouveau.", button: "Forcer le changement" },
  support: { title: (n) => `Ouvrir le mode support pour ${n} ?`, text: "Vous verrez l’école comme son administration. Ce que vous y modifiez est réel, pour toute l’école.", button: "Ouvrir" },
};

const dateFr = (v: string | null | undefined, withTime = false) =>
  v ? new Date(v).toLocaleString("fr-FR", withTime ? { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" } : { day: "numeric", month: "long", year: "numeric" }) : "—";

/** The side panel for one person: account, roles, invitations, history and the account actions. Super admins only. */
export function PersonPanel() {
  const { personId, close } = usePersonPanel();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const auth = useAuth();
  const [confirm, setConfirm] = useState<{ action: Action; schoolId?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const isMe = personId === auth.user?.id;

  useEffect(() => {
    if (!personId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !confirm) close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [personId, confirm, close]);

  const { data, isLoading } = useQuery({
    queryKey: ["person-panel", personId],
    enabled: !!personId,
    queryFn: async () => {
      const id = personId!;
      const { data: profile, error } = await supabase.from("profils").select("*").eq("id", id).maybeSingle();
      if (error) throw error;
      const p = profile as Profile | null;
      const [{ data: roles }, { data: invites }, { data: audit }] = await Promise.all([
        supabase.from("roles_utilisateurs").select("id, role, school_id, active, created_at, ecoles(name)").eq("user_id", id).order("created_at"),
        p?.email
          ? supabase
              .from("invitations")
              .select("id, role, created_at, expires_at, accepted_at, cancelled_at, ecoles(name)")
              .ilike("email", p.email)
              .order("created_at", { ascending: false })
              .limit(10)
          : Promise.resolve({ data: [] }),
        supabase.from("audit_logs").select("*").eq("entity_id", id).order("created_at", { ascending: false }).limit(15),
      ]);
      const entries = (audit ?? []) as AuditLogRow[];
      const actorIds = [...new Set(entries.map((e) => e.actor_id).filter(Boolean) as string[])];
      const { data: actors } = actorIds.length ? await supabase.from("profils").select("id, first_name, last_name").in("id", actorIds) : { data: [] };
      const names = new Map(((actors ?? []) as Pick<Profile, "id" | "first_name" | "last_name">[]).map((a) => [a.id, fullName(a.first_name, a.last_name)]));
      return {
        profile: p,
        roles: (roles ?? []) as unknown as RoleRow[],
        invites: (invites ?? []) as unknown as InviteRow[],
        history: entries.map((e) => ({ ...e, actorName: e.actor_id ? (names.get(e.actor_id) ?? "Compte introuvable") : "EduFaso (automatique)" })),
      };
    },
  });

  if (!personId) return null;

  const p = data?.profile;
  const name = p ? fullName(p.first_name, p.last_name) : "";
  const initials = `${p?.first_name?.[0] ?? ""}${p?.last_name?.[0] ?? ""}`.toUpperCase() || "?";
  const activeRoles = (data?.roles ?? []).filter((r) => r.active);
  const oldRoles = (data?.roles ?? []).filter((r) => !r.active);
  const adminRole = activeRoles.find((r) => r.role === "school_admin" && r.school_id);
  const roleLabel = (r: { role: string }) => (r.role === "school_admin" ? "Administration" : (ROLE_LABELS[r.role as AppRole] ?? r.role));

  const run = async (action: Action, schoolId?: string) => {
    if (!personId) return;
    if (action === "support") {
      if (!schoolId) return;
      close();
      auth.enterSupportMode(schoolId);
      navigate("/ecole");
      return;
    }
    setBusy(true);
    try {
      const { data: res, error } = await supabase.functions.invoke("support-user-action", { body: { action, userId: personId } });
      if (error) throw error;
      const r = res as { error?: string; tempPassword?: string };
      if (r.error) throw new Error(r.error);
      if (action === "reset_password" && r.tempPassword) {
        toast.success("Mot de passe temporaire généré", {
          description: <span className="select-all font-mono text-base font-semibold tracking-wide">{r.tempPassword}</span>,
          action: { label: "Copier", onClick: () => void copyWithFeedback(r.tempPassword!, "Mot de passe copié") },
          duration: 30_000,
        });
      } else {
        toast.success(
          action === "lock" ? "Compte verrouillé" : action === "unlock" ? "Compte déverrouillé" : "Changement de mot de passe demandé à la prochaine connexion",
        );
      }
      void qc.invalidateQueries({ queryKey: ["person-panel", personId] });
      void qc.invalidateQueries({ queryKey: ["admin-users"] });
      void qc.invalidateQueries({ queryKey: ["admin-super-admins"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Action impossible");
    } finally {
      setBusy(false);
    }
  };

  const section = "border-t border-slate-100 px-5 py-4 dark:border-[var(--border)]";
  const sectionTitle = "mb-2 text-xs font-bold uppercase tracking-wide text-slate-500";

  return (
    <>
      <div className="fixed inset-0 z-[70] bg-slate-900/30" onClick={close} aria-hidden />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={name ? `Fiche de ${name}` : "Fiche de la personne"}
        className="fixed inset-y-0 right-0 z-[71] flex w-full max-w-md flex-col bg-white shadow-2xl dark:bg-[var(--surface)]"
      >
        <div className="flex items-start gap-3 bg-gradient-to-br from-slate-950 via-emerald-950 to-brand-900 px-5 py-5 text-white">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-md bg-white/15 text-base font-bold ring-1 ring-white/25">
            {p?.avatar_url ? <img src={p.avatar_url} alt="" className="h-full w-full object-cover" /> : initials}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-lg font-bold">{isLoading ? "Chargement…" : name || "Compte introuvable"}</span>
            <span className="block truncate text-sm text-white/80">{p?.email ? fromAuthEmail(p.email) : "—"}</span>
            <span className="mt-2 flex flex-wrap gap-1.5">
              {isMe ? <span className="rounded bg-white/20 px-1.5 py-0.5 text-[11px] font-semibold">Vous</span> : null}
              {p && !p.active ? <span className="rounded bg-rose-500 px-1.5 py-0.5 text-[11px] font-semibold">Verrouillé</span> : null}
              {p?.must_change_password ? <span className="rounded bg-amber-400 px-1.5 py-0.5 text-[11px] font-semibold text-amber-950">Mot de passe à changer</span> : null}
            </span>
          </span>
          <button type="button" onClick={close} className="rounded-md p-1.5 text-white/80 hover:bg-white/10 hover:text-white" aria-label="Fermer">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {isLoading ? (
            <p className="flex items-center gap-2 px-5 py-6 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              Chargement…
            </p>
          ) : !p ? (
            <p className="px-5 py-6 text-sm text-slate-500">Ce compte n’existe plus.</p>
          ) : (
            <>
              <div className="px-5 py-4">
                <p className={sectionTitle}>Rôles</p>
                {activeRoles.length === 0 ? (
                  <p className="text-sm text-slate-500">Aucun rôle actif.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {activeRoles.map((r) => (
                      <li key={r.id} className="flex items-center gap-2 text-sm">
                        <span className="font-medium text-slate-900 dark:text-slate-100">{roleLabel(r)}</span>
                        {r.school_id ? (
                          <Link to={`/admin/ecoles/${r.school_id}`} onClick={close} className="inline-flex min-w-0 items-center gap-1 truncate text-brand-700 hover:underline">
                            {r.ecoles?.name ?? "École"}
                            <ExternalLink className="h-3 w-3 shrink-0" />
                          </Link>
                        ) : null}
                        <span className="ml-auto shrink-0 text-xs text-slate-500">depuis le {dateFr(r.created_at)}</span>
                      </li>
                    ))}
                  </ul>
                )}
                {oldRoles.length ? (
                  <p className="mt-2 text-xs text-slate-500">
                    Anciens rôles : {oldRoles.map((r) => [roleLabel(r), r.ecoles?.name].filter(Boolean).join(" · ")).join(", ")}
                  </p>
                ) : null}
              </div>

              <div className={section}>
                <p className={sectionTitle}>Compte</p>
                <dl className="space-y-1.5 text-sm">
                  {[
                    ["Identifiant", fromAuthEmail(p.email) || "—"],
                    ["Téléphone", p.phone || "—"],
                    ["Créé le", dateFr(p.created_at)],
                  ].map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-4">
                      <dt className="text-slate-500">{k}</dt>
                      <dd className="truncate text-right font-medium text-slate-900 dark:text-slate-100">{v}</dd>
                    </div>
                  ))}
                </dl>
              </div>

              <div className={section}>
                <p className={sectionTitle}>Actions</p>
                {isMe ? (
                  <p className="text-sm text-slate-500">C’est votre compte : changez votre mot de passe depuis Profil. Il ne peut pas être verrouillé.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {adminRole?.school_id ? (
                      <Button type="button" size="sm" disabled={busy} onClick={() => setConfirm({ action: "support", schoolId: adminRole.school_id! })}>
                        <Headphones className="h-4 w-4" />
                        Mode support
                      </Button>
                    ) : null}
                    <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => setConfirm({ action: "reset_password" })}>
                      <KeyRound className="h-4 w-4" />
                      Réinitialiser le mot de passe
                    </Button>
                    <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => setConfirm({ action: "force_password_change" })}>
                      <RotateCcw className="h-4 w-4" />
                      Forcer le changement
                    </Button>
                    {p.active ? (
                      <Button type="button" variant="ghost" size="sm" className="text-rose-700 hover:bg-rose-50" disabled={busy} onClick={() => setConfirm({ action: "lock" })}>
                        <Lock className="h-4 w-4" />
                        Verrouiller
                      </Button>
                    ) : (
                      <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => setConfirm({ action: "unlock" })}>
                        <Unlock className="h-4 w-4" />
                        Déverrouiller
                      </Button>
                    )}
                    {busy ? <Loader2 className="h-4 w-4 animate-spin self-center text-slate-400" /> : null}
                  </div>
                )}
              </div>

              <div className={section}>
                <p className={sectionTitle}>Invitations</p>
                {(data?.invites ?? []).length === 0 ? (
                  <p className="text-sm text-slate-500">Aucune invitation à cette adresse.</p>
                ) : (
                  <ul className="space-y-1.5 text-sm">
                    {data!.invites.map((i) => {
                      const state = i.accepted_at
                        ? ["Acceptée", "text-emerald-700"]
                        : i.cancelled_at
                          ? ["Annulée", "text-slate-500"]
                          : new Date(i.expires_at).getTime() < Date.now()
                            ? ["Expirée", "text-slate-500"]
                            : ["En attente", "text-amber-700"];
                      return (
                        <li key={i.id} className="flex items-center gap-2">
                          <span className="min-w-0 flex-1 truncate text-slate-900 dark:text-slate-100">
                            {[roleLabel(i), i.ecoles?.name].filter(Boolean).join(" · ")}
                          </span>
                          <span className={cn("shrink-0 text-xs font-semibold", state[1])}>{state[0]}</span>
                          <span className="shrink-0 text-xs text-slate-500">{dateFr(i.created_at)}</span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              <div className={section}>
                <p className={sectionTitle}>Historique du compte</p>
                {(data?.history ?? []).length === 0 ? (
                  <p className="text-sm text-slate-500">Rien d’enregistré.</p>
                ) : (
                  <ul className="space-y-2.5">
                    {data!.history.map((e) => {
                      const a = ACTIONS[e.action] ?? UNKNOWN;
                      return (
                        <li key={e.id} className="flex items-start gap-2.5 text-sm">
                          <span className={cn("mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md", a.tone)}>
                            <a.icon className="h-3 w-3" />
                          </span>
                          <span className="min-w-0 text-slate-700 dark:text-slate-200">
                            <span className="font-semibold text-slate-900 dark:text-slate-50">{e.actorName}</span> {a.text(name || "cette personne")}
                            <span className="block text-xs text-slate-500">{dateFr(e.created_at, true)}</span>
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </>
          )}
        </div>
      </aside>

      {confirm && p ? (
        <Modal open title={CONFIRM[confirm.action].title(name || "cette personne")} onClose={() => setConfirm(null)}>
          <p className="text-sm text-slate-600 dark:text-slate-300">{CONFIRM[confirm.action].text}</p>
          <div className="mt-5 flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setConfirm(null)}>
              Annuler
            </Button>
            <Button
              type="button"
              className={CONFIRM[confirm.action].danger ? "bg-rose-700 hover:bg-rose-800" : undefined}
              onClick={() => {
                const c = confirm;
                setConfirm(null);
                void run(c.action, c.schoolId);
              }}
            >
              {CONFIRM[confirm.action].button}
            </Button>
          </div>
        </Modal>
      ) : null}
    </>
  );
}
