import { useEffect, useState } from "react";
import { copyWithFeedback } from "@/lib/clipboard";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { format, subDays } from "date-fns";
import { toast } from "sonner";
import { ExternalLink, KeyRound, Link2, Loader2, X } from "lucide-react";
import { Modal } from "@/components/Modal";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import { appBaseUrl } from "@/lib/config";
import { cn, fromAuthEmail, fullName } from "@/lib/utils";
import { Button } from "@/components/ui";

const PARAM = "fiche";

/** Open a student's, teacher's or parent's summary over the current page (kept in the address). */
export function useSchoolPersonPanel() {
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

type Person = { id: string; first_name: string; last_name: string; email: string | null; phone: string | null; avatar_url: string | null; active: boolean; must_change_password?: boolean | null; created_at: string };
type Child = { id: string; name: string; className: string | null };

const ROLE_LABEL: Record<string, string> = { student: "Élève", teacher: "Enseignant", parent: "Parent", school_admin: "Administration" };
const dateFr = (v: string | null | undefined) => (v ? new Date(v).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }) : "—");

/** The school side's quick summary of one person: who they are in the school, and the account actions. */
export function SchoolPersonPanel() {
  const { personId, close } = useSchoolPersonPanel();
  const { schoolId } = useAuth();
  const [confirm, setConfirm] = useState<"reset_password" | "recovery_link" | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!personId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !confirm) close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [personId, confirm, close]);

  const since = format(subDays(new Date(), 29), "yyyy-MM-dd");
  const { data, isLoading } = useQuery({
    queryKey: ["school-person-panel", schoolId, personId],
    enabled: !!personId && !!schoolId,
    queryFn: async () => {
      const id = personId!;
      const sid = schoolId!;
      const [{ data: profile }, { data: roles }] = await Promise.all([
        supabase.from("profils").select("*").eq("id", id).maybeSingle(),
        supabase.from("roles_utilisateurs").select("role, active").eq("user_id", id).eq("school_id", sid),
      ]);
      const schoolRoles = ((roles ?? []) as { role: string; active: boolean }[]).filter((r) => r.active).map((r) => r.role);
      // parents carry no school on their role: they belong through their children
      const { data: kids } = await supabase
        .from("liens_parent_eleve")
        .select("student_id, profils:profils!liens_parent_eleve_student_id_fkey(first_name, last_name)")
        .eq("parent_id", id);
      const kidRows = (kids ?? []) as unknown as { student_id: string; profils: { first_name: string; last_name: string } | null }[];

      const ids = [id, ...kidRows.map((k) => k.student_id)];
      const { data: enrol } = await supabase
        .from("inscriptions")
        .select("student_id, classes!inner(id, name, school_id)")
        .in("student_id", ids)
        .eq("status", "active")
        .eq("classes.school_id", sid);
      const classOf = new Map(((enrol ?? []) as unknown as { student_id: string; classes: { id: string; name: string } }[]).map((e) => [e.student_id, e.classes]));
      const children: Child[] = kidRows
        .filter((k) => classOf.has(k.student_id) || schoolRoles.includes("parent"))
        .map((k) => ({ id: k.student_id, name: fullName(k.profils?.first_name, k.profils?.last_name) || "Élève", className: classOf.get(k.student_id)?.name ?? null }));

      const isStudent = schoolRoles.includes("student");
      const isTeacher = schoolRoles.includes("teacher");

      const [parentsRes, absencesRes, teachRes] = await Promise.all([
        isStudent
          ? supabase.from("liens_parent_eleve").select("parent_id, relationship, profils:profils!liens_parent_eleve_parent_id_fkey(first_name, last_name, phone)").eq("student_id", id)
          : Promise.resolve({ data: [] }),
        isStudent
          ? supabase.from("presences").select("status").eq("student_id", id).gte("date", since).in("status", ["absent", "late", "excused"])
          : Promise.resolve({ data: [] }),
        isTeacher
          ? supabase
              .from("affectations_enseignement")
              .select("id, matieres(name), classes!inner(id, name, school_id)")
              .eq("teacher_id", id)
              .eq("classes.school_id", sid)
          : Promise.resolve({ data: [] }),
      ]);
      const absences = { absent: 0, late: 0, excused: 0 } as Record<string, number>;
      for (const p of (absencesRes.data ?? []) as { status: string }[]) absences[p.status] = (absences[p.status] ?? 0) + 1;

      return {
        profile: profile as Person | null,
        roles: schoolRoles.length ? schoolRoles : children.length ? ["parent"] : [],
        studentClass: classOf.get(id) ?? null,
        children,
        parents: ((parentsRes.data ?? []) as unknown as { parent_id: string; relationship: string | null; profils: { first_name: string; last_name: string; phone: string | null } | null }[]).map((p) => ({
          id: p.parent_id,
          name: fullName(p.profils?.first_name, p.profils?.last_name) || "Parent",
          phone: p.profils?.phone ?? null,
          relationship: p.relationship,
        })),
        absences,
        teaching: ((teachRes.data ?? []) as unknown as { id: string; matieres: { name: string } | null; classes: { id: string; name: string } }[]).map((t) => ({
          id: t.id,
          subject: t.matieres?.name ?? "Matière",
          classId: t.classes.id,
          className: t.classes.name,
        })),
      };
    },
  });

  if (!personId) return null;

  const p = data?.profile;
  const name = p ? fullName(p.first_name, p.last_name) : "";
  const initials = `${p?.first_name?.[0] ?? ""}${p?.last_name?.[0] ?? ""}`.toUpperCase() || "?";
  const roles = data?.roles ?? [];
  const isStudent = roles.includes("student");

  const run = async (action: "reset_password" | "recovery_link") => {
    if (!schoolId || !personId) return;
    setBusy(true);
    try {
      const { data: res, error } = await supabase.functions.invoke("gerer-identifiant", {
        body: { action, userId: personId, schoolId, redirectTo: `${appBaseUrl()}/premiere-connexion` },
      });
      if (error) throw error;
      const r = res as { error?: string; tempPassword?: string; username?: string; recoveryLink?: string };
      if (r.error) throw new Error(r.error);
      if (action === "reset_password" && r.tempPassword) {
        toast.success("Nouveau mot de passe temporaire", {
          description: `${r.username ?? ""} · ${r.tempPassword}`,
          action: { label: "Copier", onClick: () => void copyWithFeedback(`${r.username}\n${r.tempPassword}`, "Identifiant et mot de passe copiés") },
          duration: 30_000,
        });
      } else if (r.recoveryLink) {
        await navigator.clipboard.writeText(r.recoveryLink).catch(() => undefined);
        toast.success("Lien de réinitialisation copié", { description: "Envoyez-le à la personne.", duration: 12_000 });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Action impossible");
    } finally {
      setBusy(false);
    }
  };

  const section = "border-t border-slate-100 px-5 py-4 dark:border-[var(--border)]";
  const title = "mb-2 text-xs font-bold uppercase tracking-wide text-slate-500";
  const nameLink = "font-medium text-slate-900 hover:text-brand-700 hover:underline dark:text-slate-100";

  return (
    <>
      <div className="fixed inset-0 z-[70] bg-slate-900/30" onClick={close} aria-hidden />
      <aside role="dialog" aria-modal="true" aria-label={name ? `Fiche de ${name}` : "Fiche"} className="fixed inset-y-0 right-0 z-[71] flex w-full max-w-md flex-col bg-white shadow-2xl dark:bg-[var(--surface)]">
        <div className="flex items-start gap-3 bg-gradient-to-br from-slate-950 via-emerald-950 to-brand-900 px-5 py-5 text-white">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-md bg-white/15 text-base font-bold ring-1 ring-white/25">
            {p?.avatar_url ? <img src={p.avatar_url} alt="" className="h-full w-full object-cover" /> : initials}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-lg font-bold">{isLoading ? "Chargement…" : name || "Compte introuvable"}</span>
            <span className="block truncate text-sm text-white/80">
              {[roles.map((r) => ROLE_LABEL[r] ?? r).join(" · "), data?.studentClass?.name].filter(Boolean).join(" · ") || "—"}
            </span>
            <span className="mt-2 flex flex-wrap gap-1.5">
              {p && !p.active ? <span className="rounded bg-rose-500 px-1.5 py-0.5 text-[11px] font-semibold">Verrouillé</span> : null}
              {p?.must_change_password ? <span className="rounded bg-amber-400 px-1.5 py-0.5 text-[11px] font-semibold text-amber-950">Première connexion à faire</span> : null}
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
              {isStudent ? (
                <div className="px-5 py-4">
                  <Link to={`/eleves/${p.id}`} onClick={close}>
                    <Button type="button" size="sm" className="w-full justify-center">
                      <ExternalLink className="h-4 w-4" />
                      Ouvrir la fiche complète
                    </Button>
                  </Link>
                </div>
              ) : null}

              {isStudent ? (
                <div className={section}>
                  <p className={title}>Présences · 30 derniers jours</p>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    {([["absent", "Absences", "text-rose-700"], ["late", "Retards", "text-amber-700"], ["excused", "Justifiées", "text-sky-700"]] as const).map(([k, label, tone]) => (
                      <span key={k}>
                        <span className={cn("block text-xl font-bold tabular-nums", data?.absences[k] ? tone : "text-slate-400")}>{data?.absences[k] ?? 0}</span>
                        <span className="block text-xs text-slate-500">{label}</span>
                      </span>
                    ))}
                  </div>
                </div>
              ) : null}

              {isStudent ? (
                <div className={section}>
                  <p className={title}>Parents</p>
                  {(data?.parents ?? []).length === 0 ? (
                    <p className="text-sm text-slate-500">Aucun parent lié.</p>
                  ) : (
                    <ul className="space-y-1.5 text-sm">
                      {data!.parents.map((x) => (
                        <li key={x.id} className="flex items-center gap-2">
                          <OpenPerson id={x.id} className={cn(nameLink, "min-w-0 flex-1 truncate text-left")}>
                            {x.name}
                          </OpenPerson>
                          <span className="shrink-0 text-xs text-slate-500">{x.phone ?? ""}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ) : null}

              {roles.includes("teacher") ? (
                <div className={section}>
                  <p className={title}>Enseigne</p>
                  {(data?.teaching ?? []).length === 0 ? (
                    <p className="text-sm text-slate-500">Aucune classe affectée.</p>
                  ) : (
                    <ul className="space-y-1.5 text-sm">
                      {data!.teaching.map((t) => (
                        <li key={t.id} className="flex items-center gap-2">
                          <span className="min-w-0 flex-1 truncate text-slate-900 dark:text-slate-100">{t.subject}</span>
                          <Link to={`/classes/${t.classId}`} onClick={close} className="shrink-0 text-sm font-medium text-brand-700 hover:underline">
                            {t.className}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ) : null}

              {(data?.children ?? []).length > 0 ? (
                <div className={section}>
                  <p className={title}>Enfants</p>
                  <ul className="space-y-1.5 text-sm">
                    {data!.children.map((c) => (
                      <li key={c.id} className="flex items-center gap-2">
                        <OpenPerson id={c.id} className={cn(nameLink, "min-w-0 flex-1 truncate text-left")}>
                          {c.name}
                        </OpenPerson>
                        <span className="shrink-0 text-xs text-slate-500">{c.className ?? "Sans classe"}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              <div className={section}>
                <p className={title}>Compte</p>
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
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => setConfirm("reset_password")}>
                    <KeyRound className="h-4 w-4" />
                    Nouveau mot de passe
                  </Button>
                  <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => setConfirm("recovery_link")}>
                    <Link2 className="h-4 w-4" />
                    Lien de réinitialisation
                  </Button>
                  {busy ? <Loader2 className="h-4 w-4 animate-spin self-center text-slate-400" /> : null}
                </div>
              </div>
            </>
          )}
        </div>
      </aside>

      {confirm && p ? (
        <Modal open title={confirm === "reset_password" ? `Nouveau mot de passe pour ${name} ?` : `Créer un lien de réinitialisation pour ${name} ?`} onClose={() => setConfirm(null)}>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {confirm === "reset_password"
              ? "Son mot de passe actuel ne marchera plus. Un mot de passe temporaire s’affichera pour que vous le lui transmettiez ; il faudra le changer à la connexion."
              : "Un lien est copié pour que vous l’envoyiez à la personne. Son mot de passe actuel marche jusqu’à ce qu’elle en choisisse un nouveau."}
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setConfirm(null)}>
              Annuler
            </Button>
            <Button
              type="button"
              onClick={() => {
                const c = confirm;
                setConfirm(null);
                void run(c);
              }}
            >
              {confirm === "reset_password" ? "Créer le mot de passe" : "Créer le lien"}
            </Button>
          </div>
        </Modal>
      ) : null}
    </>
  );
}

/** A name inside the panel that switches the panel to that person. */
function OpenPerson({ id, className, children }: { id: string; className?: string; children: React.ReactNode }) {
  const { open } = useSchoolPersonPanel();
  return (
    <button type="button" onClick={() => open(id)} className={className}>
      {children}
    </button>
  );
}
