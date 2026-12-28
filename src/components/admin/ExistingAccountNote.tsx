import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { UserCheck } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { ROLE_LABELS, type AppRole } from "@/lib/types";
import { Modal } from "@/components/Modal";
import { Button } from "@/components/ui";

export type Lookup = {
  existing: boolean;
  locked?: boolean;
  firstName?: string | null;
  lastName?: string | null;
  roles?: { role: AppRole; schoolId: string | null; schoolName: string | null }[];
};

/** Asked when « Inviter » is pressed: does this e-mail already have an EduFaso account? */
export async function lookupAccount(email: string): Promise<Lookup | null> {
  const typed = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(typed)) return null;
  const { data, error } = await supabase.functions.invoke("inviter-admin", { body: { lookup: true, email: typed } });
  if (error) return null;
  const res = data as Lookup;
  return res?.existing ? res : null;
}

const roleLine = (r: { role: AppRole; schoolName: string | null }) =>
  r.schoolName && r.role !== "super_admin" ? `${ROLE_LABELS[r.role]} · ${r.schoolName}` : ROLE_LABELS[r.role];

/** « Cette personne a déjà un compte » with their roles, before sending the invitation. */
export function ExistingAccountConfirm({
  info,
  email,
  inviting,
  busy,
  onCancel,
  onConfirm,
}: {
  info: Lookup;
  email: string;
  /** what is being offered, e.g. « Administration · Saint Ex » */
  inviting: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const name = `${info.firstName ?? ""} ${info.lastName ?? ""}`.trim();
  const roles = info.roles ?? [];
  return (
    <Modal open title="Cette personne a déjà un compte" onClose={() => (busy ? undefined : onCancel())}>
      <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-sm dark:border-[var(--border)] dark:bg-slate-900/40">
        <p className="font-semibold text-slate-900 dark:text-slate-50">{name || email}</p>
        {name ? <p className="text-slate-500">{email}</p> : null}
        <p className="mt-2 text-xs font-semibold uppercase tracking-wide text-slate-400">Rôles actuels</p>
        {roles.length ? (
          <ul className="mt-1 space-y-0.5">
            {roles.map((r, n) => (
              <li key={n} className="text-slate-700 dark:text-slate-200">• {roleLine(r)}</li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-slate-500">Aucun rôle actif</p>
        )}
      </div>
      <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">
        Inviter comme <span className="font-semibold">{inviting}</span> ? Ce rôle s’ajoutera aux autres, rien n’est retiré.
        L’invitation part par e-mail et apparaît dans son application EduFaso, à accepter avec son mot de passe habituel.
      </p>
      <div className="mt-5 flex justify-end gap-2">
        <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>
          Annuler
        </Button>
        <Button type="button" disabled={busy} onClick={onConfirm}>
          {busy ? "Envoi…" : "Inviter quand même"}
        </Button>
      </div>
    </Modal>
  );
}

/** Under an invite form's e-mail: says when this address already has an EduFaso account, and what happens then. */
export function ExistingAccountNote({ email, role, schoolId }: { email: string; role: AppRole; schoolId: string | null }) {
  const [typed, setTyped] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setTyped(email.trim().toLowerCase()), 500);
    return () => clearTimeout(t);
  }, [email]);
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(typed);

  const { data } = useQuery({
    queryKey: ["invite-lookup", typed],
    enabled: valid,
    staleTime: 30_000,
    retry: false,
    queryFn: async () => {
      const { data: res, error } = await supabase.functions.invoke("inviter-admin", { body: { lookup: true, email: typed } });
      if (error) return { existing: false } as Lookup;
      return res as Lookup;
    },
  });
  if (!valid || !data?.existing) return null;

  const roles = data.roles ?? [];
  const already = roles.some((r) => r.role === role && (r.schoolId ?? null) === schoolId);
  const list = roles
    .map((r) => (r.schoolName && r.role !== "super_admin" ? `${ROLE_LABELS[r.role]} à ${r.schoolName}` : ROLE_LABELS[r.role]))
    .join(", ");

  const tone = already || data.locked ? "border-amber-300 bg-amber-50 text-amber-900" : "border-brand-200 bg-brand-50 text-brand-900";
  return (
    <div className={`mt-2 flex gap-2 rounded-md border px-3 py-2 text-xs ${tone}`}>
      <UserCheck className="mt-0.5 h-4 w-4 shrink-0" />
      <p>
        <span className="font-semibold">Compte EduFaso existant</span>
        {list ? ` : ${list}.` : "."}{" "}
        {data.locked
          ? "Ce compte est verrouillé : déverrouillez-le d’abord dans Utilisateurs."
          : already
            ? "Cette personne a déjà ce rôle ici."
            : "Le nouveau rôle s’ajoutera aux autres. L’invitation part par e-mail et apparaît dans son application EduFaso, à accepter avec son mot de passe habituel."}
      </p>
    </div>
  );
}
