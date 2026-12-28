import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Mail } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui";
import { Modal } from "@/components/Modal";
import { ROLE_HOME, type AppRole } from "@/lib/types";

type Received = { id: string; role: AppRole; schoolId: string | null; schoolName: string | null; expiresAt: string };

const ROLE_TEXT: Record<string, string> = {
  school_admin: "administrer",
  teacher: "enseigner à",
  parent: "suivre vos enfants à",
  super_admin: "administrer la plateforme EduFaso",
};

const describe = (i: Received) =>
  i.role === "super_admin" ? ROLE_TEXT.super_admin : `${ROLE_TEXT[i.role] ?? "rejoindre"} ${i.schoolName ?? "une école"}`;

/** Invitations waiting for the signed-in person (someone who already had an account and was invited again). */
export function InvitationsInbox() {
  const { user, refreshRoles, switchSpace, supportSchoolId } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [confirm, setConfirm] = useState<{ inv: Received; action: "accept_mine" | "decline" } | null>(null);
  const [busy, setBusy] = useState(false);

  const { data: invites = [] } = useQuery({
    queryKey: ["my-invitations", user?.id],
    enabled: !!user && !supportSchoolId,
    retry: false,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke("accepter-invitation", { body: { action: "mine" } });
      if (error) return [];
      return ((data as { invitations?: Received[] })?.invitations ?? []) as Received[];
    },
  });

  if (!invites.length) return null;

  const run = async () => {
    if (!confirm) return;
    setBusy(true);
    const { inv, action } = confirm;
    const { data, error } = await supabase.functions.invoke("accepter-invitation", { body: { action, inviteId: inv.id } });
    setBusy(false);
    const err = error ? "Action impossible, réessayez" : (data as { error?: string })?.error;
    if (err) {
      toast.error(err);
      return;
    }
    setConfirm(null);
    void qc.invalidateQueries({ queryKey: ["my-invitations"] });
    if (action === "decline") {
      toast.success("Invitation refusée");
      return;
    }
    await refreshRoles();
    const key = inv.role === "school_admin" || inv.role === "teacher" ? `${inv.role}:${inv.schoolId ?? ""}` : inv.role;
    qc.clear();
    switchSpace(key);
    navigate(ROLE_HOME[inv.role], { replace: true });
    toast.success("Invitation acceptée : vous êtes dans ce nouvel espace. Changez d’espace dans le menu.");
  };

  return (
    <div className="space-y-2 px-4 pt-4 sm:px-6 lg:px-8">
      {invites.map((inv) => (
        <div
          key={inv.id}
          className="flex flex-wrap items-center gap-3 rounded-md border border-brand-200 bg-brand-50 px-4 py-3 dark:border-brand-800 dark:bg-emerald-950/40"
        >
          <Mail className="h-5 w-5 shrink-0 text-brand-700 dark:text-brand-200" />
          <p className="min-w-0 flex-1 text-sm text-slate-800 dark:text-slate-100">
            <span className="font-semibold">Invitation :</span> vous êtes invité(e) à {describe(inv)}.
            <span className="text-slate-500"> Votre mot de passe ne change pas.</span>
          </p>
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={() => setConfirm({ inv, action: "decline" })}>
              Refuser
            </Button>
            <Button type="button" onClick={() => setConfirm({ inv, action: "accept_mine" })}>
              Accepter
            </Button>
          </div>
        </div>
      ))}

      {confirm ? (
        <Modal
          open
          title={confirm.action === "decline" ? "Refuser l’invitation ?" : "Accepter l’invitation ?"}
          onClose={() => (busy ? undefined : setConfirm(null))}
        >
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {confirm.action === "decline"
              ? `Vous ne pourrez pas ${describe(confirm.inv)}. Il faudra une nouvelle invitation pour changer d’avis.`
              : `Vous pourrez ${describe(confirm.inv)}, en plus de ce que vous faites déjà sur EduFaso. Vous passerez de l’un à l’autre avec « Espace » dans le menu.`}
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <Button type="button" variant="outline" disabled={busy} onClick={() => setConfirm(null)}>
              Retour
            </Button>
            <Button type="button" disabled={busy} onClick={() => void run()}>
              {busy ? "Un instant…" : confirm.action === "decline" ? "Refuser" : "Accepter"}
            </Button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
